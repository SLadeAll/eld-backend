export const stages = [
  "Sin salida",
  "En puerto",
  "En camino",
  "Llegada a cliente",
  "En descarga",
  "Descargada",
  "En retorno",
  "Resguardado",
  "Retrasado",
  "Inhabilitado",
] as const;

export const incidentStages = ["Retrasado", "Inhabilitado"] as const;

export const filters = ["Todos", "Con alerta", "En movimiento"] as const;

/** Qué viajes lista GET /api/shipments: los del tablero (abiertos), el historial (finalizados) o ambos. */
export const listStatuses = ["abiertos", "finalizados", "todos"] as const;
export type ListStatus = (typeof listStatuses)[number];

export type Stage = (typeof stages)[number];
export type Filter = (typeof filters)[number];
export type IncidentStage = (typeof incidentStages)[number];

/** Tipo de carga: "Contenedores" lleva los números de contenedor; "Carga suelta" no. */
export const cargoTypes = ["Contenedores", "Carga suelta"] as const;
export type CargoType = (typeof cargoTypes)[number];

export type Incident = {
  stage: IncidentStage;
  description: string;
  previousEta: string;
};

export type Shipment = {
  id: string;
  reference: string;
  origin: string;
  destination: string;
  driver: string;
  vehicle: string;
  /** Cliente de la carga. Obligatorio en viajes nuevos; null sólo en viajes anteriores al campo. */
  client: string | null;
  /** Hora estimada de llegada, "HH:MM" en formato de 24 h. */
  eta: string;
  /** Fecha de llegada "YYYY-MM-DD". Obligatoria en viajes nuevos; null sólo en viajes anteriores al campo. */
  arrivalDate: string | null;
  stage: Stage;
  /** Bandera de seguimiento prioritario. */
  alert: boolean;
  incident: Incident | null;
  cargoType: CargoType;
  /** Contenedores (texto libre) cuando cargoType = "Contenedores"; null en carga suelta. */
  containers: string | null;
  /** Última ubicación reportada (texto libre), editable desde el tablero. */
  lastLocation: string | null;
  /** ISO 8601: cuándo se finalizó (sale del tablero y pasa al historial); null si sigue abierto. */
  finishedAt: string | null;
  /** ISO 8601. */
  createdAt: string;
  /** ISO 8601. */
  updatedAt: string;
};

/** Cuerpo de POST /api/shipments. El servidor genera id, incident y timestamps. */
export type NewShipmentInput = Pick<
  Shipment,
  "reference" | "origin" | "destination" | "driver" | "vehicle" | "eta" | "stage"
> & {
  client: string;
  arrivalDate: string;
  alert?: boolean;
  /** Por omisión "Carga suelta". */
  cargoType?: CargoType;
  /** Obligatorio cuando cargoType = "Contenedores"; se ignora en carga suelta. */
  containers?: string | null;
  lastLocation?: string | null;
};

/** Cuerpo de PATCH /api/shipments/:id. La etapa sólo cambia vía /move. */
export type ShipmentUpdateInput = Partial<Omit<NewShipmentInput, "stage">>;

/** Cuerpo de POST /api/shipments/:id/move. */
export type MoveShipmentInput = {
  stage: Stage;
  description?: string;
  correctedEta?: string;
};

export type ShipmentEvent = {
  id: number;
  shipmentId: string;
  fromStage: Stage;
  toStage: Stage;
  description: string | null;
  previousEta: string;
  newEta: string;
  /** ISO 8601. */
  createdAt: string;
};

export type ShipmentStats = {
  activeCount: number;
  movingCount: number;
  alertCount: number;
  /** ISO 8601: momento en que el servidor tomó la instantánea. */
  lastUpdated: string;
};

/** Datos de ejemplo que inserta `pnpm db:seed`. */
/** Sin arrivalDate, el seed usa la fecha del día en que se ejecuta. */
export type SeedShipment = Omit<NewShipmentInput, "arrivalDate"> & { id: string; arrivalDate?: string };

