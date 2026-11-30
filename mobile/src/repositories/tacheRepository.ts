import type { DbAdapter } from '../db/adapter.ts';
import { validateDateRangeAndDuration } from '../domain/productivity.ts';
import type {
  HistoriqueTache,
  ISODate,
  ISOTime,
  OrigineDonnee,
  Priorite,
  StatutTache,
  Tache,
  UUID,
} from '../domain/types.ts';
import { generateId, nowIso } from '../utils/id.ts';
import { enqueueSyncOperation } from './syncOutbox.ts';

export interface CreateTacheInput {
  titre: string;
  description?: string;
  id_etape?: UUID | null;
  id_objectif?: UUID | null;
  date_prevue?: ISODate | null;
  heure_debut?: ISOTime | null;
  duree_estimee?: number | null;
  priorite?: Priorite;
  origine?: OrigineDonnee;
}

export async function listTachesByDate(
  db: DbAdapter,
  userId: UUID,
  datePrevue: ISODate
): Promise<Tache[]> {
  return db.getAll<Tache>(
    `SELECT * FROM tache
     WHERE id_utilisateur = ?
       AND date_prevue = ?
       AND statut != 'remplacee'
       AND date_suppression IS NULL
     ORDER BY CASE WHEN heure_debut IS NULL THEN 1 ELSE 0 END, heure_debut ASC,
              CASE priorite WHEN 'critique' THEN 0 WHEN 'haute' THEN 1 WHEN 'moyenne' THEN 2 ELSE 3 END`,
    [userId, datePrevue]
  );
}

export async function listOverdueTaches(
  db: DbAdapter,
  userId: UUID,
  today: ISODate
): Promise<Tache[]> {
  return db.getAll<Tache>(
    `SELECT * FROM tache
     WHERE id_utilisateur = ?
       AND date_prevue IS NOT NULL
       AND date_prevue < ?
       AND statut IN ('a_faire', 'en_cours')
       AND date_suppression IS NULL
     ORDER BY date_prevue ASC`,
    [userId, today]
  );
}

export async function listUpcomingTaches(
  db: DbAdapter,
  userId: UUID,
  fromDate: ISODate,
  toDate: ISODate
): Promise<Tache[]> {
  return db.getAll<Tache>(
    `SELECT * FROM tache
     WHERE id_utilisateur = ?
       AND date_prevue BETWEEN ? AND ?
       AND statut != 'remplacee'
       AND date_suppression IS NULL
     ORDER BY date_prevue ASC, heure_debut ASC`,
    [userId, fromDate, toDate]
  );
}

export async function createTache(
  db: DbAdapter,
  userId: UUID,
  input: CreateTacheInput
): Promise<Tache> {
  const errors = validateDateRangeAndDuration({
    titre: input.titre,
    dureeEstimee: input.duree_estimee ?? null,
  });
  if (errors.length > 0) {
    throw new Error(errors.join(' '));
  }

  const id = generateId();
  const now = nowIso();

  await db.withTransaction(async () => {
    let resolvedObjectifId = input.id_objectif ?? null;
    if (input.id_etape) {
      const parent = await db.getFirst<{ id_objectif: UUID }>(
        `SELECT p.id_objectif
         FROM etape e
         JOIN programme p ON p.id_programme = e.id_programme
         WHERE e.id_etape = ?`,
        [input.id_etape]
      );
      if (!parent) {
        throw new Error("L'étape associée est introuvable.");
      }
      if (resolvedObjectifId && resolvedObjectifId !== parent.id_objectif) {
        throw new Error("RM-06: L'objectif choisi diffère de celui de l'étape.");
      }
      resolvedObjectifId = parent.id_objectif;
    }

    await db.run(
      `INSERT INTO tache (
        id_tache, id_utilisateur, id_etape, id_objectif, id_tache_origine,
        titre, description, date_prevue, heure_debut, duree_estimee, priorite,
        statut, origine, nb_reports, date_creation, date_modification, date_suppression, etat_sync
      ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, 'a_faire', ?, 0, ?, ?, NULL, 'en_attente_creation')`,
      [
        id,
        userId,
        input.id_etape ?? null,
        resolvedObjectifId,
        input.titre.trim(),
        (input.description ?? '').trim(),
        input.date_prevue ?? null,
        input.heure_debut ?? null,
        input.duree_estimee ?? null,
        input.priorite ?? 'moyenne',
        input.origine ?? 'manuelle',
        now,
        now,
      ]
    );

    const histId = generateId();
    await db.run(
      `INSERT INTO historique_tache (
        id_historique, id_tache, type_evenement, ancien_statut, nouveau_statut,
        ancienne_date_prevue, nouvelle_date_prevue, ancienne_heure_debut, nouvelle_heure_debut,
        date_modification, commentaire, etat_sync
      ) VALUES (?, ?, 'changement_statut', NULL, 'a_faire', NULL, ?, NULL, ?, ?, 'Création de la tâche', 'en_attente_creation')`,
      [histId, id, input.date_prevue ?? null, input.heure_debut ?? null, now]
    );

    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'tache',
      id_entite: id,
      type_action: 'creation',
      date_operation: now,
    });
  });

  return (await db.getFirst<Tache>(`SELECT * FROM tache WHERE id_tache = ?`, [id]))!;
}

