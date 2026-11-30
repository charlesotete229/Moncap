export type SqlValue = string | number | null;

/**
 * Interface d'abstraction SQLite pour découpler les repositories du driver
 * (expo-sqlite sur mobile, node:sqlite dans les tests unitaires).
 */
export interface DbAdapter {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlValue[]): Promise<{ changes: number }>;
  getFirst<T>(sql: string, params?: SqlValue[]): Promise<T | null>;
  getAll<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  withTransaction<T>(fn: () => Promise<T>): Promise<T>;
}
