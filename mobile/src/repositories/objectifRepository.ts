import type { DbAdapter } from '../db/adapter.ts';
import { validateDateRangeAndDuration } from '../domain/productivity.ts';
import type {
  ISODate,
  ModeProgression,
  Objectif,
  Priorite,
  StatutObjectif,
  TypePeriode,
  UUID,
} from '../domain/types.ts';
import { generateId, nowIso } from '../utils/id.ts';
import { enqueueSyncOperation } from './syncOutbox.ts';

export interface CreateObjectifInput {
  titre: string;
  description?: string;
  categorie?: string;
  type_periode: TypePeriode;
  date_debut?: ISODate | null;
  date_echeance?: ISODate | null;
  priorite?: Priorite;
  resultat_attendu?: string;
  mode_progression?: ModeProgression;
}

export async function listObjectifs(
  db: DbAdapter,
  userId: UUID,
  statut?: StatutObjectif
): Promise<Objectif[]> {
  if (statut) {
    return db.getAll<Objectif>(
      `SELECT * FROM objectif
       WHERE id_utilisateur = ? AND statut = ? AND date_suppression IS NULL
       ORDER BY date_creation DESC`,
      [userId, statut]
    );
  }
  return db.getAll<Objectif>(
    `SELECT * FROM objectif
     WHERE id_utilisateur = ? AND date_suppression IS NULL
     ORDER BY CASE statut WHEN 'actif' THEN 0 WHEN 'suspendu' THEN 1 WHEN 'termine' THEN 2 ELSE 3 END,
              date_creation DESC`,
    [userId]
  );
}

export async function createObjectif(
  db: DbAdapter,
  userId: UUID,
  input: CreateObjectifInput
): Promise<Objectif> {
  const errors = validateDateRangeAndDuration({
    titre: input.titre,
    dateDebut: input.date_debut ?? null,
    dateFin: input.date_echeance ?? null,
  });
  if (errors.length > 0) {
    throw new Error(errors.join(' '));
  }

  const id = generateId();
  const now = nowIso();

  await db.withTransaction(async () => {
    await db.run(
      `INSERT INTO objectif (
        id_objectif, id_utilisateur, titre, description, categorie, type_periode,
        date_debut, date_echeance, priorite, resultat_attendu, mode_progression,
        progression_pourcent, statut, date_creation, date_modification, date_suppression, etat_sync
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'actif', ?, ?, NULL, 'en_attente_creation')`,
      [
        id,
        userId,
        input.titre.trim(),
        (input.description ?? '').trim(),
        (input.categorie ?? 'personnel').trim() || 'personnel',
        input.type_periode,
        input.date_debut ?? null,
        input.date_echeance ?? null,
        input.priorite ?? 'moyenne',
        (input.resultat_attendu ?? '').trim(),
        input.mode_progression ?? 'etapes',
        now,
        now,
      ]
    );
    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'objectif',
      id_entite: id,
      type_action: 'creation',
      payload: { titre: input.titre.trim(), type_periode: input.type_periode },
      date_operation: now,
    });
  });

  return (await db.getFirst<Objectif>(
    `SELECT * FROM objectif WHERE id_objectif = ?`,
    [id]
  ))!;
}

export async function updateObjectif(
  db: DbAdapter,
  userId: UUID,
  objectifId: UUID,
  patch: Partial<
    Pick<
      Objectif,
      | 'titre'
      | 'description'
      | 'categorie'
      | 'type_periode'
      | 'date_debut'
      | 'date_echeance'
      | 'priorite'
      | 'resultat_attendu'
      | 'progression_pourcent'
      | 'statut'
    >
  >
): Promise<Objectif> {
  const existing = await db.getFirst<Objectif>(
    `SELECT * FROM objectif WHERE id_objectif = ? AND id_utilisateur = ? AND date_suppression IS NULL`,
    [objectifId, userId]
  );
  if (!existing) {
    throw new Error('Objectif introuvable ou accès non autorisé.');
  }

  const next = { ...existing, ...patch };
  const errors = validateDateRangeAndDuration({
    titre: next.titre,
    dateDebut: next.date_debut,
    dateFin: next.date_echeance,
  });
  if (errors.length > 0) {
    throw new Error(errors.join(' '));
  }
  if (next.progression_pourcent < 0 || next.progression_pourcent > 100) {
    throw new Error('La progression doit être comprise entre 0 et 100 %.');
  }

  const now = nowIso();
  await db.withTransaction(async () => {
    await db.run(
      `UPDATE objectif
       SET titre = ?, description = ?, categorie = ?, type_periode = ?,
           date_debut = ?, date_echeance = ?, priorite = ?, resultat_attendu = ?,
           progression_pourcent = ?, statut = ?, date_modification = ?,
           etat_sync = CASE WHEN etat_sync = 'en_attente_creation' THEN 'en_attente_creation' ELSE 'en_attente_maj' END
       WHERE id_objectif = ? AND id_utilisateur = ?`,
      [
        next.titre.trim(),
        next.description.trim(),
        next.categorie.trim() || 'personnel',
        next.type_periode,
        next.date_debut,
        next.date_echeance,
        next.priorite,
        next.resultat_attendu.trim(),
        next.progression_pourcent,
        next.statut,
        now,
        objectifId,
        userId,
      ]
    );
    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'objectif',
      id_entite: objectifId,
      type_action: 'modification',
      payload: patch as Record<string, unknown>,
      date_operation: now,
    });
  });

  return (await db.getFirst<Objectif>(
    `SELECT * FROM objectif WHERE id_objectif = ?`,
    [objectifId]
  ))!;
}

