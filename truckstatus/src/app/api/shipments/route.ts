import type { NextRequest } from "next/server";
import { parseBody, validationError, withErrors } from "@/lib/api/http";
import { createShipment, listShipments } from "@/lib/db/shipments";
import { listQuerySchema, newShipmentSchema } from "@/lib/validation";

// GET /api/shipments?q=&filter=Todos|Con alerta|En movimiento&status=abiertos|finalizados|todos
export const GET = withErrors(async (request: NextRequest) => {
  const { searchParams } = request.nextUrl;
  const query = listQuerySchema.safeParse({
    q: searchParams.get("q") ?? undefined,
    filter: searchParams.get("filter") ?? undefined,
    status: searchParams.get("status") ?? undefined,
  });
  if (!query.success) return validationError(query.error);

  return Response.json(await listShipments(query.data));
});

// POST /api/shipments
export const POST = withErrors(async (request: Request) => {
  const body = await parseBody(request, newShipmentSchema);
  if (!body.ok) return body.response;

  return Response.json(await createShipment(body.data), { status: 201 });
});
