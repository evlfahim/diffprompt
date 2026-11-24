declare module 'better-sqlite3' {
  interface Statement {
    run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint };
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
    raw(...params: unknown[]): unknown;
    transaction(): (...args: unknown[]) => unknown;
  }

  interface Database {
    prepare(sql: string): Statement;
    exec(sql: string): void;
    pragma(key: string): string | number | undefined;
    close(): void;
    transaction<T extends (...args: unknown[]) => unknown>(fn: T): T;
  }

  class DatabaseClass implements Database {
    constructor(path: string);
    prepare(sql: string): Statement;
    exec(sql: string): void;
    pragma(key: string): string | number | undefined;
    close(): void;
    transaction<T extends (...args: unknown[]) => unknown>(fn: T): T;
  }

  const Database: typeof DatabaseClass;
  export = Database;
}
