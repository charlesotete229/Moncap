import type { DbAdapter } from '../db/adapter.ts';
import { computeProductivityStats, type ProductivityStats } from '../domain/productivity.ts';
import type {
  Bilan,
  EvaluationBilan,
  ISODate,
  StatutEvaluationBilan,
  Tache,
  UUID,
} from '../domain/types.ts';
import { addDaysToIsoDate, generateId, nowIso } from '../utils/id.ts';
import { enqueueSyncOperation } from './syncOutbox.ts';
import { changeTacheStatutInTx, postponeTacheInTx } from './tacheRepository.ts';

export interface DailyBilanSnapshot {
  bilan: Bilan | null;
  taches: Tache[];
  evaluations: EvaluationBilan[];
}

export async function getDailyBilanSnapshot(
  db: DbAdapter,
  userId: UUID,
  dateBilan: ISODate
): Promise<DailyBilanSnapshot> {
  const bilan = await db.getFirst<Bilan>(
    `SELECT * FROM bilan
     WHERE id_utilisateur = ? AND date_bilan = ? AND date_suppression IS NULL`,
    [userId, dateBilan]
  );

  const evaluations = bilan
    ? await db.getAll<EvaluationBilan>(
        `SELECT * FROM evaluation_bilan WHERE id_bilan = ?`,
        [bilan.id_bilan]
      )
    : [];

  // Inclut les tâches prévues ce jour-là ET celles déjà évaluées dans ce bilan (ex: après report).
  const taches = await db.getAll<Tache>(
    `SELECT DISTINCT t.*
     FROM tache t
     LEFT JOIN evaluation_bilan eb ON eb.id_tache = t.id_tache AND eb.id_bilan = ?
     WHERE t.id_utilisateur = ?
       AND t.date_suppression IS NULL
       AND t.statut != 'remplacee'
       AND (t.date_prevue = ? OR eb.id_evaluation IS NOT NULL)
     ORDER BY CASE WHEN t.heure_debut IS NULL THEN 1 ELSE 0 END, t.heure_debut ASC`,
    [bilan?.id_bilan ?? '', userId, dateBilan]
  );

  return { bilan, taches, evaluations };
}

export interface EvaluationInput {
  id_tache: UUID;
  statut_evalue: StatutEvaluationBilan;
  commentaire?: string;
  nouvelle_date_report?: ISODate;
}

/**
 * Enregistre ou valide un bilan quotidien (RM-08, RM-10, 8.4).
 */
export async function saveDailyBilan(
  db: DbAdapter,
  userId: UUID,
  dateBilan: ISODate,
  input: {
    commentaireGeneral?: string;
    valider?: boolean;
    evaluations: EvaluationInput[];
  }
): Promise<Bilan> {
  return db.withTransaction(async () => {
    const now = nowIso();
    let bilan = await db.getFirst<Bilan>(
      `SELECT * FROM bilan WHERE id_utilisateur = ? AND date_bilan = ? AND date_suppression IS NULL`,
      [userId, dateBilan]
    );

    const nextStatut = input.valider ? 'valide' : bilan?.statut_bilan ?? 'brouillon';
    const nextDateValidation = input.valider ? now : bilan?.date_validation ?? null;
    const commentGen = (input.commentaireGeneral ?? bilan?.commentaire_general ?? '').trim();

    if (!bilan) {
      const idBilan = generateId();
      await db.run(
        `INSERT INTO bilan (
          id_bilan, id_utilisateur, date_bilan, commentaire_general, date_validation,
          statut_bilan, date_modification, date_suppression, etat_sync
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'en_attente_creation')`,
        [idBilan, userId, dateBilan, commentGen, nextDateValidation, nextStatut, now]
      );
      bilan = (await db.getFirst<Bilan>(`SELECT * FROM bilan WHERE id_bilan = ?`, [idBilan]))!;
      await enqueueSyncOperation(db, {
        id_utilisateur: userId,
        type_entite: 'bilan',
        id_entite: idBilan,
        type_action: 'creation',
        date_operation: now,
      });
    } else {
      await db.run(
        `UPDATE bilan
         SET commentaire_general = ?, date_validation = ?, statut_bilan = ?, date_modification = ?,
             etat_sync = CASE WHEN etat_sync = 'en_attente_creation' THEN 'en_attente_creation' ELSE 'en_attente_maj' END
         WHERE id_bilan = ?`,
        [commentGen, nextDateValidation, nextStatut, now, bilan.id_bilan]
      );
      await enqueueSyncOperation(db, {
        id_utilisateur: userId,
        type_entite: 'bilan',
        id_entite: bilan.id_bilan,
        type_action: 'modification',
        date_operation: now,
      });
    }

    for (const item of input.evaluations) {
      const comment = (item.commentaire ?? '').trim();
      const existingEval = await db.getFirst<EvaluationBilan>(
        `SELECT * FROM evaluation_bilan WHERE id_bilan = ? AND id_tache = ?`,
        [bilan.id_bilan, item.id_tache]
      );

      if (existingEval) {
        await db.run(
          `UPDATE evaluation_bilan
           SET statut_evalue = ?, commentaire = ?, date_evaluation = ?, date_modification = ?,
               etat_sync = CASE WHEN etat_sync = 'en_attente_creation' THEN 'en_attente_creation' ELSE 'en_attente_maj' END
           WHERE id_evaluation = ?`,
          [item.statut_evalue, comment, now, now, existingEval.id_evaluation]
        );
      } else {
        await db.run(
          `INSERT INTO evaluation_bilan (
            id_evaluation, id_bilan, id_tache, statut_evalue, commentaire,
            date_evaluation, date_modification, etat_sync
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'en_attente_creation')`,
          [generateId(), bilan.id_bilan, item.id_tache, item.statut_evalue, comment, now, now]
        );
      }

      if (item.statut_evalue === 'reportee') {
        const nextDate = item.nouvelle_date_report ?? addDaysToIsoDate(dateBilan, 1);
        await postponeTacheInTx(db, userId, item.id_tache, nextDate, undefined, comment);
      } else {
        await changeTacheStatutInTx(db, userId, item.id_tache, item.statut_evalue, comment);
      }
    }

    return (await db.getFirst<Bilan>(`SELECT * FROM bilan WHERE id_bilan = ?`, [bilan.id_bilan]))!;
  });
}

export async function getProductivityStatsForRange(
  db: DbAdapter,
  userId: UUID,
  startDate: ISODate,
  endDate: ISODate
): Promise<ProductivityStats> {
  const rows = await db.getAll<Pick<EvaluationBilan, 'statut_evalue'>>(
    `SELECT eb.statut_evalue
     FROM evaluation_bilan eb
     JOIN bilan b ON b.id_bilan = eb.id_bilan
     WHERE b.id_utilisateur = ?
       AND b.date_suppression IS NULL
       AND b.date_bilan BETWEEN ? AND ?`,
    [userId, startDate, endDate]
  );

  return computeProductivityStats(rows);
}

export async function listRecentBilans(db: DbAdapter, userId: UUID, limit = 14): Promise<Bilan[]> {
  return db.getAll<Bilan>(
    `SELECT * FROM bilan
     WHERE id_utilisateur = ? AND date_suppression IS NULL
     ORDER BY date_bilan DESC
     LIMIT ?`,
    [userId, limit]
  );
}
