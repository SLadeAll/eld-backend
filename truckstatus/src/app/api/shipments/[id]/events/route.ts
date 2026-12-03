import { notFound, withErrors } from "@/lib/api/http";
import { listShipmentEvents } from "@/lib/db/shipments";

// GET /api/shipments/:id/events — historial de cambios de etapa.
export const GET = withErrors(async (_request: Request, { params }: RouteContext<"/api/shipments/[id]/events">) => {
  const { id } = await params;
  const events = await listShipmentEvents(id);
  return events ? Response.json(events) : notFound(id);
});
