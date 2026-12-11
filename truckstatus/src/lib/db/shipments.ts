import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, like, lt, or, sql, type SQL } from "drizzle-orm";
import { planMove, resolveCargo } from "../shipment-rules";
import {
  addDaysToKey,
  HISTORY_PAGE_SIZE,
  type HistoryPage,
  inactiveStage,
  movingStages,
  nextShipmentId,
  SHIPMENT_ID_PATTERN,
  type Filter,
  type ListStatus,
  type MoveShipmentInput,
  type NewShipmentInput,
  type SeedShipment,
  type Shipment,
  type ShipmentEvent,
  type ShipmentStats,
  type ShipmentUpdateInput,
  startOfOperationDay,
  todayInOperation,
} from "../shipments";
import { getDatabase, type Database, type Schema } from "./index";

type ShipmentRow = Schema["shipments"]["$inferSelect"];
type EventRow = Schema["shipmentEvents"]["$inferSelect"];

export class NotFoundError extends Error {
  constructor(id: string) {
    super(`No existe el viaje ${id}`);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

/** El viaje ya está finalizado: es de sólo lectura (409). */
export class FinishedError extends ConflictError {
  constructor(id: string) {
    super(`El viaje ${id} ya está finalizado; no se puede modificar`);
    this.name = "FinishedError";
  }
}

export function toShipment(row: ShipmentRow): Shipment {
  return {
    id: row.id,
    reference: row.reference,
    origin: row.origin,
    destination: row.destination,
    driver: row.driver,
    vehicle: row.vehicle,
    client: row.client,
    eta: row.eta,
    arrivalDate: row.arrivalDate,
    stage: row.stage,
    alert: row.alert,
    incident: row.incidentStage
      ? { stage: row.incidentStage, description: row.incidentDescription ?? "", previousEta: row.incidentPreviousEta ?? "" }
      : null,
    cargoType: row.cargoType,
    containers: row.containers,
    lastLocation: row.lastLocation,
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toEvent(row: EventRow): ShipmentEvent {
  return {
    id: row.id,
    shipmentId: row.shipmentId,
    fromStage: row.fromStage,
    toStage: row.toStage,
    description: row.description,
    previousEta: row.previousEta,
    newEta: row.newEta,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Los ids siempre tienen la forma TR-####; cualquier otra cosa no existe. */
function isShipmentId(id: string) {
  return SHIPMENT_ID_PATTERN.test(id);
}

/** Escapa %, _ y \ para usar el texto del usuario dentro de LIKE. */
function likePattern(query: string) {
  return `%${query.toLowerCase().replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/** Búsqueda de texto en id, referencia, origen, destino, conductor y cliente. */
function searchCondition(s: Schema["shipments"], q: string) {
  const pattern = likePattern(q);
  const searchable = [s.id, s.reference, s.origin, s.destination, s.driver, s.client];
  return or(...searchable.map((column) => sql`lower(${column}) like ${pattern} escape '\\'`))!;
}

export type ListOptions = { q?: string; filter?: Filter; status?: ListStatus };

export async function listShipments({ q = "", filter = "Todos", status = "abiertos" }: ListOptions = {}, database: Database = getDatabase()) {
  const { db, schema } = database;
  const s = schema.shipments;
  const conditions: SQL[] = [];
  if (status === "abiertos") conditions.push(isNull(s.finishedAt));
  if (status === "finalizados") conditions.push(isNotNull(s.finishedAt));

  if (q) conditions.push(searchCondition(s, q));
  if (filter === "Con alerta") conditions.push(eq(s.alert, true));
  if (filter === "En movimiento") conditions.push(inArray(s.stage, [...movingStages]));

  const rows = await db
    .select()
    .from(s)
    .where(conditions.length ? and(...conditions) : undefined)
    // El historial va del último finalizado al primero; el tablero, del más nuevo al más viejo.
    .orderBy(...(status === "finalizados" ? [desc(s.finishedAt)] : []), desc(s.createdAt), desc(s.id));
  return rows.map(toShipment);
}

export type HistoryOptions = {
  /** Días "YYYY-MM-DD" (incluidos) de la fecha de finalización, en la zona de operación. */
  from: string;
  to: string;
  q?: string;
  page?: number;
  pageSize?: number;
};

function historyCondition(s: Schema["shipments"], { from, to, q }: Pick<HistoryOptions, "from" | "to" | "q">) {
  const conditions: SQL[] = [
    isNotNull(s.finishedAt),
    gte(s.finishedAt, startOfOperationDay(from)),
    lt(s.finishedAt, startOfOperationDay(addDaysToKey(to, 1))),
  ];
  if (q) conditions.push(searchCondition(s, q));
  return and(...conditions);
}

/** Máximo de viajes en una exportación (un mes de operación cabe de sobra). */
export const HISTORY_EXPORT_LIMIT = 5000;

/** Todos los viajes finalizados del rango, para exportar; del primero finalizado al último. */
export async function listHistoryForExport(
  { from, to, q = "" }: Pick<HistoryOptions, "from" | "to" | "q">,
  database: Database = getDatabase(),
) {
  const { db, schema } = database;
  const s = schema.shipments;
  const rows = await db
    .select()
    .from(s)
    .where(historyCondition(s, { from, to, q }))
    .orderBy(asc(s.finishedAt), asc(s.id))
    .limit(HISTORY_EXPORT_LIMIT);
  return rows.map(toShipment);
}

/**
 * Viajes finalizados entre `from` y `to`, del último finalizado al primero, por páginas.
 * Sólo lee la página pedida y un conteo, nunca el historial completo.
 */
export async function listHistory(
  { from, to, q = "", page = 1, pageSize = HISTORY_PAGE_SIZE }: HistoryOptions,
  database: Database = getDatabase(),
): Promise<HistoryPage> {
  const { db, schema } = database;
  const s = schema.shipments;
  const where = historyCondition(s, { from, to, q });

  const [[{ total }], rows] = await Promise.all([
    db.select({ total: count() }).from(s).where(where),
    db
      .select()
      .from(s)
      .where(where)
      .orderBy(desc(s.finishedAt), desc(s.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
  ]);
  const totalCount = Number(total);
  return { items: rows.map(toShipment), total: totalCount, page, pageSize, totalPages: Math.ceil(totalCount / pageSize) };
}

export async function getShipment(id: string, database: Database = getDatabase()) {
  if (!isShipmentId(id)) return null;
  const { db, schema } = database;
  const [row] = await db.select().from(schema.shipments).where(eq(schema.shipments.id, id)).limit(1);
  return row ? toShipment(row) : null;
}

const MAX_ID_ATTEMPTS = 5;

/**
 * Crea un viaje con id = número más alto + 1. Si otra inserción concurrente gana
 * el mismo id (Postgres con varias instancias), la clave primaria rechaza la
 * segunda y se reintenta con el siguiente número.
 */
export async function createShipment(input: NewShipmentInput, database: Database = getDatabase()) {
  const { schema } = database;
  const s = schema.shipments;
  const cargo = resolveCargo(input.cargoType ?? "Carga suelta", input.containers); // RuleViolation → 400

  for (let attempt = 1; ; attempt++) {
    try {
      return await database.writeTransaction(async (tx) => {
        const [{ highest }] = await tx
          .select({ highest: sql<number | null>`max(cast(substr(${s.id}, 4) as integer))` })
          .from(s)
          .where(like(s.id, "TR-%"));

        const now = new Date();
        const [row] = await tx
          .insert(s)
          .values({
            id: nextShipmentId(highest === null ? null : Number(highest)),
            reference: input.reference,
            origin: input.origin,
            destination: input.destination,
            driver: input.driver,
            vehicle: input.vehicle,
            client: input.client,
            eta: input.eta,
            arrivalDate: input.arrivalDate,
            stage: input.stage,
            alert: input.alert ?? false,
            ...cargo,
            lastLocation: input.lastLocation?.trim() || null,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        return toShipment(row);
      });
    } catch (error) {
      if (attempt < MAX_ID_ATTEMPTS && isUniqueViolation(error)) continue;
      throw error;
    }
  }
}

export async function updateShipment(id: string, patch: ShipmentUpdateInput, database: Database = getDatabase()) {
  if (!isShipmentId(id)) throw new NotFoundError(id);
  const { schema } = database;
  const s = schema.shipments;
  return database.writeTransaction(async (tx) => {
    const [current] = await tx
      .select({ cargoType: s.cargoType, containers: s.containers, finishedAt: s.finishedAt })
      .from(s)
      .where(eq(s.id, id))
      .limit(1);
    if (!current) throw new NotFoundError(id);
    if (current.finishedAt) throw new FinishedError(id);

    const values: Partial<ShipmentRow> = { ...patch, updatedAt: new Date() };
    if (patch.cargoType !== undefined || patch.containers !== undefined) {
      // La regla del tipo de carga se evalúa con lo que quedará guardado.
      Object.assign(
        values,
        resolveCargo(patch.cargoType ?? current.cargoType, patch.containers !== undefined ? patch.containers : current.containers),
      );
    }
    const [row] = await tx.update(s).set(values).where(and(eq(s.id, id), isNull(s.finishedAt))).returning();
    if (!row) throw new NotFoundError(id);
    return toShipment(row);
  });
}

/**
 * Aplica las reglas de cambio de etapa y escribe el evento de auditoría en la
 * misma transacción. Devuelve changed=false cuando la etapa no cambia.
 */
export async function moveShipment(id: string, input: MoveShipmentInput, database: Database = getDatabase()) {
  if (!isShipmentId(id)) throw new NotFoundError(id);
  const { schema } = database;
  const s = schema.shipments;

  return database.writeTransaction(async (tx) => {
    const [row] = await tx.select().from(s).where(eq(s.id, id)).limit(1);
    if (!row) throw new NotFoundError(id);
    if (row.finishedAt) throw new FinishedError(id);

    const plan = planMove(row, input); // lanza RuleViolation → 400
    if (plan.kind === "noop") return { shipment: toShipment(row), changed: false };

    const now = new Date();
    const { stage, eta, incident } = plan.next;
    // Concurrencia optimista: sólo se actualiza si nadie cambió el viaje desde la lectura.
    const [updated] = await tx
      .update(s)
      .set({
        stage,
        eta,
        incidentStage: incident?.stage ?? null,
        incidentDescription: incident?.description ?? null,
        incidentPreviousEta: incident?.previousEta ?? null,
        updatedAt: now,
      })
      .where(and(eq(s.id, id), eq(s.updatedAt, row.updatedAt)))
      .returning();
    if (!updated) throw new ConflictError("El viaje cambió mientras se procesaba la solicitud; actualiza e intenta de nuevo");

    await tx.insert(schema.shipmentEvents).values({ shipmentId: id, ...plan.event, createdAt: now });
    return { shipment: toShipment(updated), changed: true };
  });
}

/**
 * Finaliza el viaje: sale del tablero y pasa al historial (status=finalizados).
 * Conserva su etapa y datos; desde ese momento ya no se mueve ni se edita.
 * Finalizar un viaje ya finalizado no cambia nada.
 */
export async function finishShipment(id: string, database: Database = getDatabase()) {
  if (!isShipmentId(id)) throw new NotFoundError(id);
  const { schema } = database;
  const s = schema.shipments;

  return database.writeTransaction(async (tx) => {
    const now = new Date();
    const [updated] = await tx
      .update(s)
      .set({ finishedAt: now, updatedAt: now })
      .where(and(eq(s.id, id), isNull(s.finishedAt)))
      .returning();
    if (updated) return toShipment(updated);

    const [row] = await tx.select().from(s).where(eq(s.id, id)).limit(1);
    if (!row) throw new NotFoundError(id);
    return toShipment(row);
  });
}

export async function deleteShipment(id: string, database: Database = getDatabase()) {
  if (!isShipmentId(id)) return false;
  const { schema } = database;
  return database.writeTransaction(async (tx) => {
    // Explícito además del ON DELETE CASCADE, por si una conexión SQLite tiene las FK desactivadas.
    await tx.delete(schema.shipmentEvents).where(eq(schema.shipmentEvents.shipmentId, id));
    const deleted = await tx.delete(schema.shipments).where(eq(schema.shipments.id, id)).returning({ id: schema.shipments.id });
    return deleted.length > 0;
  });
}

/** Historial de etapas del viaje, del más antiguo al más reciente; null si el viaje no existe. */
export async function listShipmentEvents(id: string, database: Database = getDatabase()) {
  if (!(await getShipment(id, database))) return null;
  const { db, schema } = database;
  const e = schema.shipmentEvents;
  const rows = await db.select().from(e).where(eq(e.shipmentId, id)).orderBy(asc(e.createdAt), asc(e.id));
  return rows.map(toEvent);
}

export async function getStats(database: Database = getDatabase()): Promise<ShipmentStats> {
  const { db, schema } = database;
  const s = schema.shipments;
  const countWhere = (condition: SQL) => sql<number>`coalesce(sum(case when ${condition} then 1 else 0 end), 0)`.mapWith(Number);

  const [row] = await db
    .select({
      activeCount: countWhere(sql`${s.stage} <> ${inactiveStage}`),
      movingCount: countWhere(inArray(s.stage, [...movingStages])),
      alertCount: countWhere(eq(s.alert, true)),
    })
    .from(s)
    .where(isNull(s.finishedAt));

  return {
    activeCount: row.activeCount,
    movingCount: row.movingCount,
    alertCount: row.alertCount,
    lastUpdated: new Date().toISOString(),
  };
}

/** Inserta los viajes de ejemplo conservando sus ids; los que ya existen se omiten. */
export async function seedShipments(seed: SeedShipment[], database: Database = getDatabase()) {
  const { schema } = database;
  const base = Date.now();
  const today = todayInOperation();
  // createdAt escalonado para que el orden del tablero respete el orden del arreglo.
  const values = seed.map((shipment, index) => {
    const createdAt = new Date(base - index * 1000);
    const cargo = resolveCargo(shipment.cargoType ?? "Carga suelta", shipment.containers);
    return { ...shipment, ...cargo, arrivalDate: shipment.arrivalDate ?? today, alert: shipment.alert ?? false, createdAt, updatedAt: createdAt };
  });
  return database.writeTransaction(async (tx) => {
    const inserted = await tx.insert(schema.shipments).values(values).onConflictDoNothing().returning({ id: schema.shipments.id });
    return inserted.length;
  });
}

/** Violación de unicidad en Postgres (23505) o SQLite (SQLITE_CONSTRAINT_PRIMARYKEY/UNIQUE). */
export function isUniqueViolation(error: unknown): boolean {
  for (let current: unknown = error; current; current = (current as { cause?: unknown }).cause) {
    if (typeof current !== "object") break;
    const { code, message } = current as { code?: unknown; message?: unknown };
    if (code === "23505" || code === "SQLITE_CONSTRAINT_PRIMARYKEY" || code === "SQLITE_CONSTRAINT_UNIQUE") return true;
    if (typeof message === "string" && message.includes("UNIQUE constraint failed")) return true;
  }
  return false;
}
