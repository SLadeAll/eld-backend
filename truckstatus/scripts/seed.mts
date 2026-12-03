import "./env.mts";
import { createDatabase } from "../src/lib/db";
import { seedShipments } from "../src/lib/db/shipments";
import { initialShipments } from "../src/lib/shipments";

const database = createDatabase();
try {
  const inserted = await seedShipments(initialShipments, database);
  const skipped = initialShipments.length - inserted;
  console.log(`Seed (${database.dialect}): ${inserted} viajes insertados${skipped ? `, ${skipped} ya existían` : ""}.`);
} finally {
  await database.close();
}
