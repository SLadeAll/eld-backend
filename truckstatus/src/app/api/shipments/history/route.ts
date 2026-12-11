import type { NextRequest } from "next/server";
import { validationError, withErrors } from "@/lib/api/http";
import { listHistory } from "@/lib/db/shipments";
import { historyQuerySchema } from "@/lib/validation";

// GET /api/shipments/history?from=YYYY-MM-DD&to=YYYY-MM-DD&q=&page=1&pageSize=10
export const GET = withErrors(async (request: NextRequest) => {
  const { searchParams } = request.nextUrl;
  const query = historyQuerySchema.safeParse({
    q: searchParams.get("q") ?? undefined,
    from: searchParams.get("from") ?? undefined,
    to: searchParams.get("to") ?? undefined,
    page: searchParams.get("page") ?? undefined,
    pageSize: searchParams.get("pageSize") ?? undefined,
  });
  if (!query.success) return validationError(query.error);

  return Response.json(await listHistory(query.data));
});
