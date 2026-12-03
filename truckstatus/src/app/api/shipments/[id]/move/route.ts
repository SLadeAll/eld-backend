import { parseBody, withErrors } from "@/lib/api/http";
import { moveShipment } from "@/lib/db/shipments";
import { moveShipmentSchema } from "@/lib/validation";

// POST /api/shipments/:id/move  { stage, description?, correctedEta? }
export const POST = withErrors(async (request: Request, { params }: RouteContext<"/api/shipments/[id]/move">) => {
  const { id } = await params;
  const body = await parseBody(request, moveShipmentSchema);
  if (!body.ok) return body.response;

  const { shipment } = await moveShipment(id, body.data);
  return Response.json(shipment);
});
