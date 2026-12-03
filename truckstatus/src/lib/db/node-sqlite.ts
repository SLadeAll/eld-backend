import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";

/**
 * Conecta Drizzle con el SQLite que trae Node (`node:sqlite`) mediante el driver
 * sqlite-proxy. Al ser un módulo nativo de Node no requiere paquetes externos ni
 * binarios, así que el build funciona en cualquier sistema de archivos.
 */
export function openSqlite(file: string) {
  const connection = new DatabaseSync(file);
  connection.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
  return connection;
}

export function drizzleSqlite<TSchema extends Record<string, unknown>>(connection: DatabaseSync, schema: TSchema) {
  return drizzle(
    async (query, params, method) => {
      const statement = connection.prepare(query);
      if (method === "run") {
        statement.run(...params);
        return { rows: [] };
      }
      // Drizzle espera filas como arreglos de valores en el orden de las columnas.
      // (Los tipos de node:sqlite no reflejan que setReturnArrays cambia la forma de la fila.)
      statement.setReturnArrays(true);
      if (method === "get") return { rows: statement.get(...params) as unknown as unknown[] };
      return { rows: statement.all(...params) as unknown as unknown[][] };
    },
    { schema },
  );
}
