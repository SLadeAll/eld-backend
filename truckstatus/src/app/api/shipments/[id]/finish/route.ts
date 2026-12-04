import { withErrors } from "@/lib/api/http";
import { finishShipment } from "@/lib/db/shipments";

// POST /api/shipments/:id/finish: saca el viaje del tablero y lo pasa al historial.
export const POST = withErrors(async (_request: Request, { params }: RouteContext<"/api/shipments/[id]/finish">) => {
  const { id } = await params;
  return Response.json(await finishShipment(id));
});
