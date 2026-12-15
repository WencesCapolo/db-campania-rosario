"use server";

import { getCurrentUser } from "@/lib/get-current-user";
import { PeregrinaService } from "./peregrina.service";
import { revalidatePath } from "next/cache";
import {
  createPeregrinaSchema,
  updatePeregrinaSchema,
  filtrosDeInventarioSchema,
  numeroDeCodigoSchema,
} from "./peregrina.types";
import type { ActionResult, PeregrinaDTO } from "./peregrina.types";
import { aResultado } from "@/lib/errors";
import { paginaSchema, type Pagina } from "@/lib/paginacion";

/**
 * Reads let the error through to the page's error boundary: a refusal rendered
 * as "no hay Peregrinas" is a lie.
 */

export async function getPeregrinasParaEntregarAction(): Promise<PeregrinaDTO[]> {
  const actor = await getCurrentUser();
  return PeregrinaService.listParaEntregar(actor);
}

export async function getPeregrinaByIdAction(id: string): Promise<PeregrinaDTO> {
  const actor = await getCurrentUser();
  return PeregrinaService.getById(actor, id);
}

/** One page of the listado. A page past the end is clamped by the service. */
export async function getPeregrinasPaginadasAction(
  filtros: unknown,
  pagina: unknown
): Promise<Pagina<PeregrinaDTO>> {
  const actor = await getCurrentUser();
  const parsedFiltros = filtrosDeInventarioSchema.parse(filtros ?? {});
  const parsedPagina = paginaSchema.parse(pagina ?? 1);
  return PeregrinaService.listPagina(actor, parsedFiltros, parsedPagina);
}

/** Las imágenes que nadie tiene ahora mismo; una que está en otra casa es `entregar`. */
export async function getPeregrinasDisponiblesAction(): Promise<PeregrinaDTO[]> {
  const actor = await getCurrentUser();
  return PeregrinaService.listDisponibles(actor);
}

export async function createPeregrinaAction(
  input: unknown
): Promise<ActionResult<PeregrinaDTO>> {
  const actor = await getCurrentUser();

  const parsed = createPeregrinaSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Datos inválidos.",
      codigo: "validacion",
    };
  }

  const result = await aResultado(() =>
    PeregrinaService.create(actor, parsed.data)
  );

  if (result.ok) revalidatePath("/peregrina");

  return result;
}

export async function updatePeregrinaAction(
  id: string,
  input: unknown
): Promise<ActionResult<PeregrinaDTO>> {
  const actor = await getCurrentUser();

  const parsed = updatePeregrinaSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Datos inválidos.",
      codigo: "validacion",
    };
  }

  const result = await aResultado(() =>
    PeregrinaService.update(actor, id, parsed.data)
  );

  if (result.ok) {
    revalidatePath("/peregrina");
    revalidatePath(`/peregrina/${id}`);
  }

  return result;
}

/** Borra a Peregrina and its whole historial (ADR 0014); the dialog warned. */
export async function borrarPeregrinaAction(
  id: string
): Promise<ActionResult<null>> {
  const actor = await getCurrentUser();
  const result = await aResultado(async () => {
    await PeregrinaService.borrar(actor, id);
    return null;
  });

  if (result.ok) revalidatePath("/peregrina");

  return result;
}

/**
 * Gives a Código to an image registered by its Numeración anterior — ADR 0012.
 * With a número, the Código is made from it (ADR 0013); without, the next free
 * one is taken.
 */
export async function generarCodigoAction(
  id: string,
  numero?: unknown
): Promise<ActionResult<PeregrinaDTO>> {
  const actor = await getCurrentUser();

  const parsed = numeroDeCodigoSchema.optional().safeParse(numero);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Número inválido.",
      codigo: "validacion",
    };
  }

  const result = await aResultado(() =>
    PeregrinaService.generarCodigo(actor, id, parsed.data)
  );

  if (result.ok) {
    revalidatePath("/peregrina");
    revalidatePath(`/peregrina/${id}`);
  }

  return result;
}
