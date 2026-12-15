import { z } from "zod";
import {
  centroTipoEnum,
  misioneroEstadoEnum,
  type CentroTipo,
} from "./misionero.schema";
import type { MisioneroEstado } from "./misionero.schema";
import {
  emailOpcional,
  telefonoOpcional,
  whatsappOpcional,
  type MisioneroDTO,
} from "./misionero.types";
import { fechaDeConsagracionSchema } from "@/lib/consagracion";

// ── El Tenedor ────────────────────────────────────────────────────────────────

/**
 * Whoever a Peregrina is in the charge of: one Misionero, or one Matrimonio — a
 * union type and **not** a `tenedor` table (ADR 0010).
 */
export type Tenedor =
  | { tipo: "persona"; id: string }
  | { tipo: "matrimonio"; id: string };

export type TipoDeTenedor = Tenedor["tipo"];

export const tenedorSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("persona"), id: z.string().min(1) }),
  z.object({ tipo: z.literal("matrimonio"), id: z.string().min(1) }),
]);

/**
 * The option value for a Tenedor, and its inverse. `tenedorDesdeValor` returns
 * null on a malformed string; the refusal belongs to `tenedorSchema`.
 */
export function valorDeTenedor(t: Tenedor): string {
  return `${t.tipo}:${t.id}`;
}

export function tenedorDesdeValor(valor: string): Tenedor | null {
  const corte = valor.indexOf(":");
  if (corte < 1) return null;
  const tipo = valor.slice(0, corte);
  const id = valor.slice(corte + 1);
  if (!id) return null;
  if (tipo === "persona" || tipo === "matrimonio") return { tipo, id };
  return null;
}

// ── DTO ───────────────────────────────────────────────────────────────────────

/** A Matrimonio as a screen receives it; its territory is spouse A's, flattened. */
export interface MatrimonioDTO {
  id: string;
  misioneroA: MisioneroDTO;
  misioneroB: MisioneroDTO;
  estado: MisioneroEstado;
  // No teléfono on the couple: each spouse carries their own.
  centroTipo: CentroTipo | null;
  centroNombre: string | null;
  /** The Matrimonio has ended — a separation, or a death. */
  deBaja: boolean;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
}

/** One row of the listado; `etiqueta` is computed by `lib/formato.ts`, never stored. */
export type TenedorDTO =
  | { tipo: "persona"; persona: MisioneroDTO }
  | { tipo: "matrimonio"; matrimonio: MatrimonioDTO };

/** A couple's territory is spouse A's (ADR 0010). */
export function diocesisDeTenedor(t: TenedorDTO): string {
  return t.tipo === "persona"
    ? t.persona.diocesisLocalidad.id
    : t.matrimonio.misioneroA.diocesisLocalidad.id;
}

// ── Inputs ────────────────────────────────────────────────────────────────────

const nombrePersona = (campo: string) =>
  z
    .string()
    .trim()
    .min(1, `El ${campo} es obligatorio.`)
    .max(120, `El ${campo} no puede superar los 120 caracteres.`);

/**
 * Both spouses, in one submit. The territory and the Centro appear once; the
 * teléfono, the email and the Fecha de consagración are per spouse.
 */
export const createMatrimonioSchema = z.object({
  nombreA: nombrePersona("nombre"),
  apellidoA: nombrePersona("apellido"),
  telefonoA: telefonoOpcional,
  whatsappA: whatsappOpcional,
  emailA: emailOpcional,
  fechaConsagracionA: fechaDeConsagracionSchema,

  nombreB: nombrePersona("nombre"),
  apellidoB: nombrePersona("apellido"),
  telefonoB: telefonoOpcional,
  whatsappB: whatsappOpcional,
  emailB: emailOpcional,
  fechaConsagracionB: fechaDeConsagracionSchema,

  diocesisLocalidadId: z.string().min(1, "Elegí una Diócesis/Localidad."),
  centroTipo: z.enum(centroTipoEnum.enumValues).nullish(),
  centroNombre: z.string().trim().max(200).nullish(),
});

export type CreateMatrimonioInput = z.infer<typeof createMatrimonioSchema>;

/**
 * Derived from `createMatrimonioSchema`, so every entry rule applies to an edit,
 * plus `estado`. No `bajaAt`: ending a Matrimonio is `baja`.
 */
export const updateMatrimonioSchema = createMatrimonioSchema.partial().extend({
  estado: z.enum(misioneroEstadoEnum.enumValues).optional(),
});

export type UpdateMatrimonioInput = z.infer<typeof updateMatrimonioSchema>;
