import type { DbAdapter } from '../db/adapter.ts';
import type { UUID, Utilisateur } from '../domain/types.ts';
import {
  migrateLocalUserToRemoteAccount,
  type RemoteAccountInfo,
} from '../repositories/userRepository.ts';
import { nowIso } from '../utils/id.ts';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const SUPPORTED_SYNC_ENTITIES = new Set([
  'utilisateur',
  'preference',
  'objectif',
  'programme',
  'etape',
  'tache',
  'bilan',
]);

interface PendingSyncRow {
  id_operation: string;
  id_utilisateur: string;
  type_entite: string;
  id_entite: string;
  type_action: 'creation' | 'modification' | 'suppression';
  payload_json: string;
  date_operation: string;
}

export interface SyncConflict {
  id_operation: string;
  type_entite: string;
  id_entite: string;
  raison: string;
  server_date_modification: string;
}

export interface SyncResultSummary {
  pushed: number;
  skippedIdempotent: number;
  conflicts: SyncConflict[];
  pulledObjectifs: number;
  pulledProgrammes: number;
  pulledEtapes: number;
  pulledTaches: number;
  pulledBilans: number;
  serverTime: string;
}

interface AuthResponsePayload {
  access_token: string;
  user: RemoteAccountInfo;
}

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const detail = typeof data.detail === 'string' ? data.detail : `Erreur HTTP ${response.status}`;
    throw new Error(detail);
  }
  return data as T;
}

export async function registerRemoteAccount(
  db: DbAdapter,
  localUserId: UUID,
  params: {
    apiBaseUrl: string;
    email: string;
    password: string;
    nom?: string;
    prenom?: string;
    fetchFn?: FetchLike;
  }
): Promise<{ token: string; utilisateur: Utilisateur }> {
  const fetcher = params.fetchFn ?? fetch;
  const baseUrl = params.apiBaseUrl.replace(/\/+$/, '');
  const response = await fetcher(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: params.email.trim(),
      password: params.password,
      nom: (params.nom ?? '').trim(),
      prenom: (params.prenom ?? '').trim(),
      local_user_id: localUserId,
    }),
  });
  const authData = await parseJsonOrThrow<AuthResponsePayload>(response);
  const utilisateur = await migrateLocalUserToRemoteAccount(db, localUserId, authData.user);
  return { token: authData.access_token, utilisateur };
}

export async function loginRemoteAccount(
  db: DbAdapter,
  localUserId: UUID,
  params: {
    apiBaseUrl: string;
    email: string;
    password: string;
    fetchFn?: FetchLike;
  }
): Promise<{ token: string; utilisateur: Utilisateur }> {
  const fetcher = params.fetchFn ?? fetch;
  const baseUrl = params.apiBaseUrl.replace(/\/+$/, '');
  const response = await fetcher(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: params.email.trim(),
      password: params.password,
    }),
  });
  const authData = await parseJsonOrThrow<AuthResponsePayload>(response);
  const utilisateur = await migrateLocalUserToRemoteAccount(db, localUserId, authData.user);
  return { token: authData.access_token, utilisateur };
}

export async function getLastPullAt(db: DbAdapter): Promise<string | null> {
  const row = await db.getFirst<{ valeur: string }>(
    `SELECT valeur FROM sync_metadata WHERE cle = 'last_pull_at'`
  );
  return row?.valeur ?? null;
}

export async function listSyncConflicts(
  db: DbAdapter,
  userId: UUID
): Promise<Array<{ id_operation: string; type_entite: string; id_entite: string; details_erreur: string }>> {
  return db.getAll(
    `SELECT id_operation, type_entite, id_entite, details_erreur
     FROM synchronisation
     WHERE id_utilisateur = ? AND statut = 'conflit'
     ORDER BY date_operation DESC`,
    [userId]
  );
}

async function hydrateEntityPayload(
  db: DbAdapter,
  op: PendingSyncRow
): Promise<Record<string, unknown>> {
  let fallback: Record<string, unknown> = {};
  try {
    fallback = JSON.parse(op.payload_json) as Record<string, unknown>;
  } catch {
    fallback = {};
  }

  if (op.type_action === 'suppression') {
    return fallback;
  }

  const tableMap: Record<string, { table: string; pk: string }> = {
    utilisateur: { table: 'utilisateur', pk: 'id_utilisateur' },
    preference: { table: 'preference', pk: 'id_preference' },
    objectif: { table: 'objectif', pk: 'id_objectif' },
    programme: { table: 'programme', pk: 'id_programme' },
    etape: { table: 'etape', pk: 'id_etape' },
    tache: { table: 'tache', pk: 'id_tache' },
    bilan: { table: 'bilan', pk: 'id_bilan' },
  };

  const target = tableMap[op.type_entite];
  if (!target) return fallback;

  const row = await db.getFirst<Record<string, unknown>>(
    `SELECT * FROM ${target.table} WHERE ${target.pk} = ?`,
    [op.id_entite]
  );
  return row ? { ...row, ...fallback } : fallback;
}

