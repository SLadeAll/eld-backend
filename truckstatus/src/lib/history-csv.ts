import { OPERATION_TIME_ZONE, type Shipment } from "./shipments";

/** "2026-12-11 14:30" en la zona de operación. */
function localDateTime(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("sv-SE", { timeZone: OPERATION_TIME_ZONE, hour12: false }).slice(0, 16);
}

/** Comillas sólo cuando hacen falta; protege contra fórmulas al abrir en Excel. */
function cell(value: string | null | undefined) {
  let text = value ?? "";
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const columns: [string, (s: Shipment) => string | null][] = [
  ["Viaje", (s) => s.id],
  ["Cliente", (s) => s.client],
  ["Referencia", (s) => s.reference],
  ["Origen", (s) => s.origin],
  ["Destino", (s) => s.destination],
  ["Conductor", (s) => s.driver],
  ["Eco", (s) => s.vehicle],
  ["Tipo de carga", (s) => s.cargoType],
  ["Contenedores", (s) => s.containers],
  ["Fecha de llegada", (s) => s.arrivalDate],
  ["ETA", (s) => s.eta],
  ["Etapa final", (s) => s.stage],
  ["Última ubicación", (s) => s.lastLocation],
  ["Incidente", (s) => (s.incident ? `${s.incident.stage}: ${s.incident.description}` : null)],
  ["Creado", (s) => localDateTime(s.createdAt)],
  ["Finalizado", (s) => localDateTime(s.finishedAt)],
];

/** CSV con BOM UTF-8 y CRLF para que Excel respete acentos y filas. */
export function historyCsv(shipments: Shipment[]) {
  const lines = [columns.map(([header]) => cell(header)).join(",")];
  for (const shipment of shipments) lines.push(columns.map(([, get]) => cell(get(shipment))).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}
