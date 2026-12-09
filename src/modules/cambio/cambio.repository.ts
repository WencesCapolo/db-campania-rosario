import { count, desc, eq, type SQL } from "drizzle-orm";
import { conexion } from "@/db/unidad-de-trabajo";
import { identidades, identidadIdComoTexto } from "@/db/schema/neon-auth";
import { cambio } from "./cambio.schema";
import type { FiltrosDeCambios } from "./cambio.types";

function condicion(filtros: FiltrosDeCambios): SQL | undefined {
  return filtros.tabla ? eq(cambio.tabla, filtros.tabla) : undefined;
}

export class CambioRepository {
  /** Newest first. `id` is unique and follows the order of writing, so it is the tiebreaker too. */
  static async findPagina(
    filtros: FiltrosDeCambios,
    { limit, offset }: { limit: number; offset: number },
  ) {
    return conexion()
      .select({ cambio, email: identidades.email, nombre: identidades.name })
      .from(cambio)
      .leftJoin(identidades, eq(identidadIdComoTexto, cambio.usuarioId))
      .where(condicion(filtros))
      .orderBy(desc(cambio.id))
      .limit(limit)
      .offset(offset);
  }

  static async count(filtros: FiltrosDeCambios): Promise<number> {
    const [row] = await conexion()
      .select({ total: count() })
      .from(cambio)
      .where(condicion(filtros));
    return row?.total ?? 0;
  }
}
