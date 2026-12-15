import { z } from "zod";
import {
  tenedorSchema,
  type Tenedor,
} from "@/modules/misionero/matrimonio.types";
import type { TenedorResueltoDTO } from "@/lib/tenedor";

// ── DTOs (what the UI receives) ───────────────────────────────────────────────

/**
 * The account that registered a period of charge — shared by a whole
 * Diócesis/Localidad (ADR 0022), so copy must not imply individual accountability.
 */
export interface RegistroDTO {
  usuarioId: string;
}

/** Re-exported, not redefined: `peregrina.tenenciaActual` answers with the same shape. */
export type { TenedorResueltoDTO, PersonaDeTenedorDTO } from "@/lib/tenedor";

/** The Peregrina side, resolved to its Identificación. */
export interface PeregrinaDeAsignacionDTO {
  id: string;
  identificacion: string;
}

/**
 * Qué imagen tiene un Tenedor ahora mismo. La clave es el `Tenedor` entero: los
 * ids de persona y de pareja son espacios distintos (ADR 0010).
 */
export interface TenenciaDeTenedorDTO {
  tenedor: Tenedor;
  /** Las que tiene abiertas, ordenadas por Identificación. */
  peregrinas: { id: string; identificacion: string }[];
}

export interface AsignacionDTO {
  id: string;
  peregrina: PeregrinaDeAsignacionDTO;
  /** Quién tuvo la imagen en este período: un Misionero, o un Matrimonio. */
  tenedor: TenedorResueltoDTO;

  abiertaAt: Date;
  /** Null means open: this Tenedor has the image right now. */
  cerradaAt: Date | null;
  abierta: boolean;

  /** Whole days from opening to closing, or to now while open. The interval, not a verdict. */
  diasEnCargo: number;

  registradaPor: RegistroDTO;
  cerradaPor: RegistroDTO | null;

  notaApertura: string | null;
  notaCierre: string | null;

  /** Set when the record was corrected, so the correction is itself visible. */
  corregidaAt: Date | null;
  corregidaPor: RegistroDTO | null;

  createdAt: Date;
  updatedAt: Date;
}

// ── Inputs ────────────────────────────────────────────────────────────────────

const nota = z
  .string()
  .trim()
  .max(500, "La nota no puede superar los 500 caracteres.")
  .nullish();

const id = (que: string) => z.string().min(1, `Elegí ${que}.`);

/** El mismo esquema que arma la opción del picker, así pantalla y router no discrepan. */
const tenedor = tenedorSchema;

/** Give a Peregrina that nobody currently has to a Tenedor. */
export const asignarSchema = z.object({
  peregrinaId: id("una Peregrina"),
  tenedor,
  nota,
});

/**
 * Hand an image on: close the open Asignación and open another, in one
 * transaction. Not `asignar`, which refuses an image somebody already has.
 */
export const entregarSchema = z.object({
  peregrinaId: id("una Peregrina"),
  /** Quién la recibe: el nuevo Misionero, o el nuevo Matrimonio. */
  tenedor,
  /** Context for the period that ends. */
  notaCierre: nota,
  /** Context for the period that begins. */
  nota,
});

/** The image came back. No Tenedor: it closes *the* open period, whoever's it is. */
export const devolverSchema = z.object({
  peregrinaId: id("una Peregrina"),
  notaCierre: nota,
});

/** Correct a mistaken Asignación: an edit, never a deletion. */
export const corregirSchema = z
  .object({
    asignacionId: z.string().min(1),
    /** Corregir quién la tuvo: la persona equivocada, o el Matrimonio entero. */
    tenedor: tenedorSchema.optional(),
    abiertaAt: z.coerce.date().optional(),
    cerradaAt: z.coerce.date().optional(),
    notaApertura: nota,
    notaCierre: nota,
  })
  .refine(
    (v) =>
      v.tenedor !== undefined ||
      v.abiertaAt !== undefined ||
      v.cerradaAt !== undefined ||
      v.notaApertura !== undefined ||
      v.notaCierre !== undefined,
    { message: "No hay nada que corregir." }
  );

export type AsignarInput = z.infer<typeof asignarSchema>;
export type EntregarInput = z.infer<typeof entregarSchema>;
export type DevolverInput = z.infer<typeof devolverSchema>;
export type CorregirInput = z.infer<typeof corregirSchema>;

// ── Result pattern ────────────────────────────────────────────────────────────

export type { ActionResult } from "@/lib/action-result";