export async function changeTacheStatutInTx(
  db: DbAdapter,
  userId: UUID,
  tacheId: UUID,
  nouveauStatut: StatutTache,
  commentaire = ''
): Promise<Tache> {
  const existing = await db.getFirst<Tache>(
    `SELECT * FROM tache WHERE id_tache = ? AND id_utilisateur = ? AND date_suppression IS NULL`,
    [tacheId, userId]
  );
  if (!existing) {
    throw new Error('Tâche introuvable ou accès non autorisé.');
  }

  const now = nowIso();
  await db.run(
    `UPDATE tache
     SET statut = ?, date_modification = ?,
         etat_sync = CASE WHEN etat_sync = 'en_attente_creation' THEN 'en_attente_creation' ELSE 'en_attente_maj' END
     WHERE id_tache = ? AND id_utilisateur = ?`,
    [nouveauStatut, now, tacheId, userId]
  );

  await db.run(
    `INSERT INTO historique_tache (
      id_historique, id_tache, type_evenement, ancien_statut, nouveau_statut,
      ancienne_date_prevue, nouvelle_date_prevue, ancienne_heure_debut, nouvelle_heure_debut,
      date_modification, commentaire, etat_sync
    ) VALUES (?, ?, 'changement_statut', ?, ?, ?, ?, ?, ?, ?, ?, 'en_attente_creation')`,
    [
      generateId(),
      tacheId,
      existing.statut,
      nouveauStatut,
      existing.date_prevue,
      existing.date_prevue,
      existing.heure_debut,
      existing.heure_debut,
      now,
      commentaire.trim(),
    ]
  );

  await enqueueSyncOperation(db, {
    id_utilisateur: userId,
    type_entite: 'tache',
    id_entite: tacheId,
    type_action: 'modification',
    payload: { statut: nouveauStatut },
    date_operation: now,
  });

  return (await db.getFirst<Tache>(`SELECT * FROM tache WHERE id_tache = ?`, [tacheId]))!;
}

export async function changeTacheStatut(
  db: DbAdapter,
  userId: UUID,
  tacheId: UUID,
  nouveauStatut: StatutTache,
  commentaire = ''
): Promise<Tache> {
  return db.withTransaction(() => changeTacheStatutInTx(db, userId, tacheId, nouveauStatut, commentaire));
}

/**
 * RM-10 : reporte une tâche sans effacer l'historique antérieur.
 */
export async function postponeTacheInTx(
  db: DbAdapter,
  userId: UUID,
  tacheId: UUID,
  nouvelleDatePrevue: ISODate,
  nouvelleHeureDebut?: ISOTime | null,
  commentaire = ''
): Promise<Tache> {
  const existing = await db.getFirst<Tache>(
    `SELECT * FROM tache WHERE id_tache = ? AND id_utilisateur = ? AND date_suppression IS NULL`,
    [tacheId, userId]
  );
  if (!existing) {
    throw new Error('Tâche introuvable ou accès non autorisé.');
  }

  const now = nowIso();
  const nextHeure = nouvelleHeureDebut !== undefined ? nouvelleHeureDebut : existing.heure_debut;

  await db.run(
    `UPDATE tache
     SET date_prevue = ?, heure_debut = ?, statut = 'a_faire',
         nb_reports = nb_reports + 1, date_modification = ?,
         etat_sync = CASE WHEN etat_sync = 'en_attente_creation' THEN 'en_attente_creation' ELSE 'en_attente_maj' END
     WHERE id_tache = ? AND id_utilisateur = ?`,
    [nouvelleDatePrevue, nextHeure, now, tacheId, userId]
  );

  await db.run(
    `INSERT INTO historique_tache (
      id_historique, id_tache, type_evenement, ancien_statut, nouveau_statut,
      ancienne_date_prevue, nouvelle_date_prevue, ancienne_heure_debut, nouvelle_heure_debut,
      date_modification, commentaire, etat_sync
    ) VALUES (?, ?, 'report', ?, 'a_faire', ?, ?, ?, ?, ?, ?, 'en_attente_creation')`,
    [
      generateId(),
      tacheId,
      existing.statut,
      existing.date_prevue,
      nouvelleDatePrevue,
      existing.heure_debut,
      nextHeure,
      now,
      commentaire.trim(),
    ]
  );

  await enqueueSyncOperation(db, {
    id_utilisateur: userId,
    type_entite: 'tache',
    id_entite: tacheId,
    type_action: 'modification',
    payload: { date_prevue: nouvelleDatePrevue, heure_debut: nextHeure, action: 'report' },
    date_operation: now,
  });

  return (await db.getFirst<Tache>(`SELECT * FROM tache WHERE id_tache = ?`, [tacheId]))!;
}

