"use server";

import { invalido } from "@/lib/action-result";
import { getCurrentUser } from "@/lib/get-current-user";
import { revalidatePath } from "next/cache";
import { AsignacionService } from "./asignacion.service";
import {
  altaConEntrega,
  altaConEntregaSchema,
  type AltaConEntrega,
} from "./asignacion.alta";
import {
  asignarSchema,
  corregirSchema,
  devolverSchema,
  entregarSchema,
} from "./asignacion.types";
import type {
  ActionResult,
  AsignacionDTO,
  TenedorResueltoDTO,
  TenenciaDeTenedorDTO,
} from "./asignacion.types";
import { aResultado } from "@/lib/errors";
import { FILAS_POR_PAGINA } from "@/lib/paginacion";
import { z } from "zod";
import { MisioneroService } from "@/modules/misionero/misionero.service";
import { PeregrinaService } from "@/modules/peregrina/peregrina.service";
import {
  tenedorSchema,
  type TenedorDTO,
} from "@/modules/misionero/matrimonio.types";
import type { PeregrinaDTO } from "@/modules/peregrina/peregrina.types";

// Reads let the error reach the page's error boundary: a chain of custody
// somebody may not see must not render as "sin historial".

// ── Reads ─────────────────────────────────────────────────────────────────────

export async function getHistorialDePeregrinaAction(
  peregrinaId: string
): Promise<AsignacionDTO[]> {
  const actor = await getCurrentUser();
  return AsignacionService.historialDePeregrina(actor, peregrinaId);
}

export async function getHistorialDeMisioneroAction(
  misioneroId: string
): Promise<AsignacionDTO[]> {
  const actor = await getCurrentUser();
  return AsignacionService.historialDeMisionero(actor, misioneroId);
}

/** Los Tenedores con o sin alguna imagen a cargo; un Matrimonio es una fila (ADR 0010). */
export async function getTenedoresPorTenenciaAction(
  tenencia: "con" | "sin"
): Promise<TenedorResueltoDTO[]> {
  const actor = await getCurrentUser();
  return AsignacionService.listarTenedoresPorTenencia(actor, z.enum(["con", "sin"]).parse(tenencia));
}

/**
 * Qué imagen tiene cada Tenedor de una página. Tenedores enteros, porque los ids
 * de persona y de pareja son espacios distintos; topeado al tamaño de página.
 */
export async function getTenenciasDeTenedoresAction(
  tenedores: unknown
): Promise<TenenciaDeTenedorDTO[]> {
  const actor = await getCurrentUser();
  const parsed = tenedoresDeUnaPaginaSchema.parse(tenedores ?? []);
  return AsignacionService.tenenciasDeTenedores(actor, parsed);
}

const tenedoresDeUnaPaginaSchema = z
  .array(tenedorSchema)
  .max(FILAS_POR_PAGINA);

/** The two lists the stepped assignment flow needs, in one round trip. */
export async function getOpcionesParaAsignarAction(): Promise<{
  tenedores: TenedorDTO[];
  peregrinas: PeregrinaDTO[];
}> {
  const actor = await getCurrentUser();
  // Held images too, so the flow can hand one on instead of refusing. The
  // collapsed roster, not `listAll`: a married Misionero cannot receive one alone
  // (ADR 0010).
  const [tenedores, peregrinas] = await Promise.all([
    MisioneroService.listFiltrados(actor, {}),
    PeregrinaService.listParaEntregar(actor),
  ]);
  return { tenedores, peregrinas };
}

// ── Writes ────────────────────────────────────────────────────────────────────

/** Un Misionero o un Matrimonio nuevo, con la imagen que se lleva, en una transacción. */
export async function altaConEntregaAction(
  input: unknown
): Promise<ActionResult<AltaConEntrega>> {
  const actor = await getCurrentUser();

  const parsed = altaConEntregaSchema.safeParse(input);
  if (!parsed.success) return invalido(parsed.error);

  const result = await aResultado(() => altaConEntrega(actor, parsed.data));

  if (result.ok) {
    revalidatePath("/misionero");
    const { asignacion } = result.data;
    if (asignacion) revalidarTenencia(asignacion.peregrina.id, asignacion.tenedor);
  }

  return result;
}

export async function asignarAction(
  input: unknown
): Promise<ActionResult<AsignacionDTO>> {
  const actor = await getCurrentUser();

  const parsed = asignarSchema.safeParse(input);
  if (!parsed.success) return invalido(parsed.error);

  const result = await aResultado(() =>
    AsignacionService.asignar(actor, parsed.data)
  );

  if (result.ok) {
    revalidarTenencia(parsed.data.peregrinaId, result.data.tenedor);
  }

  return result;
}

export async function entregarAction(
  input: unknown
): Promise<ActionResult<{ cerrada: AsignacionDTO; abierta: AsignacionDTO }>> {
  const actor = await getCurrentUser();

  const parsed = entregarSchema.safeParse(input);
  if (!parsed.success) return invalido(parsed.error);

  const result = await aResultado(() =>
    AsignacionService.entregar(actor, parsed.data)
  );

  if (result.ok) {
    revalidarTenencia(parsed.data.peregrinaId, result.data.abierta.tenedor);
    // The outgoing Tenedor's own page changed too.
    revalidarTenedor(result.data.cerrada.tenedor);
  }

  return result;
}

export async function devolverAction(
  input: unknown
): Promise<ActionResult<AsignacionDTO>> {
  const actor = await getCurrentUser();

  const parsed = devolverSchema.safeParse(input);
  if (!parsed.success) return invalido(parsed.error);

  const result = await aResultado(() =>
    AsignacionService.devolver(actor, parsed.data)
  );

  if (result.ok) {
    revalidarTenencia(parsed.data.peregrinaId, result.data.tenedor);
  }

  return result;
}

export async function corregirAsignacionAction(
  input: unknown
): Promise<ActionResult<AsignacionDTO>> {
  const actor = await getCurrentUser();

  const parsed = corregirSchema.safeParse(input);
  if (!parsed.success) return invalido(parsed.error);

  const result = await aResultado(() =>
    AsignacionService.corregir(actor, parsed.data)
  );

  if (result.ok) {
    revalidarTenencia(result.data.peregrina.id, result.data.tenedor);
    // A correction can swap who a period names, and the one it no longer names
    // is not in the result. Corrections are rare, so every Tenedor's page goes.
    revalidatePath("/misionero", "layout");
    revalidatePath("/matrimonio", "layout");
  }

  return result;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Every surface that shows who has what, after a change of charge. */
function revalidarTenencia(
  peregrinaId: string,
  tenedor: TenedorResueltoDTO
): void {
  revalidatePath("/peregrina");
  revalidatePath(`/peregrina/${peregrinaId}`);
  revalidatePath(`/peregrina/${peregrinaId}/historial`);
  revalidatePath("/misionero");
  revalidarTenedor(tenedor);
}

/** La página del Tenedor y, para un Matrimonio, también las de los dos cónyuges. */
function revalidarTenedor(tenedor: TenedorResueltoDTO): void {
  if (tenedor.tipo === "persona") {
    revalidatePath(`/misionero/${tenedor.id}`);
    return;
  }
  revalidatePath(`/matrimonio/${tenedor.id}`);
  revalidatePath(`/misionero/${tenedor.matrimonio.misioneroA.id}`);
  revalidatePath(`/misionero/${tenedor.matrimonio.misioneroB.id}`);
}
