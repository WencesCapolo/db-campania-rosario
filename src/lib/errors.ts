import type { ActionResult } from "./action-result";

/**
 * Typed domain errors, and the one place they become responses: a service
 * throws, a router calls `aResultado`.
 */

export type CodigoDeError =
  | "no_autorizado"
  | "no_encontrado"
  | "validacion"
  | "conflicto";

export class ErrorDeDominio extends Error {
  readonly codigo: CodigoDeError;

  /** The message shown to the Usuario, in Spanish: there is no translation layer. */
  readonly mensaje: string;

  constructor(codigo: CodigoDeError, mensaje: string) {
    super(mensaje);
    this.codigo = codigo;
    this.mensaje = mensaje;
    this.name = new.target.name;
  }
}

/** The Actor may not do this. The caller that raises it logs it with `registrarDenegacion`. */
export class NoAutorizadoError extends ErrorDeDominio {
  constructor(mensaje: string = SIN_PERMISOS) {
    super("no_autorizado", mensaje);
  }
}

export class NoEncontradoError extends ErrorDeDominio {
  constructor(mensaje: string) {
    super("no_encontrado", mensaje);
  }
}

export class ValidacionError extends ErrorDeDominio {
  constructor(mensaje: string) {
    super("validacion", mensaje);
  }
}

/** The request is well-formed but the world says no — a duplicate, a race. */
export class ConflictoError extends ErrorDeDominio {
  constructor(mensaje: string) {
    super("conflicto", mensaje);
  }
}

// ── Mensajes ──────────────────────────────────────────────────────────────────
// They say what the boundary is and who can move it, rather than "forbidden".

export const SIN_PERMISOS =
  "No tenés permisos para hacer esto. Si necesitás hacerlo, pedíselo a quien te dio el acceso.";

export const SIN_AUTORIZACION =
  "Tu cuenta todavía no está autorizada para usar el sistema. " +
  "Pedile a un Asesor Nacional que te invite.";

export const CUENTA_DADA_DE_BAJA =
  "Tu acceso fue dado de baja. Si esto es un error, pedíselo a un Asesor Nacional.";

// ── La única traducción de error a respuesta ───────────────────────────────────

/**
 * Maps whatever a service call throws onto an `ActionResult`. Anything that is
 * not a domain error is a bug: logged in full, reported as a generic failure.
 */
export async function aResultado<T>(
  operacion: () => Promise<T>
): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await operacion() };
  } catch (error) {
    if (error instanceof ErrorDeDominio) {
      return { ok: false, error: error.mensaje, codigo: error.codigo };
    }

    console.error("[error-inesperado]", error);
    return {
      ok: false,
      error: "Algo falló al guardar. Probá de nuevo en un momento.",
    };
  }
}
