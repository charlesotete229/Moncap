import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import type { DbAdapter, SqlValue } from '../../db/adapter.ts';
import { initializeDatabase } from '../../db/schemaSql.ts';
import {
  getDailyBilanSnapshot,
  getProductivityStatsForRange,
  saveDailyBilan,
} from '../bilanRepository.ts';
import { createObjectif, listObjectifs } from '../objectifRepository.ts';
import {
  createManualProgramme,
  getActiveProgrammeWithSteps,
  listProgrammeVersions,
  updateEtapeStatut,
} from '../programmeRepository.ts';
import { countPendingSyncOperations } from '../syncOutbox.ts';
import {
  createTache,
  listHistoriqueTache,
  listOverdueTaches,
  listTachesByDate,
  postponeTache,
} from '../tacheRepository.ts';
import { ensureLocalUserAndPreferences } from '../userRepository.ts';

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
      const row = stmt.get(...params) as T | undefined;
      return row ?? null;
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

test('Phase 1 repositories: local profile, objectives, tasks, postpone RM-10 and daily review RM-08/RM-11/RM-12', async () => {
  const db = createNodeSqliteAdapter();
  await initializeDatabase(db);

  const { utilisateur, preference } = await ensureLocalUserAndPreferences(db);
  assert.equal(utilisateur.mode_compte, 'local');
  assert.equal(preference.heure_bilan, '20:00');

  const obj = await createObjectif(db, utilisateur.id_utilisateur, {
    titre: 'Préparer le module Phase 1',
    type_periode: 'hebdomadaire',
    date_debut: '2026-11-23',
    date_echeance: '2026-11-30',
    priorite: 'haute',
  });
  const objs = await listObjectifs(db, utilisateur.id_utilisateur);
  assert.equal(objs.length, 1);
  assert.equal(objs[0]?.titre, 'Préparer le module Phase 1');

  const t1 = await createTache(db, utilisateur.id_utilisateur, {
    titre: 'Implémenter SQLite',
    id_objectif: obj.id_objectif,
    date_prevue: '2026-11-26',
    duree_estimee: 60,
  });
  const t2 = await createTache(db, utilisateur.id_utilisateur, {
    titre: 'Rédiger les écrans',
    id_objectif: obj.id_objectif,
    date_prevue: '2026-11-26',
    duree_estimee: 90,
  });
  const overdue = await createTache(db, utilisateur.id_utilisateur, {
    titre: 'Tâche en retard',
    date_prevue: '2026-11-24',
  });

  const overdueList = await listOverdueTaches(db, utilisateur.id_utilisateur, '2026-11-26');
  assert.equal(overdueList.length, 1);
  assert.equal(overdueList[0]?.id_tache, overdue.id_tache);

  // Bilan du 2026-11-26 : t1 terminée, t2 reportée au 2026-11-27
  const bilan = await saveDailyBilan(db, utilisateur.id_utilisateur, '2026-11-26', {
    commentaireGeneral: 'Bonne avancée',
    valider: true,
    evaluations: [
      { id_tache: t1.id_tache, statut_evalue: 'terminee', commentaire: 'OK' },
      {
        id_tache: t2.id_tache,
        statut_evalue: 'reportee',
        commentaire: 'Manque de temps',
        nouvelle_date_report: '2026-11-27',
      },
    ],
  });
  assert.equal(bilan.statut_bilan, 'valide');

  // Vérifie que t2 est maintenant au 2026-11-27 avec nb_reports=1 et statut='a_faire'
  const tasksTomorrow = await listTachesByDate(db, utilisateur.id_utilisateur, '2026-11-27');
  assert.equal(tasksTomorrow.length, 1);
  assert.equal(tasksTomorrow[0]?.nb_reports, 1);
  assert.equal(tasksTomorrow[0]?.statut, 'a_faire');

  // Et que le snapshot du 2026-11-26 garde t2 visible via son évaluation de bilan
  const snapToday = await getDailyBilanSnapshot(db, utilisateur.id_utilisateur, '2026-11-26');
  assert.equal(snapToday.taches.length, 2);
  assert.equal(snapToday.evaluations.length, 2);

  // Historique RM-10 contient la trace du report
  const hist = await listHistoriqueTache(db, t2.id_tache);
  assert.equal(hist[0]?.type_evenement, 'report');
  assert.equal(hist[0]?.ancienne_date_prevue, '2026-11-26');
  assert.equal(hist[0]?.nouvelle_date_prevue, '2026-11-27');

  // Statistiques RM-11 / RM-12 : 1 terminée (100% sur clôturées), 1 reportée (50% taux report)
  const stats = await getProductivityStatsForRange(
    db,
    utilisateur.id_utilisateur,
    '2026-11-01',
    '2026-11-30'
  );
  assert.equal(stats.tauxRealisationPondere, 100);
  assert.equal(stats.tauxReport, 50);

  // Report direct supplémentaire fonctionne et incrémente nb_reports
  const postponed = await postponeTache(
    db,
    utilisateur.id_utilisateur,
    overdue.id_tache,
    '2026-11-28',
    '10:00',
    'Replanifiée'
  );
  assert.equal(postponed.nb_reports, 1);

  const pendingSync = await countPendingSyncOperations(db, utilisateur.id_utilisateur);
  assert.ok(pendingSync > 0);

  // Programme manuel v1 -> v2 (RM-02 / RM-03) et progression basée sur étapes (RM-13)
  const prog1 = await createManualProgramme(db, utilisateur.id_utilisateur, obj.id_objectif, [
    { titre: 'Étape 1' },
    { titre: 'Étape 2' },
  ]);
  assert.equal(prog1.programme.numero_version, 1);
  assert.equal(prog1.etapes.length, 2);

  const prog2 = await createManualProgramme(db, utilisateur.id_utilisateur, obj.id_objectif, [
    { titre: 'Nouvelle étape A' },
    { titre: 'Nouvelle étape B' },
  ]);
  assert.equal(prog2.programme.numero_version, 2);

  const versions = await listProgrammeVersions(db, utilisateur.id_utilisateur, obj.id_objectif);
  assert.equal(versions.length, 2);
  assert.equal(versions[0]?.statut, 'actif');
  assert.equal(versions[1]?.statut, 'archive');

  const active = await getActiveProgrammeWithSteps(db, utilisateur.id_utilisateur, obj.id_objectif);
  assert.equal(active?.programme.id_programme, prog2.programme.id_programme);

  const updatedStep = await updateEtapeStatut(
    db,
    utilisateur.id_utilisateur,
    prog2.etapes[0]!.id_etape,
    'terminee'
  );
  assert.equal(updatedStep.statut, 'terminee');

  const refreshedObj = await db.getFirst<{ progression_pourcent: number }>(
    `SELECT progression_pourcent FROM objectif WHERE id_objectif = ?`,
    [obj.id_objectif]
  );
  assert.equal(refreshedObj?.progression_pourcent, 50);

  // Tâche liée à l'étape hérite automatiquement de id_objectif (RM-06)
  const stepTask = await createTache(db, utilisateur.id_utilisateur, {
    titre: 'Tâche liée à étape A',
    id_etape: prog2.etapes[0]!.id_etape,
  });
  assert.equal(stepTask.id_objectif, obj.id_objectif);
});
