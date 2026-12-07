import { z } from "zod";
import {
  cargoTypes,
  DATE_PATTERN,
  ETA_PATTERN,
  filters,
  listStatuses,
  isIncidentStage,
  stages,
  type MoveShipmentInput,
  type NewShipmentInput,
  type ShipmentUpdateInput,
} from "./shipments";

const requiredText = (label: string) =>
  z.string(`${label} debe ser texto`).trim().min(1, `${label} es obligatorio`).max(120, `${label} admite máximo 120 caracteres`);

/** Texto opcional: "" o null se guardan como null. */
const optionalText = (label: string, max: number) =>
  z
    .string(`${label} debe ser texto`)
    .trim()
    .max(max, `${label} admite máximo ${max} caracteres`)
    .nullable()
    .transform((value) => value || null);

/** Fecha de calendario real (rechaza 2026-02-30). */
const arrivalDate = z
  .string("La fecha de llegada debe ser texto")
  .trim()
  .regex(DATE_PATTERN, "La fecha de llegada debe tener formato YYYY-MM-DD")
  .refine(isCalendarDate, "La fecha de llegada no existe");

/** "2026-02-30" tiene el formato correcto pero no existe en el calendario. */
function isCalendarDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const eta = z.string("La ETA debe ser texto").trim().regex(ETA_PATTERN, "La ETA debe tener formato HH:MM (24 h)");

const stage = z.enum(stages, `La etapa debe ser una de: ${stages.join(", ")}`);

const editableFields = {
  reference: requiredText("La referencia"),
  origin: requiredText("El origen"),
  destination: requiredText("El destino"),
  driver: requiredText("El conductor"),
  vehicle: requiredText("La unidad"),
  client: requiredText("El cliente"),
  eta,
  arrivalDate,
  alert: z.boolean("alert debe ser booleano"),
  cargoType: z.enum(cargoTypes, `El tipo de carga debe ser uno de: ${cargoTypes.join(", ")}`),
  containers: optionalText("Los contenedores", 300),
  lastLocation: optionalText("La última ubicación", 200),
};

export const newShipmentSchema = z.strictObject({
  ...editableFields,
  alert: editableFields.alert.default(false),
  cargoType: editableFields.cargoType.default("Carga suelta"),
  containers: editableFields.containers.optional(),
  lastLocation: editableFields.lastLocation.optional(),
  // Un viaje nuevo no puede nacer en incidencia: no tendría descripción ni ETA previa.
  stage: stage.refine((value) => !isIncidentStage(value), {
    message: "Un viaje nuevo no puede crearse en una etapa de incidencia; muévelo después de crearlo",
  }),
}) satisfies z.ZodType<NewShipmentInput, unknown>;

export const updateShipmentSchema = z
  .strictObject(editableFields, {
    error: (issue) =>
      issue.code === "unrecognized_keys" && issue.keys.includes("stage")
        ? "La etapa no se edita aquí; usa POST /api/shipments/:id/move"
        : undefined,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: "Envía al menos un campo para actualizar" }) satisfies z.ZodType<
  ShipmentUpdateInput,
  unknown
>;

export const moveShipmentSchema = z.strictObject({
  stage,
  description: z.string("La descripción debe ser texto").trim().max(1000, "La descripción admite máximo 1000 caracteres").optional(),
  correctedEta: eta.optional(),
}) satisfies z.ZodType<MoveShipmentInput, unknown>;

export const listQuerySchema = z.object({
  q: z.string().trim().max(100, "La búsqueda admite máximo 100 caracteres").default(""),
  filter: z.enum(filters, `El filtro debe ser uno de: ${filters.join(", ")}`).default("Todos"),
  status: z.enum(listStatuses, `El estado debe ser uno de: ${listStatuses.join(", ")}`).default("abiertos"),
});