async function markEntitySyncState(
  db: DbAdapter,
  typeEntite: string,
  idEntite: string,
  etatSync: 'synchronise' | 'conflit'
): Promise<void> {
  const tableMap: Record<string, { table: string; pk: string }> = {
    utilisateur: { table: 'utilisateur', pk: 'id_utilisateur' },
    preference: { table: 'preference', pk: 'id_preference' },
    objectif: { table: 'objectif', pk: 'id_objectif' },
    programme: { table: 'programme', pk: 'id_programme' },
    etape: { table: 'etape', pk: 'id_etape' },
    tache: { table: 'tache', pk: 'id_tache' },
    bilan: { table: 'bilan', pk: 'id_bilan' },
  };
  const target = tableMap[typeEntite];
  if (!target) return;
  await db.run(`UPDATE ${target.table} SET etat_sync = ? WHERE ${target.pk} = ?`, [
    etatSync,
    idEntite,
  ]);
}

interface PushResponse {
  applied_ids: string[];
  skipped_idempotent_ids: string[];
  conflicts: SyncConflict[];
}

interface PullResponse {
  server_time: string;
  preference: Record<string, unknown> | null;
  objectifs: Array<Record<string, unknown>>;
  programmes: Array<Record<string, unknown>>;
  etapes: Array<Record<string, unknown>>;
  taches: Array<Record<string, unknown>>;
  bilans: Array<Record<string, unknown>>;
}

/**
 * Exécute un cycle complet Push (outbox locale) puis Pull (mises à jour serveur) (RM-17, RM-18).
 */
