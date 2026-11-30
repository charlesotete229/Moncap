import type { DbAdapter } from '../db/adapter.ts';
import { validateDateRangeAndDuration } from '../domain/productivity.ts';
import type {
  Etape,
  ISODate,
  Objectif,
  OrigineDonnee,
  Programme,
  StatutEtape,
  UUID,
} from '../domain/types.ts';
import { generateId, nowIso } from '../utils/id.ts';
import { enqueueSyncOperation } from './syncOutbox.ts';

export type { Etape, Programme } from '../domain/types.ts';

export interface ProgrammeWithEtapes {
  programme: Programme;
  etapes: Etape[];
}

export type ProgrammeWithSteps = ProgrammeWithEtapes;

export interface CreateProgrammeInput {
  id_objectif: UUID;
  activateImmediately?: boolean;
  origine?: OrigineDonnee;
  id_recommandation?: UUID | null;
  id_conversation?: UUID | null;
}

export interface CreateEtapeInput {
  id_programme: UUID;
  titre: string;
  description?: string;
  ordre: number;
  date_debut_prevue?: ISODate | null;
  date_fin_prevue?: ISODate | null;
}

export interface CreateStepInput {
  titre: string;
  description?: string;
  date_debut_prevue?: ISODate | null;
  date_fin_prevue?: ISODate | null;
}

export async function getActiveProgramme(
  db: DbAdapter,
  objectifId: UUID
): Promise<Programme | null> {
  return db.getFirst<Programme>(
    `SELECT * FROM programme
     WHERE id_objectif = ? AND statut = 'actif' AND date_suppression IS NULL
     LIMIT 1`,
    [objectifId]
  );
}

export async function listProgrammesForObjectif(
  db: DbAdapter,
  objectifId: UUID
): Promise<Programme[]> {
  return db.getAll<Programme>(
    `SELECT * FROM programme
     WHERE id_objectif = ? AND date_suppression IS NULL
     ORDER BY numero_version DESC`,
    [objectifId]
  );
}

export async function getEtapesForProgramme(
  db: DbAdapter,
  programmeId: UUID
): Promise<Etape[]> {
  return db.getAll<Etape>(
    `SELECT * FROM etape
     WHERE id_programme = ? AND date_suppression IS NULL
     ORDER BY ordre ASC`,
    [programmeId]
  );
}

export async function getActiveProgrammeWithSteps(
  db: DbAdapter,
  userId: UUID,
  objectifId: UUID
): Promise<ProgrammeWithEtapes | null> {
  const programme = await db.getFirst<Programme>(
    `SELECT p.*
     FROM programme p
     JOIN objectif o ON o.id_objectif = p.id_objectif
     WHERE p.id_objectif = ?
       AND o.id_utilisateur = ?
       AND p.statut = 'actif'
       AND p.date_suppression IS NULL`,
    [objectifId, userId]
  );
  if (!programme) {
    return null;
  }
  const etapes = await getEtapesForProgramme(db, programme.id_programme);
  return { programme, etapes };
}

export async function listProgrammeVersions(
  db: DbAdapter,
  userId: UUID,
  objectifId: UUID
): Promise<Programme[]> {
  return db.getAll<Programme>(
    `SELECT p.*
     FROM programme p
     JOIN objectif o ON o.id_objectif = p.id_objectif
     WHERE p.id_objectif = ? AND o.id_utilisateur = ? AND p.date_suppression IS NULL
     ORDER BY p.numero_version DESC`,
    [objectifId, userId]
  );
}

/**
 * Crée une nouvelle version de programme (statut 'proposition' ou 'actif').
 * RM-03 : si activateImmediately=true, l'éventuel programme actif précédent passe à 'archive'.
 */
export async function createProgramme(
  db: DbAdapter,
  userId: UUID,
  input: CreateProgrammeInput
): Promise<Programme> {
  return db.withTransaction(async () => {
    const objectif = await db.getFirst<Objectif>(
      `SELECT * FROM objectif WHERE id_objectif = ? AND id_utilisateur = ? AND date_suppression IS NULL`,
      [input.id_objectif, userId]
    );
    if (!objectif) {
      throw new Error('Objectif introuvable ou accès non autorisé.');
    }

    const now = nowIso();
    const activate = Boolean(input.activateImmediately);

    if (activate) {
      await db.run(
        `UPDATE programme
         SET statut = 'archive', date_modification = ?,
             etat_sync = CASE WHEN etat_sync = 'en_attente_creation' THEN 'en_attente_creation' ELSE 'en_attente_maj' END
         WHERE id_objectif = ? AND statut = 'actif' AND date_suppression IS NULL`,
        [now, input.id_objectif]
      );
    }

    const versionRow = await db.getFirst<{ max_ver: number | null }>(
      `SELECT MAX(numero_version) AS max_ver FROM programme WHERE id_objectif = ?`,
      [input.id_objectif]
    );
    const nextVersion = (versionRow?.max_ver ?? 0) + 1;
    const programmeId = generateId();

    await db.run(
      `INSERT INTO programme (
        id_programme, id_objectif, id_recommandation, id_conversation, numero_version,
        origine, statut, date_creation, date_validation, valide_par_utilisateur,
        date_modification, date_suppression, etat_sync
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'en_attente_creation')`,
      [
        programmeId,
        input.id_objectif,
        input.id_recommandation ?? null,
        input.id_conversation ?? null,
        nextVersion,
        input.origine ?? 'manuelle',
        activate ? 'actif' : 'proposition',
        now,
        activate ? now : null,
        activate ? 1 : 0,
        now,
      ]
    );

    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'programme',
      id_entite: programmeId,
      type_action: 'creation',
      date_operation: now,
    });

    return (await db.getFirst<Programme>(`SELECT * FROM programme WHERE id_programme = ?`, [
      programmeId,
    ]))!;
  });
}

