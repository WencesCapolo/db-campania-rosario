import { z } from "zod";
import {
  centroTipoEnum,
  misioneroEstadoEnum,
  type MisioneroEstado,
  type CentroTipo,
} from "./misionero.schema";
import type { Region } from "@/modules/territorio/territorio.schema";
import {
  filtrosTerritorialesSchema,
  type DiocesisLocalidadDTO,
} from "@/modules/territorio/territorio.types";
import { fechaDeConsagracionSchema } from "@/lib/consagracion";

// ── Labels ────────────────────────────────────────────────────────────────────

/** A total `Record`, so a `centroTipoEnum` value without a label fails the typecheck. */
export const CENTRO_LABELS: Record<CentroTipo, string> = {
  santuario: "Santuario",
  ermita: "Ermita",
  parroquia: "Parroquia",
};

export const CENTRO_TIPOS: readonly CentroTipo[] = centroTipoEnum.enumValues;

export const OPCIONES_DE_CENTRO = CENTRO_TIPOS.map((t) => ({
  valor: t,
  etiqueta: CENTRO_LABELS[t],
}));

// ── DTO (what the UI receives) ────────────────────────────────────────────────

export interface MisioneroDTO {
  id: string;
  nombre: string;
  apellido: string;
  telefono: string | null;
  whatsapp: string | null;
  email: string | null;
  estado: MisioneroEstado;
  diocesisLocalidad: DiocesisLocalidadDTO;
  provincia: string;
  region: Region;
  /** Given de baja: out of every list by default, still named in history. */
  deBaja: boolean;
  centroTipo: CentroTipo | null;
  centroNombre: string | null;
  /** `AAAA-MM-DD`, or null when nobody recorded it — ADR 0013. */
  fechaConsagracion: string | null;
  /** { [year: string]: string } */
  resumenesAnuales: Record<string, string>;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
}

// ── Inputs ────────────────────────────────────────────────────────────────────

/** A factory, so each half of the name has its own message under its own field. */
export const nombrePersona = (campo: string) =>
  z
    .string()
    .trim()
    .min(1, `El ${campo} es obligatorio.`)
    .max(120, `El ${campo} no puede superar los 120 caracteres.`);

export const telefonoOpcional = z
  .string()
  .trim()
  .max(40, "El teléfono no puede superar los 40 caracteres.")
  .nullish();

/** Aparte del teléfono: a veces es otro número. */
export const whatsappOpcional = z
  .string()
  .trim()
  .max(40, "El WhatsApp no puede superar los 40 caracteres.")
  .nullish();

/** Optional and normalised like the Invitación's; an empty box arrives as null. */
export const emailOpcional = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Escribí un email válido."))
  .nullish();

export const createMisioneroSchema = z.object({
  nombre: nombrePersona("nombre"),
  apellido: nombrePersona("apellido"),
  telefono: telefonoOpcional,
  whatsapp: whatsappOpcional,
  email: emailOpcional,
  diocesisLocalidadId: z.string().min(1, "Elegí una Diócesis/Localidad."),
  centroTipo: z.enum(centroTipoEnum.enumValues).nullish(),
  centroNombre: z.string().trim().max(200).nullish(),
  fechaConsagracion: fechaDeConsagracionSchema,
});

export const updateMisioneroSchema = z.object({
  nombre: nombrePersona("nombre").optional(),
  apellido: nombrePersona("apellido").optional(),
  telefono: telefonoOpcional,
  whatsapp: whatsappOpcional,
  email: emailOpcional,
  estado: z.enum(misioneroEstadoEnum.enumValues).optional(),
  diocesisLocalidadId: z.string().min(1, "Elegí una Diócesis/Localidad.").optional(),
  centroTipo: z.enum(centroTipoEnum.enumValues).nullish(),
  centroNombre: z.string().trim().max(200).nullish(),
  fechaConsagracion: fechaDeConsagracionSchema,
  // No `peregrinaId`: charge changes only through `AsignacionService`.
});

export const addResumenAnualSchema = z.object({
  misioneroId: z.string().min(1),
  year: z.number().int().min(2000, "Año inválido."),
  resumen: z.string().trim().min(1, "El resumen no puede estar vacío."),
});

// ── Filtros ───────────────────────────────────────────────────────────────────

/**
 * Where they are, and their name. Estado, Modalidad and Tipo are an image's,
 * so they are absent.
 */
export const filtrosDeMisioneroSchema = filtrosTerritorialesSchema.extend({
  q: z.string().trim().min(1).max(80).optional(),
  /** Con o sin alguna imagen a cargo ahora. */
  imagen: z.enum(["con", "sin"]).optional(),
});

export type FiltrosDeMisionero = z.infer<typeof filtrosDeMisioneroSchema>;

export type CreateMisioneroInput = z.infer<typeof createMisioneroSchema>;
export type UpdateMisioneroInput = z.infer<typeof updateMisioneroSchema>;
export type AddResumenAnualInput = z.infer<typeof addResumenAnualSchema>;

// ── Result pattern ────────────────────────────────────────────────────────────

export type { ActionResult } from "@/lib/action-result";
