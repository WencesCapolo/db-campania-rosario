import Insignia, { type TonoDeInsignia } from "@/components/Insignia";
import type { PeregrinaEstado } from "./peregrina.schema";
import { ESTADO_LABELS } from "./peregrina.types";

/**
 * El Estado de una Peregrina, como insignia — one mapping from Estado to tone.
 * `inactiva` is grey because it is the legacy value, the quietest on screen.
 */

const TONO_POR_ESTADO: Record<PeregrinaEstado, TonoDeInsignia> = {
  activa: "exito",
  en_reparacion: "aviso",
  extraviada: "alerta",
  inactiva: "neutro",
};

export default function EstadoDePeregrina({
  estado,
}: {
  estado: PeregrinaEstado;
}) {
  return (
    <Insignia tono={TONO_POR_ESTADO[estado]}>{ESTADO_LABELS[estado]}</Insignia>
  );
}