export async function activateProgramme(
  db: DbAdapter,
  userId: UUID,
  programmeId: UUID
): Promise<Programme> {
  return db.withTransaction(async () => {
    const target = await db.getFirst<Programme>(
      `SELECT p.*
       FROM programme p
       JOIN objectif o ON o.id_objectif = p.id_objectif
       WHERE p.id_programme = ? AND o.id_utilisateur = ? AND p.date_suppression IS NULL`,
      [programmeId, userId]
    );
    if (!target) {
      throw new Error('Programme introuvable ou accès non autorisé.');
    }

    const now = nowIso();
    await db.run(
      `UPDATE programme
       SET statut = 'archive', date_modification = ?,
           etat_sync = CASE WHEN etat_sync = 'en_attente_creation' THEN 'en_attente_creation' ELSE 'en_attente_maj' END
       WHERE id_objectif = ? AND statut = 'actif' AND id_programme != ? AND date_suppression IS NULL`,
      [now, target.id_objectif, programmeId]
    );

    await db.run(
      `UPDATE programme
       SET statut = 'actif', valide_par_utilisateur = 1, date_validation = ?, date_modification = ?,
           etat_sync = CASE WHEN etat_sync = 'en_attente_creation' THEN 'en_attente_creation' ELSE 'en_attente_maj' END
       WHERE id_programme = ?`,
      [now, now, programmeId]
    );

    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'programme',
      id_entite: programmeId,
      type_action: 'modification',
      payload: { statut: 'actif' },
      date_operation: now,
    });

    return (await db.getFirst<Programme>(`SELECT * FROM programme WHERE id_programme = ?`, [
      programmeId,
    ]))!;
  });
}

export async function refuseProgramme(
  db: DbAdapter,
  userId: UUID,
  programmeId: UUID
): Promise<Programme> {
  return db.withTransaction(async () => {
    const target = await db.getFirst<Programme>(
      `SELECT p.*
       FROM programme p
       JOIN objectif o ON o.id_objectif = p.id_objectif
       WHERE p.id_programme = ? AND o.id_utilisateur = ?
         AND p.statut = 'proposition' AND p.date_suppression IS NULL`,
      [programmeId, userId]
    );
    if (!target) {
      throw new Error('Proposition introuvable ou déjà traitée.');
    }

    const now = nowIso();
    await db.run(
      `UPDATE programme
       SET statut = 'refuse', date_modification = ?,
           etat_sync = CASE WHEN etat_sync = 'en_attente_creation' THEN 'en_attente_creation' ELSE 'en_attente_maj' END
       WHERE id_programme = ?`,
      [now, programmeId]
    );

    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'programme',
      id_entite: programmeId,
      type_action: 'modification',
      payload: { statut: 'refuse' },
      date_operation: now,
    });

    return (await db.getFirst<Programme>(`SELECT * FROM programme WHERE id_programme = ?`, [
      programmeId,
    ]))!;
  });
}

export async function createEtape(
  db: DbAdapter,
  userId: UUID,
  input: CreateEtapeInput
): Promise<Etape> {
  const errors = validateDateRangeAndDuration({
    titre: input.titre,
    dateDebut: input.date_debut_prevue ?? null,
    dateFin: input.date_fin_prevue ?? null,
  });
  if (errors.length > 0) {
    throw new Error(errors.join(' '));
  }
  if (!Number.isInteger(input.ordre) || input.ordre < 1) {
    throw new Error("L'ordre d'une étape doit être un entier supérieur ou égal à 1.");
  }

  return db.withTransaction(async () => {
    const prog = await db.getFirst<Programme>(
      `SELECT p.*
       FROM programme p
       JOIN objectif o ON o.id_objectif = p.id_objectif
       WHERE p.id_programme = ? AND o.id_utilisateur = ? AND p.date_suppression IS NULL`,
      [input.id_programme, userId]
    );
    if (!prog) {
      throw new Error('Programme introuvable ou accès non autorisé.');
    }

    const stepId = generateId();
    const now = nowIso();
    await db.run(
      `INSERT INTO etape (
        id_etape, id_programme, titre, description, ordre,
        date_debut_prevue, date_fin_prevue, statut, date_modification, date_suppression, etat_sync
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'a_faire', ?, NULL, 'en_attente_creation')`,
      [
        stepId,
        input.id_programme,
        input.titre.trim(),
        (input.description ?? '').trim(),
        input.ordre,
        input.date_debut_prevue ?? null,
        input.date_fin_prevue ?? null,
        now,
      ]
    );

    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'etape',
      id_entite: stepId,
      type_action: 'creation',
      date_operation: now,
    });

    return (await db.getFirst<Etape>(`SELECT * FROM etape WHERE id_etape = ?`, [stepId]))!;
  });
}

