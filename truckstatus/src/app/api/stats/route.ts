import { connection } from "next/server";
import { withErrors } from "@/lib/api/http";
import { getStats } from "@/lib/db/shipments";

// GET /api/stats
export const GET = withErrors(async () => {
  // Sin esto, Cache Components intentaría prerenderizar la respuesta en el build.
  await connection();
  return Response.json(await getStats());
});
