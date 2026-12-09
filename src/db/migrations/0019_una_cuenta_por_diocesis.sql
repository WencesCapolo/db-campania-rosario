ALTER TABLE "users" ADD COLUMN "diocesis_localidad_id" text;--> statement-breakpoint
ALTER TABLE "invitacion" ADD COLUMN "diocesis_localidad_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_diocesis_localidad_id_diocesis_localidad_id_fk" FOREIGN KEY ("diocesis_localidad_id") REFERENCES "public"."diocesis_localidad"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitacion" ADD CONSTRAINT "invitacion_diocesis_localidad_id_diocesis_localidad_id_fk" FOREIGN KEY ("diocesis_localidad_id") REFERENCES "public"."diocesis_localidad"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- ADR 0018. The shared Buzones of ADR 0016 have no territory and are not
-- reused: they are given de baja, and their pending invitations revoked.
SELECT set_config('app.usuario_id', 'sistema', true);--> statement-breakpoint
UPDATE "users" SET "baja_at" = now()
WHERE "role" IN ('responsable_diocesano', 'dirigente_joven') AND "baja_at" IS NULL;--> statement-breakpoint
UPDATE "invitacion" SET "estado" = 'revocada', "revocada_at" = now()
WHERE "rol" IN ('responsable_diocesano', 'dirigente_joven') AND "estado" = 'pendiente';--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_diocesis_segun_rol" CHECK ("users"."baja_at" is not null or ("users"."role" in ('responsable_diocesano', 'dirigente_joven')) = ("users"."diocesis_localidad_id" is not null));--> statement-breakpoint
ALTER TABLE "invitacion" ADD CONSTRAINT "invitacion_diocesis_segun_rol" CHECK ("invitacion"."estado" <> 'pendiente' or ("invitacion"."rol" in ('responsable_diocesano', 'dirigente_joven')) = ("invitacion"."diocesis_localidad_id" is not null));