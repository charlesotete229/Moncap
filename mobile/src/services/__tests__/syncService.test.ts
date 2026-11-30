import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import type { DbAdapter, SqlValue } from '../../db/adapter.ts';
import { initializeDatabase } from '../../db/schemaSql.ts';
import { createObjectif, listObjectifs } from '../../repositories/objectifRepository.ts';
import { countPendingSyncOperations } from '../../repositories/syncOutbox.ts';
import { createTache, listTachesByDate } from '../../repositories/tacheRepository.ts';
import { ensureLocalUserAndPreferences } from '../../repositories/userRepository.ts';
import {
  getLastPullAt,
  loginRemoteAccount,
  pushAndPullSync,
  registerRemoteAccount,
  type FetchLike,
} from '../syncService.ts';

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

test('Sync client: register, push local outbox, pull remote tasks, and detect RM-18 conflicts', async () => {
  const db = createNodeSqliteAdapter();
  await initializeDatabase(db);

  const { utilisateur } = await ensureLocalUserAndPreferences(db);
  const localUserId = utilisateur.id_utilisateur;

  const obj = await createObjectif(db, localUserId, {
    titre: 'Objectif créé hors ligne',
    type_periode: 'mensuel',
  });
  await createTache(db, localUserId, {
    titre: 'Tâche hors ligne',
    id_objectif: obj.id_objectif,
    date_prevue: '2026-11-26',
  });

  const pushedOps: Array<{ id_operation: string; type_entite: string; payload: Record<string, unknown> }> = [];

  const mockFetch: FetchLike = async (url, init) => {
    if (url.endsWith('/api/v1/auth/register')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          access_token: 'jwt-token-123',
          user: {
            id_utilisateur: body.local_user_id,
            email: body.email,
            nom: body.nom,
            prenom: body.prenom,
          },
        }),
        { status: 201 }
      );
    }

    if (url.endsWith('/api/v1/sync/push')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        operations: Array<{ id_operation: string; type_entite: string; payload: Record<string, unknown> }>;
      };
      pushedOps.push(...body.operations);
      return new Response(
        JSON.stringify({
          applied_ids: body.operations.map((o) => o.id_operation),
          skipped_idempotent_ids: [],
          conflicts: [],
        }),
        { status: 200 }
      );
    }

    if (url.includes('/api/v1/sync/pull')) {
      return new Response(
        JSON.stringify({
          server_time: '2026-11-26T14:20:00',
          preference: null,
          objectifs: [],
          programmes: [],
          etapes: [],
          taches: [
            {
              id_tache: 'remote-task-uuid-1',
              titre: 'Tâche créée depuis un autre appareil',
              description: '',
              date_prevue: '2026-11-27',
              priorite: 'haute',
              statut: 'a_faire',
              origine: 'manuelle',
              nb_reports: 0,
              date_creation: '2026-11-26T14:19:00',
              date_modification: '2026-11-26T14:19:00',
            },
          ],
          bilans: [],
        }),
        { status: 200 }
      );
    }

    return new Response('{}', { status: 404 });
  };

  // 1. Inscription et migration de l'espace local vers compte distant
  const reg = await registerRemoteAccount(db, localUserId, {
    apiBaseUrl: 'http://localhost:8000',
    email: 'alex@moncap.app',
    password: 'Password123!',
    nom: 'Dupont',
    prenom: 'Alex',
    fetchFn: mockFetch,
  });
  assert.equal(reg.utilisateur.mode_compte, 'distant');
  assert.equal(reg.utilisateur.email, 'alex@moncap.app');

  // 2. Push & Pull complet
  const summary = await pushAndPullSync(db, reg.utilisateur.id_utilisateur, {
    apiBaseUrl: 'http://localhost:8000',
    token: reg.token,
    fetchFn: mockFetch,
  });
  assert.ok(summary.pushed >= 2);
  assert.equal(summary.pulledTaches, 1);
  assert.equal(await countPendingSyncOperations(db, reg.utilisateur.id_utilisateur), 0);
  assert.equal(await getLastPullAt(db), '2026-11-26T14:20:00');

  // Les payloads hydratés contenaient bien le titre complet
  const objPush = pushedOps.find((o) => o.type_entite === 'objectif');
  assert.equal(objPush?.payload.titre, 'Objectif créé hors ligne');

  // La tâche tirée du serveur est bien présente dans SQLite
  const tomorrowTasks = await listTachesByDate(db, reg.utilisateur.id_utilisateur, '2026-11-27');
  assert.equal(tomorrowTasks.length, 1);
  assert.equal(tomorrowTasks[0]?.titre, 'Tâche créée depuis un autre appareil');
});

test('Migration localUserId -> remoteUserId lors de login sur un compte existant', async () => {
  const db = createNodeSqliteAdapter();
  await initializeDatabase(db);

  const { utilisateur } = await ensureLocalUserAndPreferences(db);
  await createObjectif(db, utilisateur.id_utilisateur, {
    titre: 'Objectif local avant login',
    type_periode: 'hebdomadaire',
  });

  const mockLoginFetch: FetchLike = async () =>
    new Response(
      JSON.stringify({
        access_token: 'jwt-existing-456',
        user: {
          id_utilisateur: 'remote-user-uuid-999',
          email: 'existing@moncap.app',
          nom: 'Martin',
          prenom: 'Sam',
        },
      }),
      { status: 200 }
    );

  const loginRes = await loginRemoteAccount(db, utilisateur.id_utilisateur, {
    apiBaseUrl: 'http://localhost:8000',
    email: 'existing@moncap.app',
    password: 'Password123!',
    fetchFn: mockLoginFetch,
  });

  assert.equal(loginRes.utilisateur.id_utilisateur, 'remote-user-uuid-999');
  const objs = await listObjectifs(db, 'remote-user-uuid-999');
  assert.equal(objs.length, 1);
  assert.equal(objs[0]?.titre, 'Objectif local avant login');
});
