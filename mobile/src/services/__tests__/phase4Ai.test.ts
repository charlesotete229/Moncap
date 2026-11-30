import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import type { DbAdapter, SqlValue } from '../../db/adapter.ts';
import { initializeDatabase } from '../../db/schemaSql.ts';
import { createObjectif } from '../../repositories/objectifRepository.ts';
import { createProgramme, getActiveProgramme } from '../../repositories/programmeRepository.ts';
import { listRecommandations } from '../../repositories/recommandationRepository.ts';
import { createTache, listTachesByDate } from '../../repositories/tacheRepository.ts';
import { ensureLocalUserAndPreferences } from '../../repositories/userRepository.ts';
import {
  acceptAndApplyAiReajustement,
  analyzeAndSaveRecommendations,
  decideRecommendation,
  proposeAiReajustement,
} from '../aiService.ts';
import type { FetchLike } from '../syncService.ts';

function createNodeSqliteAdapter(): DbAdapter {
  const db = new DatabaseSync(':memory:');
  return {
    async exec(sql: string) {
      db.exec(sql);
    },
    async run(sql: string, params: SqlValue[] = []) {
      const stmt = db.prepare(sql);
      const res = stmt.run(...params);
      return { changes: Number(res.changes ?? 0) };
    },
    async getFirst<T>(sql: string, params: SqlValue[] = []) {
      const stmt = db.prepare(sql);
      return (stmt.get(...params) as T | undefined) ?? null;
    },
    async getAll<T>(sql: string, params: SqlValue[] = []) {
      const stmt = db.prepare(sql);
      return stmt.all(...params) as T[];
    },
    async withTransaction<T>(fn: () => Promise<T>): Promise<T> {
      db.exec('BEGIN IMMEDIATE');
      try {
        const res = await fn();
        db.exec('COMMIT');
        return res;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

test('Phase 4 mobile: recommendations RM-14 and reajustement propose/apply RM-04/RM-15', async () => {
  const db = createNodeSqliteAdapter();
  await initializeDatabase(db);

  const { utilisateur } = await ensureLocalUserAndPreferences(db);
  const uid = utilisateur.id_utilisateur;
  const obj = await createObjectif(db, uid, {
    titre: 'Lancer le prototype',
    type_periode: 'mensuel',
  });
  const p1 = await createProgramme(db, uid, {
    id_objectif: obj.id_objectif,
    activateImmediately: true,
  });
  const t1 = await createTache(db, uid, {
    titre: 'Tâche en retard',
    id_objectif: obj.id_objectif,
    date_prevue: '2026-11-20',
  });

  const mockFetch: FetchLike = async (url) => {
    if (url.endsWith('/api/v1/ai/recommendations/analyze')) {
      return new Response(
        JSON.stringify([
          {
            id_recommandation: 'rec-uuid-1',
            id_objectif: obj.id_objectif,
            type_recommandation: 'reajustement_charge',
            contenu: '1 tâche est en retard. Pensez à réajuster.',
            statut_recommandation: 'en_attente',
            limites_donnees: 'Données limitées',
            date_generation: '2026-11-26T14:30:00',
          },
        ]),
        { status: 200 }
      );
    }
    if (url.includes('/api/v1/ai/recommendations/rec-uuid-1')) {
      return new Response(JSON.stringify({ statut_recommandation: 'acceptee' }), { status: 200 });
    }
    if (url.endsWith('/api/v1/ai/reajustements/propose')) {
      return new Response(
        JSON.stringify({
          id_programme_proposition: 'prop-server-2',
          id_recommandation: 'rec-reaj-1',
          id_objectif: obj.id_objectif,
          numero_version_proposee: 2,
          statut: 'proposition',
          resume: 'Replanification vers le 2026-11-28',
          taches_impactees_count: 1,
          nouvelles_taches: [
            {
              id_tache_origine: t1.id_tache,
              titre: 'Tâche en retard (allégée)',
              description: '',
              date_prevue: '2026-11-28',
              heure_debut: null,
              duree_estimee: 30,
              priorite: 'haute',
            },
          ],
        }),
        { status: 200 }
      );
    }
    if (url.endsWith('/api/v1/ai/reajustements/apply')) {
      return new Response(
        JSON.stringify({
          ancien_programme_id: p1.id_programme,
          nouveau_programme_id: 'prop-server-2',
          nouveau_numero_version: 2,
          taches_remplacees: 1,
          taches_creees: ['new-t'],
        }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 404 });
  };

  // 1. Analyse & stockage local des recommandations (RM-14)
  const recs = await analyzeAndSaveRecommendations(db, uid, {
    apiBaseUrl: 'http://localhost:8000',
    token: 'jwt',
    fetchFn: mockFetch,
  });
  assert.equal(recs.length, 1);

  await decideRecommendation(db, uid, {
    apiBaseUrl: 'http://localhost:8000',
    token: 'jwt',
    idRecommandation: 'rec-uuid-1',
    statut: 'acceptee',
    fetchFn: mockFetch,
  });
  const localRecs = await listRecommandations(db, uid);
  assert.equal(localRecs[0]?.statut_recommandation, 'acceptee');

  // 2. Proposition de réajustement (RM-04 : programme actif v1 inchangé avant validation)
  const proposal = await proposeAiReajustement({
    apiBaseUrl: 'http://localhost:8000',
    token: 'jwt',
    idObjectif: obj.id_objectif,
    dateReference: '2026-11-26',
    fetchFn: mockFetch,
  });
  const beforeApply = await getActiveProgramme(db, obj.id_objectif);
  assert.equal(beforeApply?.id_programme, p1.id_programme);

  // 3. Validation explicite et application locale + serveur (RM-15)
  const applied = await acceptAndApplyAiReajustement(db, uid, {
    apiBaseUrl: 'http://localhost:8000',
    token: 'jwt',
    proposal,
    fetchFn: mockFetch,
  });
  assert.equal(applied.ancienProgramme.statut, 'archive');
  assert.equal(applied.nouveauProgramme.numero_version, 2);
  assert.equal(applied.tachesRemplacees, 1);

  const replanned = await listTachesByDate(db, uid, '2026-11-28');
  assert.equal(replanned.length, 1);
  assert.equal(replanned[0]?.id_tache_origine, t1.id_tache);
});
