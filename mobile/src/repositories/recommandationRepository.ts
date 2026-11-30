import type { DbAdapter } from '../db/adapter.ts';
import type { EtatSync, ISODateTime, UUID } from '../domain/types.ts';
import { nowIso } from '../utils/id.ts';

export type StatutRecommandation = 'en_attente' | 'acceptee' | 'refusee' | 'ignoree';

export interface RecommandationIA {
  id_recommandation: UUID;
  id_utilisateur: UUID;
  id_objectif: UUID | null;
  type_recommandation: string;
  contenu: string;
  date_generation: ISODateTime;
  statut_recommandation: StatutRecommandation;
  contexte_analyse: string;
  date_modification: ISODateTime;
  date_suppression: ISODateTime | null;
  etat_sync: EtatSync;
}

export async function saveRecommandationLocally(
  db: DbAdapter,
  userId: UUID,
  input: {
    id_recommandation: UUID;
    id_objectif?: UUID | null;
    type_recommandation: string;
    contenu: string;
    date_generation: ISODateTime;
    statut_recommandation?: StatutRecommandation;
    limites_donnees?: string | null;
  }
): Promise<RecommandationIA> {
  const now = nowIso();
  const ctx = JSON.stringify({ limites_donnees: input.limites_donnees ?? null });

  await db.run(
    `INSERT OR REPLACE INTO recommandation_ia (
      id_recommandation, id_utilisateur, id_objectif, type_recommandation, contenu,
      date_generation, statut_recommandation, contexte_analyse, date_modification,
      date_suppression, etat_sync
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'synchronise')`,
    [
      input.id_recommandation,
      userId,
      input.id_objectif ?? null,
      input.type_recommandation,
      input.contenu,
      input.date_generation,
      input.statut_recommandation ?? 'en_attente',
      ctx,
      now,
    ]
  );

  return (await db.getFirst<RecommandationIA>(
    `SELECT * FROM recommandation_ia WHERE id_recommandation = ?`,
    [input.id_recommandation]
  ))!;
}

export async function listRecommandations(
  db: DbAdapter,
  userId: UUID
): Promise<RecommandationIA[]> {
  return db.getAll<RecommandationIA>(
    `SELECT * FROM recommandation_ia
     WHERE id_utilisateur = ? AND date_suppression IS NULL
     ORDER BY date_generation DESC`,
    [userId]
  );
}

export async function updateRecommandationStatutLocally(
  db: DbAdapter,
  userId: UUID,
  idRecommandation: UUID,
  statut: Exclude<StatutRecommandation, 'en_attente'>
): Promise<void> {
  const now = nowIso();
  await db.run(
    `UPDATE recommandation_ia
     SET statut_recommandation = ?, date_modification = ?, etat_sync = 'synchronise'
     WHERE id_recommandation = ? AND id_utilisateur = ?`,
    [statut, now, idRecommandation, userId]
  );
}