export async function pushAndPullSync(
  db: DbAdapter,
  userId: UUID,
  params: {
    apiBaseUrl: string;
    token: string;
    fetchFn?: FetchLike;
  }
): Promise<SyncResultSummary> {
  const fetcher = params.fetchFn ?? fetch;
  const baseUrl = params.apiBaseUrl.replace(/\/+$/, '');
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${params.token}`,
  };

  // 1. Lire la file d'attente locale
  const pendingRows = await db.getAll<PendingSyncRow>(
    `SELECT * FROM synchronisation
     WHERE id_utilisateur = ? AND statut IN ('en_attente', 'erreur')
     ORDER BY date_operation ASC`,
    [userId]
  );
  const syncableRows = pendingRows.filter((r) => SUPPORTED_SYNC_ENTITIES.has(r.type_entite));

  let pushed = 0;
  let skippedIdempotent = 0;
  let conflicts: SyncConflict[] = [];

  if (syncableRows.length > 0) {
    const operations = [];
    for (const row of syncableRows) {
      const payload = await hydrateEntityPayload(db, row);
      const baseModRow = await db.getFirst<{ valeur: string }>(
        `SELECT valeur FROM sync_metadata WHERE cle = ?`,
        [`last_server_mod:${row.id_entite}`]
      );
      operations.push({
        id_operation: row.id_operation,
        type_entite: row.type_entite,
        id_entite: row.id_entite,
        type_action: row.type_action,
        date_operation: row.date_operation,
        base_date_modification: baseModRow?.valeur ?? null,
        payload,
      });
    }

    const pushRes = await fetcher(`${baseUrl}/api/v1/sync/push`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ operations }),
    });
    const pushData = await parseJsonOrThrow<PushResponse>(pushRes);

    pushed = pushData.applied_ids.length;
    skippedIdempotent = pushData.skipped_idempotent_ids.length;
    conflicts = pushData.conflicts;

    const now = nowIso();
    const rowByOp = new Map(syncableRows.map((r) => [r.id_operation, r]));
    const conflictOpIds = new Set(conflicts.map((c) => c.id_operation));

    await db.withTransaction(async () => {
      for (const opId of [...pushData.applied_ids, ...pushData.skipped_idempotent_ids]) {
        await db.run(`UPDATE synchronisation SET statut = 'terminee', details_erreur = '' WHERE id_operation = ?`, [
          opId,
        ]);
        const opRow = rowByOp.get(opId);
        if (opRow) {
          const remaining = await db.getFirst<{ total: number }>(
            `SELECT COUNT(*) AS total FROM synchronisation
             WHERE id_entite = ? AND statut IN ('en_attente', 'erreur', 'conflit')`,
            [opRow.id_entite]
          );
          if ((remaining?.total ?? 0) === 0) {
            await markEntitySyncState(db, opRow.type_entite, opRow.id_entite, 'synchronise');
          }
          await db.run(
            `INSERT OR REPLACE INTO sync_metadata (cle, valeur, date_modification) VALUES (?, ?, ?)`,
            [`last_server_mod:${opRow.id_entite}`, now, now]
          );
        }
      }

      for (const c of conflicts) {
        if (conflictOpIds.has(c.id_operation)) {
          await db.run(
            `UPDATE synchronisation SET statut = 'conflit', details_erreur = ? WHERE id_operation = ?`,
            [c.raison, c.id_operation]
          );
          await markEntitySyncState(db, c.type_entite, c.id_entite, 'conflit');
        }
      }
    });
  }

  // 2. Pull des modifications serveur depuis le dernier curseur
  const lastPull = await getLastPullAt(db);
  const pullUrl = lastPull
    ? `${baseUrl}/api/v1/sync/pull?since=${encodeURIComponent(lastPull)}`
    : `${baseUrl}/api/v1/sync/pull`;

  const pullRes = await fetcher(pullUrl, {
    method: 'GET',
    headers: authHeaders,
  });
  const pullData = await parseJsonOrThrow<PullResponse>(pullRes);

  await db.withTransaction(async () => {
    const now = nowIso();

    if (pullData.preference) {
      const p = pullData.preference;
      const localPref = await db.getFirst<{ etat_sync: string }>(
        `SELECT etat_sync FROM preference WHERE id_utilisateur = ?`,
        [userId]
      );
      if (!localPref || localPref.etat_sync === 'synchronise') {
        await db.run(
          `INSERT OR REPLACE INTO preference (
            id_preference, id_utilisateur, theme, premier_jour_semaine, format_heure,
            heure_bilan, delai_verrouillage, ia_active, notif_taches_actives,
            notif_bilan_active, notif_alertes_actives, masquer_contenu_notif,
            date_modification, etat_sync
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synchronise')`,
          [
            String(p.id_preference),
            userId,
            String(p.theme ?? 'auto'),
            String(p.premier_jour_semaine ?? 'lundi'),
            String(p.format_heure ?? '24h'),
            String(p.heure_bilan ?? '20:00'),
            Number(p.delai_verrouillage ?? 60),
            p.ia_active ? 1 : 0,
            p.notif_taches_actives ? 1 : 0,
            p.notif_bilan_active ? 1 : 0,
            p.notif_alertes_actives ? 1 : 0,
            p.masquer_contenu_notif ? 1 : 0,
            String(p.date_modification ?? now),
          ]
        );
      }
    }

    for (const o of pullData.objectifs) {
      const id = String(o.id_objectif);
      const local = await db.getFirst<{ etat_sync: string }>(
        `SELECT etat_sync FROM objectif WHERE id_objectif = ?`,
        [id]
      );
      if (local && local.etat_sync !== 'synchronise') continue;

      await db.run(
        `INSERT OR REPLACE INTO objectif (
          id_objectif, id_utilisateur, titre, description, categorie, type_periode,
          date_debut, date_echeance, priorite, resultat_attendu, mode_progression,
          progression_pourcent, statut, date_creation, date_modification, date_suppression, etat_sync
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synchronise')`,
        [
          id,
          userId,
          String(o.titre),
          String(o.description ?? ''),
          String(o.categorie ?? 'personnel'),
          String(o.type_periode ?? 'mensuel'),
          (o.date_debut as string | null) ?? null,
          (o.date_echeance as string | null) ?? null,
          String(o.priorite ?? 'moyenne'),
          String(o.resultat_attendu ?? ''),
          String(o.mode_progression ?? 'etapes'),
          Number(o.progression_pourcent ?? 0),
          String(o.statut ?? 'actif'),
          String(o.date_creation ?? now),
          String(o.date_modification ?? now),
          (o.date_suppression as string | null) ?? null,
        ]
      );
      await db.run(
        `INSERT OR REPLACE INTO sync_metadata (cle, valeur, date_modification) VALUES (?, ?, ?)`,
        [`last_server_mod:${id}`, String(o.date_modification ?? now), now]
      );
    }

    for (const p of pullData.programmes) {
      const id = String(p.id_programme);
      const local = await db.getFirst<{ etat_sync: string }>(
        `SELECT etat_sync FROM programme WHERE id_programme = ?`,
        [id]
      );
      if (local && local.etat_sync !== 'synchronise') continue;

      await db.run(
        `INSERT OR REPLACE INTO programme (
          id_programme, id_objectif, id_recommandation, id_conversation, numero_version,
          origine, statut, date_creation, date_validation, valide_par_utilisateur,
          date_modification, date_suppression, etat_sync
        ) VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'synchronise')`,
        [
          id,
          String(p.id_objectif),
          Number(p.numero_version ?? 1),
          String(p.origine ?? 'manuelle'),
          String(p.statut ?? 'actif'),
          String(p.date_creation ?? now),
          (p.date_validation as string | null) ?? null,
          p.valide_par_utilisateur ? 1 : 0,
          String(p.date_modification ?? now),
          (p.date_suppression as string | null) ?? null,
        ]
      );
    }

    for (const e of pullData.etapes) {
      const id = String(e.id_etape);
      const local = await db.getFirst<{ etat_sync: string }>(
        `SELECT etat_sync FROM etape WHERE id_etape = ?`,
        [id]
      );
      if (local && local.etat_sync !== 'synchronise') continue;

      await db.run(
        `INSERT OR REPLACE INTO etape (
          id_etape, id_programme, titre, description, ordre,
          date_debut_prevue, date_fin_prevue, statut, date_modification, date_suppression, etat_sync
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synchronise')`,
        [
          id,
          String(e.id_programme),
          String(e.titre),
          String(e.description ?? ''),
          Number(e.ordre ?? 1),
          (e.date_debut_prevue as string | null) ?? null,
          (e.date_fin_prevue as string | null) ?? null,
          String(e.statut ?? 'a_faire'),
          String(e.date_modification ?? now),
          (e.date_suppression as string | null) ?? null,
        ]
      );
    }

    for (const t of pullData.taches) {
      const id = String(t.id_tache);
      const local = await db.getFirst<{ etat_sync: string }>(
        `SELECT etat_sync FROM tache WHERE id_tache = ?`,
        [id]
      );
      if (local && local.etat_sync !== 'synchronise') continue;

      await db.run(
        `INSERT OR REPLACE INTO tache (
          id_tache, id_utilisateur, id_etape, id_objectif, id_tache_origine,
          titre, description, date_prevue, heure_debut, duree_estimee, priorite,
          statut, origine, nb_reports, date_creation, date_modification, date_suppression, etat_sync
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synchronise')`,
        [
          id,
          userId,
          (t.id_etape as string | null) ?? null,
          (t.id_objectif as string | null) ?? null,
          (t.id_tache_origine as string | null) ?? null,
          String(t.titre),
          String(t.description ?? ''),
          (t.date_prevue as string | null) ?? null,
          (t.heure_debut as string | null) ?? null,
          t.duree_estimee !== null && t.duree_estimee !== undefined ? Number(t.duree_estimee) : null,
          String(t.priorite ?? 'moyenne'),
          String(t.statut ?? 'a_faire'),
          String(t.origine ?? 'manuelle'),
          Number(t.nb_reports ?? 0),
          String(t.date_creation ?? now),
          String(t.date_modification ?? now),
          (t.date_suppression as string | null) ?? null,
        ]
      );
      await db.run(
        `INSERT OR REPLACE INTO sync_metadata (cle, valeur, date_modification) VALUES (?, ?, ?)`,
        [`last_server_mod:${id}`, String(t.date_modification ?? now), now]
      );
    }

    for (const b of pullData.bilans) {
      const id = String(b.id_bilan);
      const local = await db.getFirst<{ etat_sync: string }>(
        `SELECT etat_sync FROM bilan WHERE id_bilan = ?`,
        [id]
      );
      if (local && local.etat_sync !== 'synchronise') continue;

      await db.run(
        `INSERT OR REPLACE INTO bilan (
          id_bilan, id_utilisateur, date_bilan, commentaire_general,
          date_validation, statut_bilan, date_modification, date_suppression, etat_sync
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'synchronise')`,
        [
          id,
          userId,
          String(b.date_bilan),
          String(b.commentaire_general ?? ''),
          (b.date_validation as string | null) ?? null,
          String(b.statut_bilan ?? 'brouillon'),
          String(b.date_modification ?? now),
          (b.date_suppression as string | null) ?? null,
        ]
      );
    }

    await db.run(
      `INSERT OR REPLACE INTO sync_metadata (cle, valeur, date_modification)
       VALUES ('last_pull_at', ?, ?)`,
      [pullData.server_time, now]
    );
  });

  return {
    pushed,
    skippedIdempotent,
    conflicts,
    pulledObjectifs: pullData.objectifs.length,
    pulledProgrammes: pullData.programmes.length,
    pulledEtapes: pullData.etapes.length,
    pulledTaches: pullData.taches.length,
    pulledBilans: pullData.bilans.length,
    serverTime: pullData.server_time,
  };
}
