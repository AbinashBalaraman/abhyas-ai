/**
 * Minimal ambient typings for Node 22's built-in `node:sqlite` module.
 *
 * The project pins @types/node@20, which predates the built-in module, so we
 * declare just the surface we use. At runtime this is provided by Node itself
 * (no native npm install, no native build step).
 */
declare module 'node:sqlite' {
  export interface RunResult {
    changes: number;
    lastInsertRowid: number | bigint;
  }

  export interface StatementSync {
    run(...params: unknown[]): RunResult;
    get<T = Record<string, unknown>>(...params: unknown[]): T | undefined;
    all<T = Record<string, unknown>>(...params: unknown[]): T[];
  }

  export class DatabaseSync {
    constructor(path: string);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}
