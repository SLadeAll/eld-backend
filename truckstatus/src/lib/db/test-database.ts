import { randomUUID } from "node:crypto";
import { createDatabase, type Database } from "./index";
import { runMigrations } from "./migrate";

/** Carpeta de bases temporales; vitest.global-setup.ts la borra al terminar. */
export const TEST_DB_DIR = "./data/test";

/** Base SQLite temporal y migrada para pruebas. */
export async function createTestDatabase(): Promise<{ url: string; database: Database; cleanup: () => Promise<void> }> {
  const url = `file:${TEST_DB_DIR}/${randomUUID()}.db`;
  const database = createDatabase(url);
  await runMigrations(database);
  // Los archivos se borran en el teardown global (en Windows un archivo abierto
  // no se puede borrar y así no dependemos del orden de cierre).
  return { url, database, cleanup: () => database.close() };
}
