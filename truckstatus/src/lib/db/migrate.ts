import path from "node:path";
import { sql } from "drizzle-orm";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import { migrate as migrateSqlite } from "drizzle-orm/sqlite-proxy/migrator";
import type { Database } from "./index";

/** Carpeta de migraciones generadas por drizzle-kit para cada dialecto. */
export function migrationsFolder(dialect: Database["dialect"]) {
  return path.join(process.cwd(), "drizzle", dialect);
}

export async function runMigrations(database: Database) {
  const config = { migrationsFolder: migrationsFolder(database.dialect) };

  if (database.dialect === "postgres") {
    // Mismo objeto en tiempo de ejecución; el tipo estático es el de SQLite (ver ./index.ts).
    await migratePostgres(database.db as unknown as Parameters<typeof migratePostgres>[0], config);
    return;
  }

  // Las migraciones pendientes se aplican todas o ninguna.
  await migrateSqlite(
    database.db,
    (queries) =>
      database.writeTransaction(async (tx) => {
        for (const query of queries) await tx.run(sql.raw(query));
      }),
    config,
  );
}
