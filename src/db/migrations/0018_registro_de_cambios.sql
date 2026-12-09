CREATE TYPE "public"."operacion_de_cambio" AS ENUM('alta', 'edicion', 'borrado');--> statement-breakpoint
CREATE TABLE "cambio" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cambio_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"en" timestamp with time zone DEFAULT now() NOT NULL,
	"usuario_id" text,
	"tabla" text NOT NULL,
	"fila_id" text NOT NULL,
	"operacion" "operacion_de_cambio" NOT NULL,
	"antes" jsonb,
	"despues" jsonb
);
--> statement-breakpoint
-- ADR 0020. The Usuario comes from enNombreDe's set_config; null means a write
-- made outside the app. An update that changes nothing is not a change.
CREATE FUNCTION "registrar_cambio"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	antes jsonb := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END;
	despues jsonb := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END;
BEGIN
	IF antes = despues THEN
		RETURN NULL;
	END IF;
	INSERT INTO "cambio" ("usuario_id", "tabla", "fila_id", "operacion", "antes", "despues")
	VALUES (
		nullif(current_setting('app.usuario_id', true), ''),
		TG_TABLE_NAME,
		coalesce(despues, antes) ->> 'id',
		(CASE TG_OP WHEN 'INSERT' THEN 'alta' WHEN 'UPDATE' THEN 'edicion' ELSE 'borrado' END)::"operacion_de_cambio",
		antes,
		despues
	);
	RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER "registrar_cambio" AFTER INSERT OR UPDATE OR DELETE ON "provincia" FOR EACH ROW EXECUTE FUNCTION "registrar_cambio"();--> statement-breakpoint
CREATE TRIGGER "registrar_cambio" AFTER INSERT OR UPDATE OR DELETE ON "diocesis_localidad" FOR EACH ROW EXECUTE FUNCTION "registrar_cambio"();--> statement-breakpoint
CREATE TRIGGER "registrar_cambio" AFTER INSERT OR UPDATE OR DELETE ON "users" FOR EACH ROW EXECUTE FUNCTION "registrar_cambio"();--> statement-breakpoint
CREATE TRIGGER "registrar_cambio" AFTER INSERT OR UPDATE OR DELETE ON "invitacion" FOR EACH ROW EXECUTE FUNCTION "registrar_cambio"();--> statement-breakpoint
CREATE TRIGGER "registrar_cambio" AFTER INSERT OR UPDATE OR DELETE ON "misionero" FOR EACH ROW EXECUTE FUNCTION "registrar_cambio"();--> statement-breakpoint
CREATE TRIGGER "registrar_cambio" AFTER INSERT OR UPDATE OR DELETE ON "matrimonio" FOR EACH ROW EXECUTE FUNCTION "registrar_cambio"();--> statement-breakpoint
CREATE TRIGGER "registrar_cambio" AFTER INSERT OR UPDATE OR DELETE ON "peregrina" FOR EACH ROW EXECUTE FUNCTION "registrar_cambio"();--> statement-breakpoint
CREATE TRIGGER "registrar_cambio" AFTER INSERT OR UPDATE OR DELETE ON "asignacion" FOR EACH ROW EXECUTE FUNCTION "registrar_cambio"();
