import type { SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite';
import type { DbAdapter, SqlValue } from './adapter';

export function createExpoDbAdapter(db: SQLiteDatabase): DbAdapter {
  return {
    async exec(sql: string): Promise<void> {
      await db.execAsync(sql);
    },
    async run(sql: string, params: SqlValue[] = []): Promise<{ changes: number }> {
      const res = await db.runAsync(sql, params as SQLiteBindValue[]);
      return { changes: res.changes };
    },
    async getFirst<T>(sql: string, params: SqlValue[] = []): Promise<T | null> {
      return db.getFirstAsync<T>(sql, params as SQLiteBindValue[]);
    },
    async getAll<T>(sql: string, params: SqlValue[] = []): Promise<T[]> {
      return db.getAllAsync<T>(sql, params as SQLiteBindValue[]);
    },
    async withTransaction<T>(fn: () => Promise<T>): Promise<T> {
      let result!: T;
      await db.withTransactionAsync(async () => {
        result = await fn();
      });
      return result;
    },
  };
}
