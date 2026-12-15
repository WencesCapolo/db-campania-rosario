"use server";

import { getCurrentUser } from "@/lib/get-current-user";
import { revalidatePath } from "next/cache";
import { MatrimonioService } from "./matrimonio.service";
import {
  createMatrimonioSchema,
  updateMatrimonioSchema,
  type MatrimonioDTO,
} from "./matrimonio.types";
import type { ActionResult } from "./misionero.types";
import { aResultado } from "@/lib/errors";

/** Every write revalidates `/misionero` too: a couple is a row of that roster. */

export async function getMatrimonioByIdAction(
  id: string
): Promise<MatrimonioDTO> {
  const actor = await getCurrentUser();
  return MatrimonioService.get(actor, id);
}

export async function createMatrimonioAction(
  input: unknown
): Promise<ActionResult<MatrimonioDTO>> {
  const actor = await getCurrentUser();

  const parsed = createMatrimonioSchema.safeParse(input);
  if (!parsed.success) return invalido(parsed.error);

  const result = await aResultado(() =>
    MatrimonioService.create(actor, parsed.data)
  );

  if (result.ok) revalidatePath("/misionero");

  return result;
}

export async function updateMatrimonioAction(
  id: string,
  input: unknown
): Promise<ActionResult<MatrimonioDTO>> {
  const actor = await getCurrentUser();

  const parsed = updateMatrimonioSchema.safeParse(input);
  if (!parsed.success) return invalido(parsed.error);

  const result = await aResultado(() =>
    MatrimonioService.update(actor, id, parsed.data)
  );

  if (result.ok) {
    revalidatePath("/misionero");
    revalidatePath(`/matrimonio/${id}`);
  }

  return result;
}

/** Ends a Matrimonio. There is no delete: closed Asignaciones point here. */
export async function darDeBajaMatrimonioAction(
  id: string
): Promise<ActionResult<MatrimonioDTO>> {
  const actor = await getCurrentUser();
  const result = await aResultado(() => MatrimonioService.baja(actor, id));

  if (result.ok) {
    revalidatePath("/misionero");
    revalidatePath(`/matrimonio/${id}`);
  }

  return result;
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
