ALTER TABLE "diagram_snapshots" ADD COLUMN "set_id" text;--> statement-breakpoint
CREATE INDEX "diagram_snapshots_set_id_idx" ON "diagram_snapshots" USING btree ("set_id");