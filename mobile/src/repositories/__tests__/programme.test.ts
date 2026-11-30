import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import type { DbAdapter, SqlValue } from '../../db/adapter.ts';
import { initializeDatabase } from '../../db/schemaSql.ts';
import {
  activateProgramme,
  createEtape,
  createProgramme,
  getActiveProgramme,
  getEtapesForProgramme,
  listProgrammesForObjectif,
  refuseProgramme,
  softDeleteEtape,
  updateEtapeStatut,
} from '../programmeRepository.ts';
import { createObjectif } from '../objectifRepository.ts';
import { ensureLocalUserAndPreferences } from '../userRepository.ts';

function createNodeSqliteAdapter(): DbAdapter {
  const db = new DatabaseSync(':memory:');
  return {
    async exec(sql: string) { db.exec(sql); },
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

test('RM-02/RM-03 : un seul programme actif par objectif, archivage automatique', async () => {
  const db = createNodeSqliteAdapter();
  await initializeDatabase(db);

  const { utilisateur } = await ensureLocalUserAndPreferences(db);
  const userId = utilisateur.id_utilisateur;

  const obj = await createObjectif(db, userId, {
    titre: 'Maîtriser TypeScript',
    type_periode: 'mensuel',
  });

  // Création directement active
  const p1 = await createProgramme(db, userId, {
    id_objectif: obj.id_objectif,
    activateImmediately: true,
  });
  assert.equal(p1.statut, 'actif');
  assert.equal(p1.numero_version, 1);

  // Création d'une proposition
  const p2 = await createProgramme(db, userId, {
    id_objectif: obj.id_objectif,
    activateImmediately: false,
  });
  assert.equal(p2.statut, 'proposition');
  assert.equal(p2.numero_version, 2);

  // Activation de la proposition → p1 doit être archivé
  const p2Actif = await activateProgramme(db, userId, p2.id_programme);
  assert.equal(p2Actif.statut, 'actif');

  const actif = await getActiveProgramme(db, obj.id_objectif);
  assert.equal(actif?.id_programme, p2.id_programme);

  const tous = await listProgrammesForObjectif(db, obj.id_objectif);
  const statuts = tous.map((p) => p.statut);
  assert.ok(statuts.includes('archive'), 'p1 doit être archivé');
  assert.equal(statuts.filter((s) => s === 'actif').length, 1, 'Un seul actif');
});

test("RM-04 : refus d'une proposition", async () => {
  const db = createNodeSqliteAdapter();
  await initializeDatabase(db);

  const { utilisateur } = await ensureLocalUserAndPreferences(db);
  const obj = await createObjectif(db, utilisateur.id_utilisateur, {
    titre: 'Courir 10 km',
    type_periode: 'hebdomadaire',
  });

  const prop = await createProgramme(db, utilisateur.id_utilisateur, {
    id_objectif: obj.id_objectif,
    activateImmediately: false,
  });
  const refused = await refuseProgramme(db, utilisateur.id_utilisateur, prop.id_programme);
  assert.equal(refused.statut, 'refuse');

  // Tenter de refuser une seconde fois → erreur
  await assert.rejects(
    () => refuseProgramme(db, utilisateur.id_utilisateur, prop.id_programme),
    /introuvable|déjà traité/i
  );
});

test('Étapes : CRUD complet sur un programme actif', async () => {
  const db = createNodeSqliteAdapter();
  await initializeDatabase(db);

  const { utilisateur } = await ensureLocalUserAndPreferences(db);
  const obj = await createObjectif(db, utilisateur.id_utilisateur, {
    titre: 'Lire 12 livres',
    type_periode: 'annuel',
  });

  const prog = await createProgramme(db, utilisateur.id_utilisateur, {
    id_objectif: obj.id_objectif,
    activateImmediately: true,
  });

  const e1 = await createEtape(db, utilisateur.id_utilisateur, {
    id_programme: prog.id_programme,
    titre: 'Janvier – Mars',
    ordre: 1,
    date_debut_prevue: '2026-01-01',
    date_fin_prevue: '2026-03-31',
  });
  assert.equal(e1.statut, 'a_faire');

  const e1Updated = await updateEtapeStatut(db, utilisateur.id_utilisateur, e1.id_etape, 'en_cours');
  assert.equal(e1Updated.statut, 'en_cours');

  const e2 = await createEtape(db, utilisateur.id_utilisateur, {
    id_programme: prog.id_programme,
    titre: 'Avril – Juin',
    ordre: 2,
  });

  const etapes = await getEtapesForProgramme(db, prog.id_programme);
  assert.equal(etapes.length, 2);
  assert.equal(etapes[0]?.ordre, 1);

  await softDeleteEtape(db, utilisateur.id_utilisateur, e2.id_etape);
  const apresSuppr = await getEtapesForProgramme(db, prog.id_programme);
  assert.equal(apresSuppr.length, 1);
});
