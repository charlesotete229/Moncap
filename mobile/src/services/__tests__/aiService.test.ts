import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import type { DbAdapter, SqlValue } from '../../db/adapter.ts';
import { initializeDatabase } from '../../db/schemaSql.ts';
import { createObjectif } from '../../repositories/objectifRepository.ts';
import {
  createProgramme,
  getActiveProgramme,
  getEtapesForProgramme,
} from '../../repositories/programmeRepository.ts';
import { ensureLocalUserAndPreferences } from '../../repositories/userRepository.ts';
import {
  generateAiProgrammeProposition,
  saveAiProgrammePropositionLocally,
  sendAiChatMessage,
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

test('AI service saves proposition locally without overriding active programme (RM-03, RM-04)', async () => {
  const db = createNodeSqliteAdapter();
  await initializeDatabase(db);

  const { utilisateur } = await ensureLocalUserAndPreferences(db);
  const obj = await createObjectif(db, utilisateur.id_utilisateur, {
    titre: 'Préparer une certification Cloud',
    type_periode: 'mensuel',
  });
  const activeProg = await createProgramme(db, utilisateur.id_utilisateur, {
    id_objectif: obj.id_objectif,
    activateImmediately: true,
  });

  const mockFetch: FetchLike = async (url) => {
    if (url.endsWith('/api/v1/ai/programmes/generate')) {
      return new Response(
        JSON.stringify({
          needs_clarification: false,
          questions: [],
          id_programme: 'server-prop-1',
          numero_version: 2,
          statut: 'proposition',
          origine: 'generation_ia',
          resume: 'Plan de révision en 2 étapes',
          etapes: [
            { ordre: 1, titre: 'Fondamentaux', description: 'Lire le syllabus', taches: [] },
            { ordre: 2, titre: 'Examens blancs', description: 'Pratiquer 3 QCM', taches: [] },
          ],
        }),
        { status: 200 }
      );
    }
    if (url.endsWith('/api/v1/ai/chat')) {
      return new Response(
        JSON.stringify({
          id_conversation: 'conv-1',
          id_message: 'msg-1',
          reponse: 'Priorisez la session de révision du jour.',
          donnees_utilisees: ['1 objectif(s) actif(s)'],
          mode_moteur: 'assistant_structure',
        }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 404 });
  };

  const prop = await generateAiProgrammeProposition({
    apiBaseUrl: 'http://localhost:8000',
    token: 'jwt-123',
    idObjectif: obj.id_objectif,
    descriptionObjectif: 'Obtenir la certification Cloud en 4 semaines',
    niveau: 'intermédiaire',
    disponibiliteHebdoHeures: 5,
    fetchFn: mockFetch,
  });
  assert.equal(prop.needs_clarification, false);
  assert.equal(prop.etapes.length, 2);

  const saved = await saveAiProgrammePropositionLocally(
    db,
    utilisateur.id_utilisateur,
    obj.id_objectif,
    prop
  );
  assert.equal(saved.programme.statut, 'proposition');
  assert.equal(saved.programme.origine, 'generation_ia');
  assert.equal(saved.programme.valide_par_utilisateur, 0);

  // Le programme actif existant n'est pas remplacé sans validation utilisateur (RM-03 / RM-04)
  const stillActive = await getActiveProgramme(db, obj.id_objectif);
  assert.equal(stillActive?.id_programme, activeProg.id_programme);

  const savedSteps = await getEtapesForProgramme(db, saved.programme.id_programme);
  assert.equal(savedSteps.length, 2);

  const chat = await sendAiChatMessage({
    apiBaseUrl: 'http://localhost:8000',
    token: 'jwt-123',
    message: 'Que dois-je faire en priorité ?',
    fetchFn: mockFetch,
  });
  assert.equal(chat.id_conversation, 'conv-1');
  assert.match(chat.reponse, /Priorisez/);
});