export async function postponeTache(
  db: DbAdapter,
  userId: UUID,
  tacheId: UUID,
  nouvelleDatePrevue: ISODate,
  nouvelleHeureDebut?: ISOTime | null,
  commentaire = ''
): Promise<Tache> {
  return db.withTransaction(() =>
    postponeTacheInTx(db, userId, tacheId, nouvelleDatePrevue, nouvelleHeureDebut, commentaire)
  );
}

export async function listHistoriqueTache(
  db: DbAdapter,
  tacheId: UUID
): Promise<HistoriqueTache[]> {
  return db.getAll<HistoriqueTache>(
    `SELECT * FROM historique_tache WHERE id_tache = ? ORDER BY date_modification DESC`,
    [tacheId]
  );
}

export type UpdateTacheInput = Partial<
  Pick<
    Tache,
    | 'titre'
    | 'description'
    | 'date_prevue'
    | 'heure_debut'
    | 'duree_estimee'
    | 'priorite'
    | 'id_objectif'
  >
>;

/**
 * Modifie les champs éditables d'une tâche existante (§3.5).
 * Ne touche pas au statut ni à l'historique de reports — utilisez changeTacheStatut / postponeTache pour ça.
 */
export async function updateTache(
  db: DbAdapter,
  userId: UUID,
  tacheId: UUID,
  patch: UpdateTacheInput
): Promise<Tache> {
  const existing = await db.getFirst<Tache>(
    `SELECT * FROM tache WHERE id_tache = ? AND id_utilisateur = ? AND date_suppression IS NULL`,
    [tacheId, userId]
  );
  if (!existing) throw new Error('Tâche introuvable ou accès non autorisé.');

  const next = { ...existing, ...patch };
  const errors = validateDateRangeAndDuration({
    titre: next.titre,
    dureeEstimee: next.duree_estimee,
  });
  if (errors.length > 0) throw new Error(errors.join(' '));

  const now = nowIso();
  await db.withTransaction(async () => {
    await db.run(
      `UPDATE tache
       SET titre = ?, description = ?, date_prevue = ?, heure_debut = ?,
           duree_estimee = ?, priorite = ?, id_objectif = ?,
           date_modification = ?,
           etat_sync = CASE WHEN etat_sync = 'en_attente_creation' THEN 'en_attente_creation' ELSE 'en_attente_maj' END
       WHERE id_tache = ? AND id_utilisateur = ?`,
      [
        next.titre.trim(),
        next.description.trim(),
        next.date_prevue ?? null,
        next.heure_debut ?? null,
        next.duree_estimee ?? null,
        next.priorite,
        next.id_objectif ?? null,
        now,
        tacheId,
        userId,
      ]
    );
    await db.run(
      `INSERT INTO historique_tache (
        id_historique, id_tache, type_evenement, ancien_statut, nouveau_statut,
        ancienne_date_prevue, nouvelle_date_prevue, ancienne_heure_debut, nouvelle_heure_debut,
        date_modification, commentaire, etat_sync
      ) VALUES (?, ?, 'replanification', ?, ?, ?, ?, ?, ?, ?, 'Modification manuelle', 'en_attente_creation')`,
      [
        generateId(), tacheId,
        existing.statut, next.statut,
        existing.date_prevue, next.date_prevue ?? null,
        existing.heure_debut, next.heure_debut ?? null,
        now,
      ]
    );
    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'tache',
      id_entite: tacheId,
      type_action: 'modification',
      payload: patch as Record<string, unknown>,
      date_operation: now,
    });
  });

  return (await db.getFirst<Tache>(`SELECT * FROM tache WHERE id_tache = ?`, [tacheId]))!;
}

export async function softDeleteTache(
  db: DbAdapter,
  userId: UUID,
  tacheId: UUID
): Promise<void> {
  const now = nowIso();
  await db.withTransaction(async () => {
    const res = await db.run(
      `UPDATE tache
       SET date_suppression = ?, date_modification = ?, etat_sync = 'en_attente_maj'
       WHERE id_tache = ? AND id_utilisateur = ? AND date_suppression IS NULL`,
      [now, now, tacheId, userId]
    );
    if (res.changes === 0) {
      throw new Error('Tâche introuvable ou déjà supprimée.');
    }
    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'tache',
      id_entite: tacheId,
      type_action: 'suppression',
      date_operation: now,
    });
  });
}
