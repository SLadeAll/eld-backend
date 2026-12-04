-- Escrita a mano: drizzle-kit reconstruía la tabla (y con ON DELETE CASCADE borraría el historial).
-- SQLite permite agregar columnas con CHECK sin reconstruir la tabla.
ALTER TABLE `shipments` ADD `cargo_type` text DEFAULT 'Carga suelta' NOT NULL CONSTRAINT "shipments_cargo_type_check" CHECK("cargo_type" in ('Contenedores', 'Carga suelta'));--> statement-breakpoint
ALTER TABLE `shipments` ADD `containers` text;--> statement-breakpoint
ALTER TABLE `shipments` ADD `last_location` text;
