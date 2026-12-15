import { or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

/** Las dos columnas de un nombre, de la tabla o del alias que sea. */
export interface ColumnasDeNombre {
  nombre: PgColumn;
  apellido: PgColumn;
}

/**
 * «Álvarez», «María Álvarez» y «Álvarez María» encuentran a la misma persona, y
 * a su Matrimonio por cualquiera de los dos apellidos: se compara contra nombre
 * y apellido concatenados, en los dos órdenes. Variádica, porque el inventario
 * mira hasta cuatro personas por fila (ADR 0010).
 *
 * Sin índice a propósito: un `%texto%` no usa un B-tree (ADR 0007), y corre
 * sobre las filas que el territorio ya recortó.
 */
export function coincideAlgunNombre(
  termino: string | undefined,
  ...personas: ColumnasDeNombre[]
): SQL | undefined {
  const texto = termino?.trim().replace(/\s+/g, " ");
  if (!texto || personas.length === 0) return undefined;

  const patron = `%${texto}%`;
  return or(
    ...personas.flatMap((p) => [
      sql`(${p.nombre} || ' ' || ${p.apellido}) ilike ${patron}`,
      sql`(${p.apellido} || ' ' || ${p.nombre}) ilike ${patron}`,
    ])
  );
}
