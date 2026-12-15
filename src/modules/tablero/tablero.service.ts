import type { CurrentUser } from "@/modules/user/user.types";
import { PeregrinaRepository } from "@/modules/peregrina/peregrina.repository";
import type { FiltrosDeInventario } from "@/modules/peregrina/peregrina.types";
import type { TableroDTO } from "./tablero.types";
import { acotarALaDiocesis } from "@/lib/authorization/capacidades";

/**
 * The figures, and nothing else (ADR 0007). Every figure is computed from the same
 * filters, so no two figures on one screen answer different questions.
 */
export class TableroService {
  static async resumen(
    actor: CurrentUser,
    filtros: FiltrosDeInventario = {}
  ): Promise<TableroDTO> {
    filtros = acotarALaDiocesis(actor, filtros, "TableroService.resumen");
    const [
      totalPeregrinas,
      sinTenencia,
      porEstado,
      porModalidad,
      porConsagracion,
      porProvincia,
      porDiocesis,
    ] = await Promise.all([
      PeregrinaRepository.contarTotal(filtros),
      PeregrinaRepository.contarSinTenencia(filtros),
      PeregrinaRepository.contarPorEstado(filtros),
      PeregrinaRepository.contarPorModalidad(filtros),
      PeregrinaRepository.contarPorQuinquenioDeConsagracion(filtros),
      PeregrinaRepository.contarPorProvincia(filtros),
      PeregrinaRepository.contarPorDiocesisLocalidad(filtros),
    ]);

    return {
      totalPeregrinas,
      sinTenencia,
      porEstado,
      porModalidad,
      porConsagracion,
      porProvincia,
      porDiocesis,
    };
  }
}
