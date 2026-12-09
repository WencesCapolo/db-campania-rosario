import { z } from "zod";
import type { OperacionDeCambio } from "./cambio.schema";

/** The tables the `registrar_cambio` trigger watches, as a screen names them. */
export const TABLA_LABELS = {
  peregrina: "Peregrina",
  asignacion: "Asignación",
  misionero: "Misionero",
  matrimonio: "Matrimonio",
  diocesis_localidad: "Diócesis/Localidad",
  provincia: "Provincia",
  users: "Usuario",
  invitacion: "Invitación",
} as const;

export type TablaAuditada = keyof typeof TABLA_LABELS;

export const TABLAS_AUDITADAS = Object.keys(TABLA_LABELS) as TablaAuditada[];

export const OPERACION_LABELS: Record<OperacionDeCambio, string> = {
  alta: "Alta",
  edicion: "Edición",
  borrado: "Borrado",
};

/** An unknown tabla is dropped rather than refused, like any filter (ADR 0007). */
export const filtrosDeCambiosSchema = z.object({
  tabla: z.enum(TABLAS_AUDITADAS as [TablaAuditada, ...TablaAuditada[]]).optional().catch(undefined),
});

export type FiltrosDeCambios = z.infer<typeof filtrosDeCambiosSchema>;

export interface CampoCambiado {
  campo: string;
  antes: unknown;
  despues: unknown;
}

export interface CambioDTO {
  id: number;
  en: Date;
  /** Null when the write was made outside the app, by hand in the database. */
  usuario: string | null;
  tabla: string;
  filaId: string;
  operacion: OperacionDeCambio;
  /** Only what an edición changed; empty for an alta or a borrado. */
  campos: CampoCambiado[];
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
}

/** Bookkeeping every update touches, which would bury what actually changed. */
const SIN_INTERES = new Set(["updated_at"]);

export function camposCambiados(
  antes: Record<string, unknown> | null,
  despues: Record<string, unknown> | null,
): CampoCambiado[] {
  if (!antes || !despues) return [];
  return Object.keys(despues)
    .filter((campo) => !SIN_INTERES.has(campo))
    .filter((campo) => JSON.stringify(antes[campo]) !== JSON.stringify(despues[campo]))
    .map((campo) => ({ campo, antes: antes[campo], despues: despues[campo] }));
}