export interface ObjectifStats {
  totalTaches: number;
  terminees: number;
  enCours: number;
  aFaire: number;
  remplacees: number;
  /** Taux pondéré RM-12 sur les évaluations de bilan liées à cet objectif. Null si aucune. */
  tauxRealisationPondere: number | null;
  tauxReport: number | null;
}

/** Calcule les statistiques de tâches et de productivité pour un objectif donné (§3.8). */
export async function getStatsForObjectif(
  db: DbAdapter,
  userId: UUID,
  objectifId: UUID
): Promise<ObjectifStats> {
  // Comptage des tâches par statut
  const rows = await db.getAll<{ statut: string; total: number }>(
    `SELECT statut, COUNT(*) AS total
     FROM tache
     WHERE id_objectif = ? AND id_utilisateur = ? AND date_suppression IS NULL
     GROUP BY statut`,
    [objectifId, userId]
  );

  let totalTaches = 0;
  let terminees = 0;
  let enCours = 0;
  let aFaire = 0;
  let remplacees = 0;

  for (const row of rows) {
    totalTaches += row.total;
    if (row.statut === 'terminee') terminees += row.total;
    else if (row.statut === 'en_cours') enCours += row.total;
    else if (row.statut === 'a_faire') aFaire += row.total;
    else if (row.statut === 'remplacee') remplacees += row.total;
  }

  // Évaluations de bilan liées aux tâches de cet objectif (RM-11/12)
  const evals = await db.getAll<{ statut_evalue: string }>(
    `SELECT eb.statut_evalue
     FROM evaluation_bilan eb
     JOIN tache t ON t.id_tache = eb.id_tache
     JOIN bilan b ON b.id_bilan = eb.id_bilan
     WHERE t.id_objectif = ? AND b.id_utilisateur = ? AND b.date_suppression IS NULL`,
    [objectifId, userId]
  );

  let evalTerminees = 0;
  let evalPartielles = 0;
  let evalNonRealisees = 0;
  let evalReportees = 0;

  for (const ev of evals) {
    if (ev.statut_evalue === 'terminee') evalTerminees++;
    else if (ev.statut_evalue === 'partiellement_realisee') evalPartielles++;
    else if (ev.statut_evalue === 'non_realisee') evalNonRealisees++;
    else if (ev.statut_evalue === 'reportee') evalReportees++;
  }

  const cloturees = evalTerminees + evalPartielles + evalNonRealisees;
  const totalEvals = cloturees + evalReportees;

  const tauxRealisationPondere =
    cloturees > 0
      ? Number(
          (((evalTerminees + evalPartielles * 0.5) / cloturees) * 100).toFixed(1)
        )
      : null;

  const tauxReport =
    totalEvals > 0 ? Number(((evalReportees / totalEvals) * 100).toFixed(1)) : null;

  return { totalTaches, terminees, enCours, aFaire, remplacees, tauxRealisationPondere, tauxReport };
}

export async function softDeleteObjectif(
  db: DbAdapter,
  userId: UUID,
  objectifId: UUID
): Promise<void> {
  const now = nowIso();
  await db.withTransaction(async () => {
    const res = await db.run(
      `UPDATE objectif
       SET date_suppression = ?, date_modification = ?, etat_sync = 'en_attente_maj'
       WHERE id_objectif = ? AND id_utilisateur = ? AND date_suppression IS NULL`,
      [now, now, objectifId, userId]
    );
    if (res.changes === 0) {
      throw new Error('Objectif introuvable ou déjà supprimé.');
    }
    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'objectif',
      id_entite: objectifId,
      type_action: 'suppression',
      date_operation: now,
    });
  });
}
