import { z } from "zod";

/**
 * Paginación — one definition, every listado, with the page in the address
 * (ADR 0008). Offset rather than cursor, so "página 3 de 7" can be said and
 * jumped to; a Diócesis has hundreds of images, not millions.
 */

/** The same for every listado, and already a long scroll on a phone. */
export const FILAS_POR_PAGINA = 20;

/** The address's name for it, so no screen invents a second one. */
export const CLAVE_DE_PAGINA = "pagina";

/** A page of rows; `total` comes from an aggregate query, never `filas.length`. */
export interface Pagina<T> {
  filas: T[];
  total: number;
  /** Which page these rows are, already clamped to something that exists. */
  pagina: number;
  paginas: number;
  porPagina: number;
}

/** Strict, for the router boundary. */
export const paginaSchema = z.number().int().min(1);

/**
 * The page as it arrives from the address, leniently: a bad value is page 1. A
 * page past the end is clamped by the service, which knows how many there are.
 */
export function paginaDesdeParams(
  params: Record<string, string | string[] | undefined>,
): number {
  const valor = params[CLAVE_DE_PAGINA];
  const texto = (Array.isArray(valor) ? valor[0] : valor)?.trim();
  if (!texto) return 1;

  const numero = Number(texto);
  return Number.isInteger(numero) && numero >= 1 ? numero : 1;
}

/** `limit`/`offset` for a page, in the shape a repository takes them. */
export function rango(
  pagina: number,
  porPagina: number = FILAS_POR_PAGINA,
): { limit: number; offset: number } {
  return { limit: porPagina, offset: (pagina - 1) * porPagina };
}

/** How many pages a total makes — at least one, so an empty listado is "página 1 de 1". */
export function cantidadDePaginas(
  total: number,
  porPagina: number = FILAS_POR_PAGINA,
): number {
  return Math.max(1, Math.ceil(total / porPagina));
}

/**
 * The page somebody actually gets: page nine of three is clamped to three, since
 * an empty list would falsely read as "there is nothing here".
 */
export function paginaExistente(pagina: number, paginas: number): number {
  if (!Number.isFinite(pagina)) return 1;
  return Math.min(Math.max(1, Math.trunc(pagina)), paginas);
}

export function armarPagina<T>(
  filas: T[],
  total: number,
  pagina: number,
  porPagina: number = FILAS_POR_PAGINA,
): Pagina<T> {
  return {
    filas,
    total,
    pagina,
    paginas: cantidadDePaginas(total, porPagina),
    porPagina,
  };
}
