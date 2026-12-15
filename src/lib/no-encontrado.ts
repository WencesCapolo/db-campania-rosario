import { notFound } from "next/navigation";
import { NoEncontradoError } from "./errors";

/**
 * La lectura de una ficha, con «no existe» convertido en la página 404: una
 * imagen borrada o un enlace viejo no es un fallo de la app. Cualquier otro
 * error sigue al error boundary.
 */
export async function oNoEncontrado<T>(lectura: Promise<T>): Promise<T> {
  try {
    return await lectura;
  } catch (error) {
    if (error instanceof NoEncontradoError) notFound();
    throw error;
  }
}
