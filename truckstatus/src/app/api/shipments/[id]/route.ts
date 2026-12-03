import { notFound, parseBody, withErrors } from "@/lib/api/http";
import { deleteShipment, getShipment, updateShipment } from "@/lib/db/shipments";
import { updateShipmentSchema } from "@/lib/validation";

type Context = RouteContext<"/api/shipments/[id]">;

// GET /api/shipments/:id
export const GET = withErrors(async (_request: Request, { params }: Context) => {
  const { id } = await params;
  const shipment = await getShipment(id);
  return shipment ? Response.json(shipment) : notFound(id);
});

// PATCH /api/shipments/:id — edita campos; la etapa sólo cambia vía /move.
export const PATCH = withErrors(async (request: Request, { params }: Context) => {
  const { id } = await params;
  const body = await parseBody(request, updateShipmentSchema);
  if (!body.ok) return body.response;

  return Response.json(await updateShipment(id, body.data));
});

// DELETE /api/shipments/:id
export const DELETE = withErrors(async (_request: Request, { params }: Context) => {
  const { id } = await params;
  return (await deleteShipment(id)) ? new Response(null, { status: 204 }) : notFound(id);
});
