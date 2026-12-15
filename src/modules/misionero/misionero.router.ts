"use server";

import { getCurrentUser } from "@/lib/get-current-user";
import { MisioneroService } from "./misionero.service";
import { revalidatePath } from "next/cache";
import {
  addResumenAnualSchema,
  createMisioneroSchema,
  updateMisioneroSchema,
} from "./misionero.types";
import { filtrosDeMisioneroSchema } from "./misionero.types";
import type { ActionResult, MisioneroDTO } from "./misionero.types";
// The listado answers in Tenedores (ADR 0010); single-record actions in people.
import type { TenedorDTO } from "./matrimonio.types";
import { aResultado } from "@/lib/errors";
import { paginaSchema, type Pagina } from "@/lib/paginacion";

export async function getMisioneroByIdAction(id: string): Promise<MisioneroDTO> {
  const actor = await getCurrentUser();
  return MisioneroService.getById(actor, id);
}

/** The active Matrimonio a Misionero belongs to, for the edit screen. */
export async function getMatrimonioActivoDeMisioneroAction(
  id: string
): Promise<string | null> {
  const actor = await getCurrentUser();
  return MisioneroService.matrimonioActivo(actor, id);
}

export async function createMisioneroAction(
  input: unknown
): Promise<ActionResult<MisioneroDTO>> {
  const actor = await getCurrentUser();

  const parsed = createMisioneroSchema.safeParse(input);
  if (!parsed.success) return invalido(parsed.error);

  const result = await aResultado(() =>
    MisioneroService.create(actor, parsed.data)
  );

  if (result.ok) revalidatePath("/misionero");

  return result;
}

export async function updateMisioneroAction(
  id: string,
  input: unknown
): Promise<ActionResult<MisioneroDTO>> {
  const actor = await getCurrentUser();

  const parsed = updateMisioneroSchema.safeParse(input);
  if (!parsed.success) return invalido(parsed.error);

  const result = await aResultado(() =>
    MisioneroService.update(actor, id, parsed.data)
  );

  if (result.ok) {
    revalidatePath("/misionero");
    revalidatePath(`/misionero/${id}`);
  }

  return result;
}

export async function addResumenAnualAction(
  input: unknown
): Promise<ActionResult<MisioneroDTO>> {
  const actor = await getCurrentUser();

  const parsed = addResumenAnualSchema.safeParse(input);
  if (!parsed.success) return invalido(parsed.error);

  const result = await aResultado(() =>
    MisioneroService.addResumenAnual(actor, parsed.data)
  );

  if (result.ok) revalidatePath(`/misionero/${parsed.data.misioneroId}`);

  return result;
}

/** Gives a Misionero de baja. There is no delete: it would destroy the history. */
export async function darDeBajaMisioneroAction(
  id: string
): Promise<ActionResult<MisioneroDTO>> {
  const actor = await getCurrentUser();
  const result = await aResultado(() => MisioneroService.darDeBaja(actor, id));

  if (result.ok) {
    revalidatePath("/misionero");
    revalidatePath(`/misionero/${id}`);
  }

  return result;
}

export async function reactivarMisioneroAction(
  id: string
): Promise<ActionResult<MisioneroDTO>> {
  const actor = await getCurrentUser();
  const result = await aResultado(() => MisioneroService.reactivar(actor, id));

  if (result.ok) {
    revalidatePath("/misionero");
    revalidatePath(`/misionero/${id}`);
  }

  return result;
}

/** The listado's one read — territory filters plus the name search. */
export async function getMisionerosFiltradosAction(
  filtros: unknown
): Promise<TenedorDTO[]> {
  const actor = await getCurrentUser();
  const parsed = filtrosDeMisioneroSchema.parse(filtros ?? {});
  return MisioneroService.listFiltrados(actor, parsed);
}

/** The same read, one page at a time. */
export async function getMisionerosPaginadosAction(
  filtros: unknown,
  pagina: unknown
): Promise<Pagina<TenedorDTO>> {
  const actor = await getCurrentUser();
  const parsedFiltros = filtrosDeMisioneroSchema.parse(filtros ?? {});
  const parsedPagina = paginaSchema.parse(pagina ?? 1);
  return MisioneroService.listPagina(actor, parsedFiltros, parsedPagina);
}

/**
 * Users see one message at a time, and the first failing field is the one
 * their cursor is nearest.
 */
function invalido(error: { issues: { message: string }[] }): {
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
