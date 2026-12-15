import { z } from "zod";
import { REGIONES, type Region } from "./territorio.schema";

// ── DTOs (what the UI receives) ───────────────────────────────────────────────
// A Diócesis/Localidad always arrives with its Provincia resolved.

/** A Provincia has no Región: the regions cut across provincial borders. */
export interface ProvinciaDTO {
  id: string;
  nombre: string;
  abreviatura: string;
  deBaja: boolean;
}

export interface DiocesisLocalidadDTO {
  id: string;
  nombre: string;
  deBaja: boolean;
  provincia: ProvinciaDTO;
  /** This Diócesis's own Región, not its Provincia's — see ProvinciaDTO. */
  region: Region;
}

/** What a territory is worth before you change it. */
export interface UsoTerritorio {
  peregrinas: number;
  misioneros: number;
}

// ── Inputs ────────────────────────────────────────────────────────────────────

const nombreTerritorio = z
  .string()
  .trim()
  .min(2, "El nombre debe tener al menos 2 caracteres.")
  .max(120, "El nombre no puede superar los 120 caracteres.");

export const regionSchema = z.enum(REGIONES as unknown as [Region, ...Region[]], {
  message: "Elegí una Región válida.",
});

/**
 * The territorial half of the shared filters, here because Misionero and
 * Peregrina both use it. A filter somebody chose, never the boundary: that is
 * `acotarALaDiocesis` (ADR 0018).
 */
export const filtrosTerritorialesSchema = z.object({
  diocesisLocalidadId: z.string().min(1).optional(),
  region: regionSchema.optional(),
});

export type FiltrosTerritoriales = z.infer<typeof filtrosTerritorialesSchema>;

export const crearProvinciaSchema = z.object({
  nombre: nombreTerritorio,
  abreviatura: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, "La abreviatura debe tener al menos 2 caracteres.")
    .max(4, "La abreviatura no puede superar los 4 caracteres.")
    .regex(/^[A-ZÑ]+$/, "La abreviatura solo puede tener letras."),
});

export const renombrarProvinciaSchema = z.object({
  id: z.string().min(1),
  nombre: nombreTerritorio,
});

export const crearDiocesisLocalidadSchema = z.object({
  nombre: nombreTerritorio,
  provinciaId: z.string().min(1, "Elegí una Provincia."),
  // Asked for: it does not follow from the Provincia.
  region: regionSchema,
});

export const editarDiocesisLocalidadSchema = z.object({
  id: z.string().min(1),
  nombre: nombreTerritorio,
  region: regionSchema,
});

export type CrearProvinciaInput = z.infer<typeof crearProvinciaSchema>;
export type RenombrarProvinciaInput = z.infer<typeof renombrarProvinciaSchema>;
export type CrearDiocesisLocalidadInput = z.infer<
  typeof crearDiocesisLocalidadSchema
>;
export type EditarDiocesisLocalidadInput = z.infer<
  typeof editarDiocesisLocalidadSchema
>;

// ── Result pattern ────────────────────────────────────────────────────────────

export type { ActionResult } from "@/lib/action-result";
