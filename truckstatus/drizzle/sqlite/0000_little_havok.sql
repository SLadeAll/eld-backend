CREATE TABLE `shipment_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shipment_id` text NOT NULL,
	`from_stage` text NOT NULL,
	`to_stage` text NOT NULL,
	`description` text,
	`previous_eta` text NOT NULL,
	`new_eta` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`shipment_id`) REFERENCES `shipments`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `shipment_events_shipment_idx` ON `shipment_events` (`shipment_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `shipments` (
	`id` text PRIMARY KEY NOT NULL,
	`reference` text NOT NULL,
	`origin` text NOT NULL,
	`destination` text NOT NULL,
	`driver` text NOT NULL,
	`vehicle` text NOT NULL,
	`eta` text NOT NULL,
	`stage` text NOT NULL,
	`alert` integer DEFAULT false NOT NULL,
	`incident_stage` text,
	`incident_description` text,
	`incident_previous_eta` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "shipments_stage_check" CHECK("shipments"."stage" in ('Sin salida', 'En puerto', 'En camino', 'Llegada a cliente', 'En descarga', 'Descargada', 'En retorno', 'Resguardado', 'Retrasado', 'Inhabilitado')),
	CONSTRAINT "shipments_incident_stage_check" CHECK("shipments"."incident_stage" is null or "shipments"."incident_stage" in ('Retrasado', 'Inhabilitado'))
);
--> statement-breakpoint
CREATE INDEX `shipments_created_at_idx` ON `shipments` (`created_at`);