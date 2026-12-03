import { sql } from "drizzle-orm";

/**
 * Lista SQL de literales para restricciones CHECK. Los CHECK se emiten como DDL
 * en las migraciones, así que no admiten parámetros: los valores provienen de
 * constantes del código, nunca de la entrada del usuario.
 */
export function literalList(values: readonly string[]) {
  return sql.raw(values.map((value) => `'${value.replaceAll("'", "''")}'`).join(", "));
}
