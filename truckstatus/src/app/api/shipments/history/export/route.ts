import type { NextRequest } from "next/server";
import { validationError, withErrors } from "@/lib/api/http";
import { listHistoryForExport } from "@/lib/db/shipments";
import { historyCsv } from "@/lib/history-csv";
import { historyExportQuerySchema } from "@/lib/validation";

// GET /api/shipments/history/export?from=YYYY-MM-DD&to=YYYY-MM-DD&q= → CSV de todos los finalizados del rango.
export const GET = withErrors(async (request: NextRequest) => {
  const { searchParams } = request.nextUrl;
  const query = historyExportQuerySchema.safeParse({
    q: searchParams.get("q") ?? undefined,
    from: searchParams.get("from") ?? undefined,
    to: searchParams.get("to") ?? undefined,
  });
  if (!query.success) return validationError(query.error);

  const { from, to } = query.data;
  const filename = from === to ? `viajes_${from}.csv` : `viajes_${from}_a_${to}.csv`;
  return new Response(historyCsv(await listHistoryForExport(query.data)), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
});
