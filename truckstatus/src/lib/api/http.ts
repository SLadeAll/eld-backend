import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";
import { ConflictError, NotFoundError } from "../db/shipments";
import { RuleViolation } from "../shipment-rules";

/** Forma de todos los errores de la API. */
export type ApiErrorBody = { error: string; details?: z.core.$ZodIssue[] };

export function errorResponse(status: number, error: string, details?: z.core.$ZodIssue[]) {
  const body: ApiErrorBody = details ? { error, details } : { error };
  return Response.json(body, { status });
}

export function validationError(error: z.ZodError) {
  return errorResponse(400, error.issues[0]?.message ?? "Solicitud inválida", error.issues);
}

type Parsed<T> = { ok: true; data: T } | { ok: false; response: Response };

export async function parseBody<T>(request: Request, schema: z.ZodType<T>): Promise<Parsed<T>> {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return { ok: false, response: errorResponse(400, "El cuerpo de la solicitud debe ser JSON válido") };
  }
  const result = schema.safeParse(json);
  return result.success ? { ok: true, data: result.data } : { ok: false, response: validationError(result.error) };
}

/** Traduce errores de dominio a respuestas HTTP; cualquier otro es un 500. */
export function handleError(error: unknown) {
  // Señales internas de Next.js (prerender, redirect, notFound) deben propagarse.
  unstable_rethrow(error);

  if (error instanceof RuleViolation) return errorResponse(400, error.message);
  if (error instanceof NotFoundError) return errorResponse(404, error.message);
  if (error instanceof ConflictError) return errorResponse(409, error.message);

  console.error("[api] Error inesperado", error);
  return errorResponse(500, "Error interno del servidor");
}

/** Envuelve un handler para que cualquier excepción salga como { error }. */
export function withErrors<Args extends unknown[]>(handler: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      return handleError(error);
    }
  };
}

export const notFound = (id: string) => errorResponse(404, `No existe el viaje ${id}`);
