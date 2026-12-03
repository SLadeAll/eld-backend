import { defineConfig } from "drizzle-kit";

// Genera migraciones PostgreSQL. Ver también drizzle.config.sqlite.ts.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/schema.pg.ts",
  out: "./drizzle/postgres",
});
