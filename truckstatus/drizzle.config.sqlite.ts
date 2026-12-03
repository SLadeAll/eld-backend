import { defineConfig } from "drizzle-kit";

// Genera migraciones SQLite (uso local). Ver también drizzle.config.pg.ts.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/lib/db/schema.sqlite.ts",
  out: "./drizzle/sqlite",
});
