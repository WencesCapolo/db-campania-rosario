import type { CurrentUser } from "@/modules/user/user.types";

/**
 * Logs an authorization refusal. The usuario id names an account shared by a
 * Diócesis/Localidad (ADR 0022), never a person at the keyboard. Nothing about
 * the requested record is logged: a log line is no exemption from what the
 * Actor may not see.
 */
export function registrarDenegacion(datos: {
  actor: Pick<CurrentUser, "id" | "role">;
  /** The service method that refused, e.g. `PeregrinaService.update`. */
  operacion: string;
  motivo: string;
}): void {
  console.warn(
    "[autorizacion-denegada]",
    JSON.stringify({
      operacion: datos.operacion,
      motivo: datos.motivo,
      rol: datos.actor.role,
      usuarioId: datos.actor.id,
    })
  );
}