export const initialShipments: SeedShipment[] = [
  { id: "TR-2841", client: "Grupo Bimbo", reference: "REF-90318", origin: "Monterrey, NL", destination: "Laredo, TX", driver: "Luis Mendoza", vehicle: "T-18 · 53 ft", eta: "09:40", stage: "Sin salida", alert: true },
  { id: "TR-2856", client: "Arca Continental", reference: "REF-90342", origin: "Saltillo, COAH", destination: "San Luis Potosí, SLP", driver: "Mariana Cruz", vehicle: "T-07 · 48 ft", eta: "11:15", stage: "Sin salida" },
  { id: "TR-2819", client: "Bachoco", reference: "REF-90277", origin: "Veracruz, VER", destination: "Puebla, PUE", driver: "Jorge Navarro", vehicle: "T-23 · 53 ft", eta: "10:20", stage: "En puerto", cargoType: "Contenedores", containers: "MSCU 482913-6, TGHU 771204-3" },
  { id: "TR-2804", client: "Kimberly-Clark", reference: "REF-90251", origin: "Altamira, TAM", destination: "Querétaro, QRO", driver: "Sofía Reyes", vehicle: "T-11 · 53 ft", eta: "12:05", stage: "En puerto", cargoType: "Contenedores", containers: "CMAU 305518-2" },
  { id: "TR-2788", client: "Sigma Alimentos", reference: "REF-90218", origin: "Guadalajara, JAL", destination: "León, GTO", driver: "Raúl Castillo", vehicle: "T-31 · 48 ft", eta: "08:55", stage: "En camino", lastLocation: "Km 85, Guadalajara–León" },
  { id: "TR-2772", client: "Liverpool", reference: "REF-90196", origin: "CDMX", destination: "Mérida, YUC", driver: "Elena Torres", vehicle: "T-04 · 53 ft", eta: "14:30", stage: "En camino", alert: true, cargoType: "Contenedores", containers: "MAEU 918240-7", lastLocation: "Caseta Palmillas, QRO" },
  { id: "TR-2761", client: "Coppel", reference: "REF-90183", origin: "Tijuana, BCN", destination: "Mexicali, BCN", driver: "Diego Salas", vehicle: "T-15 · 48 ft", eta: "09:10", stage: "Llegada a cliente" },
  { id: "TR-2743", client: "Grupo Lala", reference: "REF-90152", origin: "Toluca, MEX", destination: "Cuernavaca, MOR", driver: "Ana Beltrán", vehicle: "T-09 · 53 ft", eta: "10:45", stage: "En descarga" },
  { id: "TR-2730", client: "Mabe", reference: "REF-90131", origin: "Manzanillo, COL", destination: "Aguascalientes, AGS", driver: "Pablo Ríos", vehicle: "T-28 · 53 ft", eta: "07:50", stage: "Descargada", cargoType: "Contenedores", containers: "HLXU 640177-1" },
  { id: "TR-2712", client: "Gruma", reference: "REF-90108", origin: "Hermosillo, SON", destination: "Culiacán, SIN", driver: "Valeria Soto", vehicle: "T-12 · 48 ft", eta: "13:20", stage: "En retorno" },
  { id: "TR-2689", client: "Walmart de México", reference: "REF-90074", origin: "Puebla, PUE", destination: "CDMX", driver: "Mateo Fuentes", vehicle: "T-02 · 53 ft", eta: "08:30", stage: "Resguardado" },
];

export function isIncidentStage(stage: Stage): stage is IncidentStage {
  return (incidentStages as readonly Stage[]).includes(stage);
}

/** Etapas que cuentan como "En movimiento". */
export const movingStages = ["En camino", "En retorno"] as const satisfies readonly Stage[];

/** Un viaje resguardado deja de estar activo. */
export const inactiveStage = "Resguardado" satisfies Stage;

export function isMoving(shipment: Pick<Shipment, "stage">) {
  return (movingStages as readonly Stage[]).includes(shipment.stage);
}

export function isActive(shipment: Pick<Shipment, "stage">) {
  return shipment.stage !== inactiveStage;
}

/** Formato de ETA y de ETA corregida: "HH:MM" en 24 h. */
export const ETA_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "YYYY-MM-DD". */
export const DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** Día de hoy "YYYY-MM-DD" en la zona horaria de operación (CST). */
export function todayInOperation(now = new Date()) {
  return now.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
}

/** Ids de viaje: "TR-" seguido del consecutivo (mínimo 4 dígitos). */
export const SHIPMENT_ID_PATTERN = /^TR-(\d+)$/;

export function formatShipmentId(number: number) {
  return `TR-${String(number).padStart(4, "0")}`;
}

/** Siguiente id a partir del número más alto existente (null si aún no hay viajes). */
export function nextShipmentId(highestNumber: number | null) {
  return formatShipmentId((highestNumber ?? 0) + 1);
}
