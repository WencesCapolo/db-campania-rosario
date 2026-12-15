import type { CodigoDeError } from "./errors";

/**
 * What a server action hands back to the UI. `codigo` tells a refusal from a
 * validation message; `aResultado` sets it for every typed domain error.
 */
export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; codigo?: CodigoDeError };
