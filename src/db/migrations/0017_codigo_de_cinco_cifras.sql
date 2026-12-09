-- ADR 0019. From codigo_num, never from the image's current Provincia or
-- Modalidad: a Código is not recomposed when either changes (ADR 0013).
UPDATE "peregrina"
SET "codigo" = regexp_replace("codigo", '\d+$', lpad("codigo_num"::text, 5, '0'))
WHERE "codigo" IS NOT NULL;
