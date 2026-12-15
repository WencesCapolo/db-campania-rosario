"use client";

import { useCallback, useState } from "react";
import type { z } from "zod";

/**
 * Validación al salir del campo (ADR 0008): on blur, never on keystroke; typing
 * clears a message rather than creating one; and the judge is the same Zod
 * schema the router parses, so client and server never disagree.
 *
 * The value arrives already converted to what the schema expects (an empty
 * field may mean null, not ""), by the same expression the submit path uses.
 */

type Errores<T> = Partial<Record<keyof T & string, string>>;

export interface ValidacionAlSalir<T> {
  /** The message for a field, or `undefined` — what `Campo` takes as `error`. */
  error: (campo: keyof T & string) => string | undefined;
  /** Validate one field, at the moment it is left. */
  alSalir: (campo: keyof T & string, valor: unknown) => void;
  /** Drop a field's message, because its value has changed under it. */
  alEscribir: (campo: keyof T & string) => void;
  /**
   * A message the form produced itself, for a rule about the shape of the typed
   * input rather than about the domain, which stays in the schema.
   */
  marcar: (campo: keyof T & string, mensaje: string) => void;
  /** Everything valid so far — false while any message is on screen. */
  hayErrores: boolean;
  /** After a successful save, so "Guardar y agregar otra" starts clean. */
  limpiar: () => void;
}

export function useValidacionAlSalir<
  Shape extends z.ZodRawShape,
  T = z.infer<z.ZodObject<Shape>>,
>(schema: z.ZodObject<Shape>): ValidacionAlSalir<T> {
  const [errores, setErrores] = useState<Errores<T>>({});

  const alSalir = useCallback(
    (campo: keyof T & string, valor: unknown) => {
      const mensaje = mensajeDelCampo(schema, campo, valor);
      setErrores((previos) => ({ ...previos, [campo]: mensaje }));
    },
    [schema]
  );

  const alEscribir = useCallback((campo: keyof T & string) => {
    setErrores((previos) =>
      previos[campo] === undefined ? previos : { ...previos, [campo]: undefined }
    );
  }, []);

  const marcar = useCallback((campo: keyof T & string, mensaje: string) => {
    setErrores((previos) => ({ ...previos, [campo]: mensaje }));
  }, []);

  const error = useCallback(
    (campo: keyof T & string) => errores[campo],
    [errores]
  );

  const limpiar = useCallback(() => setErrores({}), []);

  return {
    error,
    alSalir,
    alEscribir,
    marcar,
    hayErrores: Object.values(errores).some((m) => m !== undefined),
    limpiar,
  };
}

/**
 * One field against its own rule. A field the schema does not describe passes
 * rather than crashing the form on blur; the router still parses the object.
 */
function mensajeDelCampo(
  schema: z.ZodObject<z.ZodRawShape>,
  campo: string,
  valor: unknown
): string | undefined {
  // `shape` is typed as Zod's internal `$ZodType`, without `safeParse`; this is
  // the public type it already is at runtime.
  const regla = schema.shape[campo] as z.ZodType | undefined;
  if (!regla) return undefined;

  const resultado = regla.safeParse(valor);
  if (resultado.success) return undefined;

  return resultado.error.issues[0]?.message ?? "Ese valor no es válido.";
}
