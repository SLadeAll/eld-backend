ALTER TABLE "shipments" ADD COLUMN "cargo_type" text DEFAULT 'Carga suelta' NOT NULL;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "containers" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "last_location" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_cargo_type_check" CHECK ("shipments"."cargo_type" in ('Contenedores', 'Carga suelta'));
