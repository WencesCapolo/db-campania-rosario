import type { OpcionDeBuscador } from "@/components/Buscador";
import { nombreDeTenedor } from "@/lib/formato";
import EstadoDePeregrina from "./EstadoDePeregrina";
import type { PeregrinaDTO } from "./peregrina.types";

/**
 * Una Peregrina como opción de un `Buscador`: su Identificación, quién la tiene,
 * y su Estado sólo cuando no es Activa. `detalle` reemplaza la segunda línea.
 */
export function opcionDePeregrina(
  p: PeregrinaDTO,
  detalle?: string,
): OpcionDeBuscador {
  return {
    valor: p.id,
    etiqueta: p.identificacion,
    detalle:
      detalle ??
      (p.tenenciaActual
        ? `La tiene ${nombreDeTenedor(p.tenenciaActual)}`
        : "Sin entregar"),
    insignia:
      p.estado === "activa" ? undefined : <EstadoDePeregrina estado={p.estado} />,
  };
}
