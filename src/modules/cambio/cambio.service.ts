import { configura } from "@/lib/authorization/capacidades";
import { registrarDenegacion } from "@/lib/authorization/registro";
import { NoAutorizadoError } from "@/lib/errors";
import {
  armarPagina,
  cantidadDePaginas,
  paginaExistente,
  rango,
  type Pagina,
} from "@/lib/paginacion";
import type { CurrentUser } from "@/modules/user/user.types";
import { CambioRepository } from "./cambio.repository";
import { camposCambiados, type CambioDTO, type FiltrosDeCambios } from "./cambio.types";

/**
 * The registro de cambios, read — ADR 0020. Nothing here writes: the rows come
 * from the trigger. Only the rols that configure read it, because it holds
 * every record of the country, before and after.
 */
export class CambioService {
  static async listPagina(
    actor: CurrentUser,
    filtros: FiltrosDeCambios,
    pagina = 1,
  ): Promise<Pagina<CambioDTO>> {
    if (!configura(actor.role)) {
      registrarDenegacion({
        actor,
        operacion: "CambioService.listPagina",
        motivo: "sólo un rol que configura lee el registro de cambios",
      });
      throw new NoAutorizadoError("Tu rol no ve el registro de cambios.");
    }

    const total = await CambioRepository.count(filtros);
    const actual = paginaExistente(pagina, cantidadDePaginas(total));
    const rows = await CambioRepository.findPagina(filtros, rango(actual));

    return armarPagina(
      rows.map(({ cambio, email, nombre }) => ({
        id: cambio.id,
        en: cambio.en,
        usuario: cambio.usuarioId === null ? null : (nombre ?? email ?? cambio.usuarioId),
        tabla: cambio.tabla,
        filaId: cambio.filaId,
        operacion: cambio.operacion,
        campos: camposCambiados(cambio.antes, cambio.despues),
        antes: cambio.antes,
        despues: cambio.despues,
      })),
      total,
      actual,
    );
  }
}