export async function createManualProgramme(
  db: DbAdapter,
  userId: UUID,
  objectifId: UUID,
  steps: CreateStepInput[]
): Promise<ProgrammeWithEtapes> {
  const programme = await createProgramme(db, userId, {
    id_objectif: objectifId,
    activateImmediately: true,
    origine: 'manuelle',
  });
  const etapes: Etape[] = [];
  for (let idx = 0; idx < steps.length; idx += 1) {
    const step = steps[idx]!;
    const created = await createEtape(db, userId, {
      id_programme: programme.id_programme,
      titre: step.titre,
      description: step.description,
      ordre: idx + 1,
      date_debut_prevue: step.date_debut_prevue ?? null,
      date_fin_prevue: step.date_fin_prevue ?? null,
    });
    etapes.push(created);
  }
  return { programme, etapes };
}

/**
 * Met à jour le statut d'une étape et recalcule la progression de l'objectif si mode_progression = 'etapes' (RM-13).
 */
export async function updateEtapeStatut(
  db: DbAdapter,
  userId: UUID,
  etapeId: UUID,
  statut: StatutEtape
): Promise<Etape> {
  return db.withTransaction(async () => {
    const context = await db.getFirst<{ id_objectif: UUID; mode_progression: string }>(
      `SELECT p.id_objectif, o.mode_progression
       FROM etape e
       JOIN programme p ON p.id_programme = e.id_programme
       JOIN objectif o ON o.id_objectif = p.id_objectif
       WHERE e.id_etape = ? AND o.id_utilisateur = ? AND e.date_suppression IS NULL`,
      [etapeId, userId]
    );
    if (!context) {
      throw new Error('Étape introuvable ou accès non autorisé.');
    }

    const now = nowIso();
    await db.run(
      `UPDATE etape
       SET statut = ?, date_modification = ?,
           etat_sync = CASE WHEN etat_sync = 'en_attente_creation' THEN 'en_attente_creation' ELSE 'en_attente_maj' END
       WHERE id_etape = ?`,
      [statut, now, etapeId]
    );

    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'etape',
      id_entite: etapeId,
      type_action: 'modification',
      payload: { statut },
      date_operation: now,
    });

    if (context.mode_progression === 'etapes') {
      const counts = await db.getFirst<{ total: number; done: number }>(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN e.statut = 'terminee' THEN 1 ELSE 0 END) AS done
         FROM etape e
         JOIN programme p ON p.id_programme = e.id_programme
         WHERE p.id_objectif = ? AND p.statut = 'actif' AND e.date_suppression IS NULL
           AND e.statut != 'abandonnee'`,
        [context.id_objectif]
      );
      if (counts && counts.total > 0) {
        const progression = Math.round((counts.done / counts.total) * 100);
        await db.run(
          `UPDATE objectif
           SET progression_pourcent = ?, date_modification = ?,
               etat_sync = CASE WHEN etat_sync = 'en_attente_creation' THEN 'en_attente_creation' ELSE 'en_attente_maj' END
           WHERE id_objectif = ?`,
          [progression, now, context.id_objectif]
        );
      }
    }

    return (await db.getFirst<Etape>(`SELECT * FROM etape WHERE id_etape = ?`, [etapeId]))!;
  });
}

export async function softDeleteEtape(
  db: DbAdapter,
  userId: UUID,
  etapeId: UUID
): Promise<void> {
  const now = nowIso();
  await db.withTransaction(async () => {
    const context = await db.getFirst<{ id_etape: UUID }>(
      `SELECT e.id_etape
       FROM etape e
       JOIN programme p ON p.id_programme = e.id_programme
       JOIN objectif o ON o.id_objectif = p.id_objectif
       WHERE e.id_etape = ? AND o.id_utilisateur = ? AND e.date_suppression IS NULL`,
      [etapeId, userId]
    );
    if (!context) {
      throw new Error('Étape introuvable ou déjà supprimée.');
    }

    await db.run(
      `UPDATE etape
       SET date_suppression = ?, date_modification = ?, etat_sync = 'en_attente_maj'
       WHERE id_etape = ?`,
      [now, now, etapeId]
    );

    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'etape',
      id_entite: etapeId,
      type_action: 'suppression',
      date_operation: now,
    });
  });
}
