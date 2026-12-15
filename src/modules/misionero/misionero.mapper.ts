import { mapearDiocesisLocalidad } from "@/modules/territorio/territorio.reference";
import type { MisioneroConTerritorio } from "./misionero.repository";
import type { MatrimonioConEsposos } from "./matrimonio.repository";
import type { MisioneroDTO } from "./misionero.types";
import type { MatrimonioDTO } from "./matrimonio.types";

/** Rows to DTOs, for the two kinds of Tenedor — where the Drizzle rows stop. */

export function mapearMisionero(row: MisioneroConTerritorio): MisioneroDTO {
  let resumenesAnuales: Record<string, string> = {};
  try {
    resumenesAnuales = JSON.parse(
      row.misionero.resumenesAnuales ?? "{}"
    ) as Record<string, string>;
  } catch {
    // A resumen that will not parse must not make the person vanish.
    resumenesAnuales = {};
  }

  const diocesisLocalidad = mapearDiocesisLocalidad({
    diocesis: row.diocesis,
    provincia: row.provincia,
  });

  return {
    id: row.misionero.id,
    nombre: row.misionero.nombre,
    apellido: row.misionero.apellido,
    telefono: row.misionero.telefono ?? null,
    whatsapp: row.misionero.whatsapp ?? null,
    email: row.misionero.email ?? null,
    estado: row.misionero.estado,
    diocesisLocalidad,
    provincia: diocesisLocalidad.provincia.nombre,
    region: diocesisLocalidad.region,
    deBaja: row.misionero.bajaAt !== null,
    centroTipo: row.misionero.centroTipo ?? null,
    centroNombre: row.misionero.centroNombre ?? null,
    fechaConsagracion: row.misionero.fechaConsagracion ?? null,
    resumenesAnuales,
    createdById: row.misionero.createdById,
    createdAt: row.misionero.createdAt,
    updatedAt: row.misionero.updatedAt,
  };
}

/** The couple, with both spouses inside; its label is `lib/formato.ts`'s (ADR 0010). */
export function mapearMatrimonio(row: MatrimonioConEsposos): MatrimonioDTO {
  return {
    id: row.matrimonio.id,
    misioneroA: mapearMisionero(row.esposoA),
    misioneroB: mapearMisionero(row.esposoB),
    estado: row.matrimonio.estado,
    centroTipo: row.matrimonio.centroTipo ?? null,
    centroNombre: row.matrimonio.centroNombre ?? null,
    deBaja: row.matrimonio.bajaAt !== null,
    createdById: row.matrimonio.createdById,
    createdAt: row.matrimonio.createdAt,
    updatedAt: row.matrimonio.updatedAt,
  };
}
