import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
// Imports relativos: drizzle-kit carga este archivo sin el alias "@/".
import { cargoTypes, incidentStages, stages, type CargoType, type IncidentStage, type Stage } from "../shipments";
import { literalList } from "./sql-list";

// Mantener en sincronía con schema.sqlite.ts: mismos nombres de tabla y columna.

export const shipments = pgTable(
  "shipments",
  {
    id: text("id").primaryKey(),
    reference: text("reference").notNull(),
    origin: text("origin").notNull(),
    destination: text("destination").notNull(),
    driver: text("driver").notNull(),
    vehicle: text("vehicle").notNull(),
    client: text("client"),
    eta: text("eta").notNull(),
    arrivalDate: text("arrival_date"),
    stage: text("stage").$type<Stage>().notNull(),
    alert: boolean("alert").notNull().default(false),
    incidentStage: text("incident_stage").$type<IncidentStage>(),
    incidentDescription: text("incident_description"),
    incidentPreviousEta: text("incident_previous_eta"),
    cargoType: text("cargo_type").$type<CargoType>().notNull().default("Carga suelta"),
    containers: text("containers"),
    lastLocation: text("last_location"),
    finishedAt: timestamp("finished_at", { withTimezone: true, precision: 3 }),
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, precision: 3 }).notNull(),
  },
  (table) => [
    check("shipments_stage_check", sql`${table.stage} in (${literalList(stages)})`),
    check("shipments_incident_stage_check", sql`${table.incidentStage} is null or ${table.incidentStage} in (${literalList(incidentStages)})`),
    check("shipments_cargo_type_check", sql`${table.cargoType} in (${literalList(cargoTypes)})`),
    index("shipments_created_at_idx").on(table.createdAt),
    index("shipments_finished_at_idx").on(table.finishedAt),
  ],
);

export const shipmentEvents = pgTable(
  "shipment_events",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    shipmentId: text("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    fromStage: text("from_stage").$type<Stage>().notNull(),
    toStage: text("to_stage").$type<Stage>().notNull(),
    description: text("description"),
    previousEta: text("previous_eta").notNull(),
    newEta: text("new_eta").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull(),
  },
  (table) => [index("shipment_events_shipment_idx").on(table.shipmentId, table.createdAt)],
);
