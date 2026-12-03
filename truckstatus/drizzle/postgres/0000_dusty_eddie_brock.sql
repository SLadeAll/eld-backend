CREATE TABLE "shipment_events" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "shipment_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"shipment_id" text NOT NULL,
	"from_stage" text NOT NULL,
	"to_stage" text NOT NULL,
	"description" text,
	"previous_eta" text NOT NULL,
	"new_eta" text NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipments" (
	"id" text PRIMARY KEY NOT NULL,
	"reference" text NOT NULL,
	"origin" text NOT NULL,
	"destination" text NOT NULL,
	"driver" text NOT NULL,
	"vehicle" text NOT NULL,
	"eta" text NOT NULL,
	"stage" text NOT NULL,
	"alert" boolean DEFAULT false NOT NULL,
	"incident_stage" text,
	"incident_description" text,
	"incident_previous_eta" text,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "shipments_stage_check" CHECK ("shipments"."stage" in ('Sin salida', 'En puerto', 'En camino', 'Llegada a cliente', 'En descarga', 'Descargada', 'En retorno', 'Resguardado', 'Retrasado', 'Inhabilitado')),
	CONSTRAINT "shipments_incident_stage_check" CHECK ("shipments"."incident_stage" is null or "shipments"."incident_stage" in ('Retrasado', 'Inhabilitado'))
);
--> statement-breakpoint
ALTER TABLE "shipment_events" ADD CONSTRAINT "shipment_events_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shipment_events_shipment_idx" ON "shipment_events" USING btree ("shipment_id","created_at");--> statement-breakpoint
CREATE INDEX "shipments_created_at_idx" ON "shipments" USING btree ("created_at");