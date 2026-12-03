import "./env.mts";
import { createDatabase } from "../src/lib/db";
import { runMigrations } from "../src/lib/db/migrate";

const database = createDatabase();
try {
  await runMigrations(database);
  console.log(`Migraciones aplicadas (${database.dialect}).`);
} finally {
  await database.close();
}
