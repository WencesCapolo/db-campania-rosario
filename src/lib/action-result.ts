import type { CodigoDeError } from "./errors";

/**
 * What a server action hands back to the UI. `codigo` tells a refusal from a
 * validation message; `aResultado` sets it for every typed domain error.
 */
export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; codigo?: CodigoDeError };

/** The failure for input that did not parse: the first message, nearest the cursor. */
export function invalido(error: { issues: { message: string }[] }): {
  ok: false;
  error: string;
  codigo: "validacion";
} {
  return {
    ok: false,
    error: error.issues[0]?.message ?? "Datos inválidos.",
    codigo: "validacion",
  };
}
