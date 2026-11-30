/**
 * RM-15 — Réajustement de programme.
 *
 * Lorsqu'un réajustement est accepté :
 * 1. L'ancien programme actif passe à `archive`.
 * 2. Un nouveau programme `actif` (numéro de version + 1, origine `reajustement_ia` ou `manuelle`) est créé.
 * 3. Les tâches futures non clôturées (`a_faire`, `en_cours`) liées à l'ancien programme
 *    passent à `remplacee` avec un lien `id_tache_origine` vers les nouvelles tâches créées.
 * 4. Les tâches déjà évaluées (`terminee`, `partiellement_realisee`, `non_realisee`) restent
 *    attachées à l'ancienne version pour préserver l'historique statistique.
 */

import type { DbAdapter } from '../db/adapter.ts';
import type { ISODate, ISOTime, OrigineDonnee, Priorite, UUID } from '../domain/types.ts';
import { generateId, nowIso } from '../utils/id.ts';
import type { Programme } from './programmeRepository.ts';
import { enqueueSyncOperation } from './syncOutbox.ts';

export interface NouvellesTacheInput {
  titre: string;
  description?: string;
  date_prevue?: ISODate | null;
  heure_debut?: ISOTime | null;
  duree_estimee?: number | null;
  priorite?: Priorite;
  id_etape?: UUID | null;
  /** UUID de l'ancienne tâche remplacée (optionnel). */
  id_tache_origine?: UUID | null;
}

export interface ReajustementInput {
  id_objectif: UUID;
  origine?: OrigineDonnee;
  nouvellesTaches: NouvellesTacheInput[];
}

export interface ReajustementResult {
  ancienProgramme: Programme;
  nouveauProgramme: Programme;
  tachesRemplacees: number;
  tachesCreees: UUID[];
}

/**
 * Applique un réajustement : archive le programme actif, crée un nouveau,
 * marque `remplacee` les tâches futures non clôturées, crée les nouvelles tâches.
 */
