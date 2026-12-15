import { NoEncontradoError, ValidacionError } from "@/lib/errors";
import {
  TerritorioRepository,
  type DiocesisLocalidadConProvincia,
} from "./territorio.repository";

/**
 * The Diócesis/Localidad a record is being filed under, refused when it does
 * not exist or has been given de baja — for create and edit alike.
 */
export async function exigirDiocesisVigente(
  id: string
): Promise<DiocesisLocalidadConProvincia> {
  const territorio = await TerritorioRepository.findDiocesisLocalidadById(id);
  if (!territorio) {
    throw new NoEncontradoError("No existe esa Diócesis/Localidad.");
  }
  if (territorio.diocesis.bajaAt !== null) {
    throw new ValidacionError(
      `«${territorio.diocesis.nombre}» está dada de baja.`
    );
  }
  return territorio;
}
