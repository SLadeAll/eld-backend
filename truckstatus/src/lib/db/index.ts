import { mkdirSync } from "node:fs";
import path from "node:path";
import type { SqliteRemoteDatabase } from "drizzle-orm/sqlite-proxy";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { drizzleSqlite, openSqlite } from "./node-sqlite";
import * as pgSchema from "./schema.pg";
import * as sqliteSchema from "./schema.sqlite";

export type Dialect = "sqlite" | "postgres";

/**
 * Las consultas se escriben una sola vez, con la API común de Drizzle
 * (select / insert / update / delete / returning / transaction) y SQL portable.
 * En tiempo de ejecución, `db` y `schema` son siempre del mismo dialecto; el tipo
 * estático es el de SQLite porque TypeScript no puede unir ambos constructores
 * de consultas. No uses APIs exclusivas de un dialecto (`.get()`, `.for()`, …).
 */
export type Schema = typeof sqliteSchema;
export type Db = SqliteRemoteDatabase<Schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type Database = {
  dialect: Dialect;
  /** Para lecturas. Toda escritura va por `writeTransaction`. */
  db: Db;
  schema: Schema;
  /**
   * Transacción de escritura. En SQLite usa una conexión dedicada y las
   * escrituras se serializan dentro del proceso (SQLite admite un solo escritor);
   * las lecturas no ven cambios sin confirmar. En Postgres es una transacción normal.
   */
  writeTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
};

export const DEFAULT_SQLITE_URL = "file:./data/truckstatus.db";

export function resolveDialect(url: string | undefined): Dialect {
  if (!url || url.startsWith("file:")) return "sqlite";
  if (url.startsWith("postgres://") || url.startsWith("postgresql://")) return "postgres";
  throw new Error("DATABASE_URL debe empezar con postgres://, postgresql:// o file:");
}

export function createDatabase(url: string | undefined = process.env.DATABASE_URL || undefined): Database {
  // En Vercel el sistema de archivos es de sólo lectura y no se comparte: SQLite no sirve.
  if (!url && process.env.VERCEL) {
    throw new Error("DATABASE_URL no está configurada: en Vercel se requiere una base PostgreSQL (postgres://...)");
  }
  const dialect = resolveDialect(url);

  if (dialect === "postgres") {
    // La base se comparte con el backend Django: en Vercel cada instancia abre pocas
    // conexiones, y sin prepared statements funciona detrás de poolers (Neon, Supabase).
    const client = postgres(url!, { max: process.env.VERCEL ? 3 : 10, prepare: false, onnotice: () => {} });
    const db = drizzlePostgres(client, { schema: pgSchema }) as unknown as Db;
    return {
      dialect,
      db,
      schema: pgSchema as unknown as Schema,
      writeTransaction: (fn) => db.transaction(fn),
      close: () => client.end(),
    };
  }

  const file = sqliteFile(url ?? DEFAULT_SQLITE_URL);
  const writerConnection = openSqlite(file);
  // WAL permite leer desde otra conexión mientras se escribe; es persistente en el archivo.
  if (file !== ":memory:") writerConnection.exec("PRAGMA journal_mode = WAL;");
  const readerConnection = file === ":memory:" ? writerConnection : openSqlite(file);

  const writer = drizzleSqlite(writerConnection, sqliteSchema);
  const serialize = createMutex();
  return {
    dialect,
    db: drizzleSqlite(readerConnection, sqliteSchema),
    schema: sqliteSchema,
    writeTransaction: (fn) => serialize(() => writer.transaction(fn, { behavior: "immediate" })),
    close: async () => {
      if (readerConnection !== writerConnection) readerConnection.close();
      writerConnection.close();
    },
  };
}

const globalForDb = globalThis as typeof globalThis & { __truckstatusDb?: Database };

/** Conexión compartida del proceso (sobrevive al HMR en desarrollo). */
export function getDatabase(): Database {
  globalForDb.__truckstatusDb ??= createDatabase();
  return globalForDb.__truckstatusDb;
}

/** "file:./data/x.db" → "./data/x.db"; crea la carpeta si hace falta. */
function sqliteFile(url: string) {
  const file = url.slice("file:".length);
  if (!file) throw new Error("DATABASE_URL=file: necesita una ruta, p. ej. file:./data/truckstatus.db");
  if (file !== ":memory:") mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  return file;
}

function createMutex() {
  let tail: Promise<unknown> = Promise.resolve();
  return function serialize<T>(task: () => Promise<T>): Promise<T> {
    const run = tail.then(task, task);
    tail = run.catch(() => undefined);
    return run;
  };
}
