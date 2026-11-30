import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import type { DbAdapter, SqlValue } from '../../db/adapter.ts';
import { initializeDatabase } from '../../db/schemaSql.ts';
import { createObjectif } from '../objectifRepository.ts';
import { createProgramme, getActiveProgramme } from '../programmeRepository.ts';
import { applyReajustement } from '../reajustementRepository.ts';
import { createTache, listTachesByDate } from '../tacheRepository.ts';
import { ensureLocalUserAndPreferences } from '../userRepository.ts';

function makeDb(): DbAdapter {
  const db = new DatabaseSync(':memory:');
  return {
    async exec(sql: string) { db.exec(sql); },
    async run(sql: string, params: SqlValue[] = []) {
      const stmt = db.prepare(sql);
      const res = stmt.run(...params);
      return { changes: Number(res.changes ?? 0) };
    },
    async getFirst<T>(sql: string, params: SqlValue[] = []) {
      return (db.prepare(sql).get(...params) as T | undefined) ?? null;
    },
    async getAll<T>(sql: string, params: SqlValue[] = []) {
      return db.prepare(sql).all(...params) as T[];
    },
    async withTransaction<T>(fn: () => Promise<T>): Promise<T> {
      db.exec('BEGIN IMMEDIATE');
      try { const r = await fn(); db.exec('COMMIT'); return r; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}

test('RM-15 : réajustement archive l\'ancien programme, passe les tâches à remplacee, crée les nouvelles', async () => {
  const db = makeDb();
  await initializeDatabase(db);

  const { utilisateur } = await ensureLocalUserAndPreferences(db);
  const uid = utilisateur.id_utilisateur;

  const obj = await createObjectif(db, uid, { titre: 'Projet Alpha', type_periode: 'mensuel' });

  // Programme v1 actif
  const p1 = await createProgramme(db, uid, { id_objectif: obj.id_objectif, activateImmediately: true });

  // 2 tâches liées à l'objectif, prévues dans le futur
  const t1 = await createTache(db, uid, { titre: 'Tâche A', id_objectif: obj.id_objectif, date_prevue: '2027-01-05' });
  const t2 = await createTache(db, uid, { titre: 'Tâche B', id_objectif: obj.id_objectif, date_prevue: '2027-01-06' });

  // Réajustement : crée p2, remplace t1+t2, crée 2 nouvelles tâches
  const result = await applyReajustement(db, uid, {
    id_objectif: obj.id_objectif,
    origine: 'reajustement_ia',
    nouvellesTaches: [
      { titre: 'Tâche A bis', date_prevue: '2027-01-10', id_tache_origine: t1.id_tache },
      { titre: 'Tâche B bis', date_prevue: '2027-01-11', id_tache_origine: t2.id_tache },
    ],
  });

  // Ancien programme archivé
  assert.equal(result.ancienProgramme.id_programme, p1.id_programme);
  assert.equal(result.ancienProgramme.statut, 'archive');

  // Nouveau programme actif v2
  assert.equal(result.nouveauProgramme.statut, 'actif');
  assert.equal(result.nouveauProgramme.numero_version, 2);

  // 2 tâches remplacées
  assert.equal(result.tachesRemplacees, 2);

  // 2 nouvelles tâches créées
  assert.equal(result.tachesCreees.length, 2);

  // Les anciennes tâches sont bien 'remplacee'
  const t1Updated = await db.getFirst<{ statut: string }>(
    `SELECT statut FROM tache WHERE id_tache = ?`, [t1.id_tache]
  );
  assert.equal(t1Updated?.statut, 'remplacee');

  // Les nouvelles tâches sont planifiées
  const nouvellesTaches = await listTachesByDate(db, uid, '2027-01-10');
  assert.equal(nouvellesTaches.length, 1);
  assert.equal(nouvellesTaches[0]?.titre, 'Tâche A bis');
  assert.equal(nouvellesTaches[0]?.id_tache_origine, t1.id_tache);

  // Un seul programme actif
  const actif = await getActiveProgramme(db, obj.id_objectif);
  assert.equal(actif?.id_programme, result.nouveauProgramme.id_programme);
});

test('updateTache modifie les champs et trace l\'historique', async () => {
  const db = makeDb();
  await initializeDatabase(db);

  const { utilisateur } = await ensureLocalUserAndPreferences(db);
  const uid = utilisateur.id_utilisateur;

  // Import inline pour éviter une dépendance circulaire dans le test
  const { updateTache, listHistoriqueTache } = await import('../tacheRepository.ts');

  const tache = await createTache(db, uid, {
    titre: 'Tâche initiale',
    date_prevue: '2027-02-01',
    priorite: 'basse',
  });

  const updated = await updateTache(db, uid, tache.id_tache, {
    titre: 'Tâche modifiée',
    date_prevue: '2027-02-10',
    priorite: 'haute',
    duree_estimee: 45,
  });

  assert.equal(updated.titre, 'Tâche modifiée');
  assert.equal(updated.date_prevue, '2027-02-10');
  assert.equal(updated.priorite, 'haute');
  assert.equal(updated.duree_estimee, 45);

  // L'historique doit contenir la création + la replanification
  const hist = await listHistoriqueTache(db, tache.id_tache);
  assert.ok(hist.some((h) => h.type_evenement === 'replanification'));
});