export async function applyReajustement(
  db: DbAdapter,
  userId: UUID,
  input: ReajustementInput
): Promise<ReajustementResult> {
  return db.withTransaction(async () => {
    const now = nowIso();

    // 1. Trouver le programme actif
    const ancienProg = await db.getFirst<Programme>(
      `SELECT * FROM programme
       WHERE id_objectif = ? AND statut = 'actif' AND date_suppression IS NULL`,
      [input.id_objectif]
    );
    if (!ancienProg) throw new Error("Aucun programme actif pour cet objectif.");

    // 2. Archiver l'ancien programme
    await db.run(
      `UPDATE programme
       SET statut = 'archive', date_modification = ?,
           etat_sync = CASE WHEN etat_sync = 'en_attente_creation' THEN 'en_attente_creation' ELSE 'en_attente_maj' END
       WHERE id_programme = ?`,
      [now, ancienProg.id_programme]
    );
    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'programme',
      id_entite: ancienProg.id_programme,
      type_action: 'modification',
      payload: { statut: 'archive' },
      date_operation: now,
    });

    // 3. Créer le nouveau programme actif
    const nouveauProgId = generateId();
    const nextVersion = ancienProg.numero_version + 1;
    await db.run(
      `INSERT INTO programme (
        id_programme, id_objectif, id_recommandation, id_conversation,
        numero_version, origine, statut, date_creation, date_validation,
        valide_par_utilisateur, date_modification, date_suppression, etat_sync
      ) VALUES (?, ?, NULL, NULL, ?, ?, 'actif', ?, ?, 1, ?, NULL, 'en_attente_creation')`,
      [
        nouveauProgId,
        input.id_objectif,
        nextVersion,
        input.origine ?? 'manuelle',
        now, now, now,
      ]
    );
    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'programme',
      id_entite: nouveauProgId,
      type_action: 'creation',
      date_operation: now,
    });

    // 4. Marquer `remplacee` les tâches futures non clôturées de l'ancien programme
    // (tâches liées aux étapes du programme archivé, statut a_faire ou en_cours)
    const tachesARemplacer = await db.getAll<{ id_tache: UUID }>(
      `SELECT DISTINCT t.id_tache
       FROM tache t
       LEFT JOIN etape e ON e.id_etape = t.id_etape
       LEFT JOIN programme p ON p.id_programme = e.id_programme
       WHERE t.id_utilisateur = ?
         AND t.date_suppression IS NULL
         AND t.statut IN ('a_faire', 'en_cours')
         AND (
           p.id_programme = ?
           OR (t.id_etape IS NULL AND t.id_objectif = ?)
         )`,
      [userId, ancienProg.id_programme, input.id_objectif]
    );

    for (const { id_tache } of tachesARemplacer) {
      await db.run(
        `UPDATE tache
         SET statut = 'remplacee', date_modification = ?,
             etat_sync = CASE WHEN etat_sync = 'en_attente_creation' THEN 'en_attente_creation' ELSE 'en_attente_maj' END
         WHERE id_tache = ?`,
        [now, id_tache]
      );
      await db.run(
        `INSERT INTO historique_tache (
          id_historique, id_tache, type_evenement, ancien_statut, nouveau_statut,
          ancienne_date_prevue, nouvelle_date_prevue, ancienne_heure_debut, nouvelle_heure_debut,
          date_modification, commentaire, etat_sync
        ) VALUES (?, ?, 'changement_statut', 'a_faire', 'remplacee', NULL, NULL, NULL, NULL, ?, 'RM-15: réajustement', 'en_attente_creation')`,
        [generateId(), id_tache, now]
      );
      await enqueueSyncOperation(db, {
        id_utilisateur: userId,
        type_entite: 'tache',
        id_entite: id_tache,
        type_action: 'modification',
        payload: { statut: 'remplacee' },
        date_operation: now,
      });
    }

    // 5. Créer les nouvelles tâches liées au nouveau programme
    const tachesCreees: UUID[] = [];
    for (const t of input.nouvellesTaches) {
      const newId = generateId();
      await db.run(
        `INSERT INTO tache (
          id_tache, id_utilisateur, id_etape, id_objectif, id_tache_origine,
          titre, description, date_prevue, heure_debut, duree_estimee, priorite,
          statut, origine, nb_reports, date_creation, date_modification, date_suppression, etat_sync
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'a_faire', ?, 0, ?, ?, NULL, 'en_attente_creation')`,
        [
          newId, userId,
          t.id_etape ?? null,
          input.id_objectif,
          t.id_tache_origine ?? null,
          t.titre.trim(),
          (t.description ?? '').trim(),
          t.date_prevue ?? null,
          t.heure_debut ?? null,
          t.duree_estimee ?? null,
          t.priorite ?? 'moyenne',
          input.origine ?? 'manuelle',
          now, now,
        ]
      );
      await db.run(
        `INSERT INTO historique_tache (
          id_historique, id_tache, type_evenement, ancien_statut, nouveau_statut,
          ancienne_date_prevue, nouvelle_date_prevue, ancienne_heure_debut, nouvelle_heure_debut,
          date_modification, commentaire, etat_sync
        ) VALUES (?, ?, 'changement_statut', NULL, 'a_faire', NULL, ?, NULL, ?, ?, 'Créée par réajustement', 'en_attente_creation')`,
        [generateId(), newId, t.date_prevue ?? null, t.heure_debut ?? null, now]
      );
      await enqueueSyncOperation(db, {
        id_utilisateur: userId,
        type_entite: 'tache',
        id_entite: newId,
        type_action: 'creation',
        date_operation: now,
      });
      tachesCreees.push(newId);
    }

    const ancienProgFinal = (await db.getFirst<Programme>(
      `SELECT * FROM programme WHERE id_programme = ?`,
      [ancienProg.id_programme]
    ))!;
    const nouveauProgFinal = (await db.getFirst<Programme>(
      `SELECT * FROM programme WHERE id_programme = ?`,
      [nouveauProgId]
    ))!;

    return {
      ancienProgramme: ancienProgFinal,
      nouveauProgramme: nouveauProgFinal,
      tachesRemplacees: tachesARemplacer.length,
      tachesCreees,
    };
  });
}
