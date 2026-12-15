import { conexion } from "@/db/unidad-de-trabajo";
import { MisioneroRepository } from "@/modules/misionero/misionero.repository";
import type { NewMisioneroRow } from "@/modules/misionero/misionero.schema";
import { PeregrinaRepository } from "@/modules/peregrina/peregrina.repository";
import type { NewPeregrinaRow } from "@/modules/peregrina/peregrina.schema";
import {
  AsignacionRepository,
  type AperturaDeAsignacion,
} from "@/modules/asignacion/asignacion.repository";

/** Todo lo que una planilla revisada escribe, con los ids ya puestos. */
export interface CargaDePlanilla {
  misioneros: (NewMisioneroRow & { id: string })[];
  peregrinas: (NewPeregrinaRow & { id: string })[];
  aperturas: AperturaDeAsignacion[];
}

/**
 * Sin tabla: la transacción de una importación, que abarca tres — todo o nada
 * (ADR 0017). Cada tabla la escribe su propio repositorio con la transacción
 * que se le pasa; `misioneroActualId`, `AsignacionRepository.abrirEn`.
 */
export class PlanillaRepository {
  static async cargar(carga: CargaDePlanilla): Promise<void> {
    await conexion().transaction(async (tx) => {
      // En este orden por las claves foráneas: la Asignación apunta a los dos.
      await MisioneroRepository.insertarVariosEn(tx, carga.misioneros);
      await PeregrinaRepository.insertarVariasEn(tx, carga.peregrinas);
      for (const apertura of carga.aperturas) {
        await AsignacionRepository.abrirEn(tx, apertura);
      }
    });
  }
}
