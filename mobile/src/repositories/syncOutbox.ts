import type { DbAdapter } from '../db/adapter.ts';
import type { UUID } from '../domain/types.ts';
import { generateId, nowIso } from '../utils/id.ts';

export type SyncAction = 'creation' | 'modification' | 'suppression';

export async function enqueueSyncOperation(
  db: DbAdapter,
  params: {
    id_utilisateur: UUID;
    type_entite: string;
    id_entite: UUID;
    type_action: SyncAction;
    payload?: Record<string, unknown>;
    date_operation?: string;
  }
): Promise<void> {
  const idOp = generateId();
  const dateOp = params.date_operation ?? nowIso();
  const payloadJson = JSON.stringify(params.payload ?? {});

  await db.run(
    `INSERT INTO synchronisation (
      id_operation, id_utilisateur, type_entite, id_entite, type_action, payload_json, date_operation, statut, details_erreur
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'en_attente', '')`,
    [idOp, params.id_utilisateur, params.type_entite, params.id_entite, params.type_action, payloadJson, dateOp]
  );
}

export async function countPendingSyncOperations(
  db: DbAdapter,
  userId: UUID
): Promise<number> {
  const row = await db.getFirst<{ total: number }>(
    `SELECT COUNT(*) AS total
     FROM synchronisation
     WHERE id_utilisateur = ? AND statut IN ('en_attente', 'erreur', 'conflit')`,
    [userId]
  );
  return row?.total ?? 0;
}
