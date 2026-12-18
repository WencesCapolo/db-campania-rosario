import { z } from "zod";
import {
  peregrinaTipoEnum,
  peregrinaEstadoEnum,
  modalidadEnum,
  type PeregrinaEstado,
  type PeregrinaTipo,
  type Modalidad,
} from "./peregrina.schema";
import type { Region } from "@/modules/territorio/territorio.schema";
import type { TenedorResueltoDTO } from "@/lib/tenedor";
import {
  filtrosTerritorialesSchema,
  type DiocesisLocalidadDTO,
} from "@/modules/territorio/territorio.types";
import { fechaDeConsagracionSchema } from "@/lib/consagracion";

// ── Estados ───────────────────────────────────────────────────────────────────

/** The Estados a Usuario may choose. `inactiva` is readable, never entered. */
export const ESTADOS_SELECCIONABLES = [
  "activa",
  "en_reparacion",
  "extraviada",
] as const satisfies readonly PeregrinaEstado[];

/** Spanish labels, including for the legacy value, because it still renders. */
export const ESTADO_LABELS: Record<PeregrinaEstado, string> = {
  activa: "Activa",
  en_reparacion: "En reparación",
  extraviada: "Extraviada",
  inactiva: "Inactiva (en desuso)",
};

// ── Modalidades ───────────────────────────────────────────────────────────────

/** A `Record`, so a Modalidad added to the enum without a name is a type error. */
export const MODALIDAD_LABELS: Record<Modalidad, string> = {
  MIS: "Misioneritos",
  FAM: "Familias",
  MAT: "Matrimonios",
  TRA: "Trabajo",
  RIE: "Niños y Bebés en riesgo",
  DUL: "Dulce Espera (niños por nacer)",
  JOV: "Jóvenes",
  NVI: "No Videntes",
  SAL: "De la Salud",
  SER: "Serenidad y Confianza",
  TAX: "Taxistas",
  HPR: "Hijo Pródigo",
  CEN: "Cenáculo",
  SOR: "Sordos",
  SAC: "María Madre y Reina de los Sacerdotes",
  VOC: "Vocaciones",
};

/** Ordered for a picker: the Campaña's own order, not alphabetical. */
export const MODALIDADES: readonly Modalidad[] = modalidadEnum.enumValues;

export const TIPO_LABELS: Record<PeregrinaTipo, string> = {
  peregrina: "Peregrina",
  auxiliar: "Auxiliar",
};

// ── DTO (what the UI receives) ────────────────────────────────────────────────

/** Who has the image right now: one Misionero or one Matrimonio (ADR 0010). */
export type { TenedorResueltoDTO, PersonaDeTenedorDTO } from "@/lib/tenedor";

export interface PeregrinaDTO {
  id: string;
  /** Its Código if it has one, its Numeración anterior if not (ADR 0012). */
  identificacion: string;
  /** Null while the image only carries what was written on it before. */
  codigo: string | null;
  /** Kept after the image gets a Código, so an old list still finds it. */
  numeracionAnterior: string | null;
  /** The número inside the Código, or null when there is no Código. */
  codigoNum: number | null;
  /** `AAAA-MM-DD`, or null when nobody recorded it — ADR 0013. */
  fechaConsagracion: string | null;
  tipo: PeregrinaTipo;
  estado: PeregrinaEstado;
  modalidad: Modalidad;
  diocesisLocalidad: DiocesisLocalidadDTO;
  provincia: string;
  region: Region;
  /** The open Asignación's Tenedor, or null when nobody has it — *libre*. */
  tenenciaActual: TenedorResueltoDTO | null;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * The TypeScript twin of `IDENTIFICACION`. Throws rather than returning a blank:
 * the check `peregrina_tiene_identificacion` makes the case unreachable.
 */
export function identificacionDe(p: {
  codigo: string | null;
  numeracionAnterior: string | null;
}): string {
  const identificacion = p.codigo ?? p.numeracionAnterior;
  if (identificacion === null) {
    throw new Error("Una Peregrina sin Código ni Numeración anterior.");
  }
  return identificacion;
}

/** ADR 0019. */
const CIFRAS_DEL_NUMERO = 5;

/** `[Provincia Modalidad Número]`, e.g. "CBA JOV 00001" — shared by the alta and a planilla. */
export function componerCodigo(
  abreviatura: string,
  modalidad: Modalidad,
  num: number
): string {
  return `${abreviatura} ${modalidad} ${String(num).padStart(CIFRAS_DEL_NUMERO, "0")}`;
}

/**
 * «cba jov 12», «CBA JOV 0012» — four digits, as painted on images labelled
 * before ADR 0019 — and «CBA JOV 00012» are the same Código. Anything without
 * that shape is only trimmed and upper-cased.
 */
export function normalizarCodigo(texto: string): string {
  const t = texto.trim().toUpperCase().replace(/\s+/g, " ");
  const m = /^([A-Z]{2,4}) ?([A-Z]{3}) ?0*(\d{1,5})$/.exec(t);
  return m ? `${m[1]} ${m[2]} ${m[3]!.padStart(CIFRAS_DEL_NUMERO, "0")}` : t;
}

// ── Inputs ────────────────────────────────────────────────────────────────────

/** Lo que una imagen ya tenía escrito, tal como se lee, sin formato (ADR 0012). */
export const numeracionAnteriorSchema = z
  .string()
  .trim()
  .min(1, "Escribí la numeración que tiene la imagen.")
  .max(40, "La numeración puede tener hasta 40 caracteres.");

/**
 * The número of a Código, typed by hand (ADR 0013); five digits, so it stops at
 * 99999 (ADR 0019). Whether the Código is taken only the service can know.
 */
export const numeroDeCodigoSchema = z
  .number({ message: "El número tiene que ser un número entero." })
  .int("El número tiene que ser un número entero.")
  .min(1, "El número tiene que ser 1 o más.")
  .max(99999, "El número puede tener hasta cinco cifras.");

/**
 * With `numero`, the Código is made from it; with only `numeracionAnterior`, no
 * Código is made (ADR 0012); with neither, the next free número is taken.
 */
export const createPeregrinaSchema = z.object({
  numeracionAnterior: numeracionAnteriorSchema.optional(),
  numero: numeroDeCodigoSchema.optional(),
  fechaConsagracion: fechaDeConsagracionSchema,
  tipo: z.enum(peregrinaTipoEnum.enumValues, {
    message: "Elegí un Tipo válido.",
  }),
  modalidad: z.enum(modalidadEnum.enumValues, {
    message: "Elegí una Modalidad válida.",
  }),
  diocesisLocalidadId: z.string().min(1, "Elegí una Diócesis/Localidad."),
});

/**
 * Everything but who has it. Null removes `numero` or `numeracionAnterior`; a
 * Código is recomposed only when `numero` changes (ADR 0013).
 */
export const updatePeregrinaSchema = z.object({
  tipo: z.enum(peregrinaTipoEnum.enumValues).optional(),
  // Seleccionables, not the full enum: `inactiva` is readable and unwritable.
  estado: z
    .enum(ESTADOS_SELECCIONABLES, { message: "Elegí un Estado válido." })
    .optional(),
  modalidad: z.enum(modalidadEnum.enumValues).optional(),
  diocesisLocalidadId: z.string().min(1, "Elegí una Diócesis/Localidad.").optional(),
  numero: numeroDeCodigoSchema.nullable().optional(),
  numeracionAnterior: numeracionAnteriorSchema.nullable().optional(),
  fechaConsagracion: fechaDeConsagracionSchema,
});

export type CreatePeregrinaInput = z.infer<typeof createPeregrinaSchema>;
export type UpdatePeregrinaInput = z.infer<typeof updatePeregrinaSchema>;

// ── Filtros ───────────────────────────────────────────────────────────────────
// One definition, shared by the tablero and by the listados.

/**
 * Whether an image is in somebody's charge right now — not "nunca se asignó",
 * which is an anti-join in `AsignacionRepository`.
 */
export const TENENCIAS = ["libre", "asignada"] as const;
export type Tenencia = (typeof TENENCIAS)[number];

export const TENENCIA_LABELS: Record<Tenencia, string> = {
  libre: "En custodia de la Campaña",
  asignada: "En manos de un Misionero",
};

/**
 * Absent means "no restriction". Estado takes the full enum, so a record still
 * carrying `inactiva` stays reachable.
 */
export const filtrosDeInventarioSchema = filtrosTerritorialesSchema.extend({
  /** The Código or the Numeración anterior — either one finds the image. */
  identificacion: z.string().trim().min(1).max(40).optional(),
  /** El nombre de quien la tiene *ahora*, tipeado; quién la tuvo vive en Asignación. */
  misionero: z.string().trim().min(1).max(80).optional(),
  estado: z.enum(peregrinaEstadoEnum.enumValues).optional(),
  modalidad: z.enum(modalidadEnum.enumValues).optional(),
  tipo: z.enum(peregrinaTipoEnum.enumValues).optional(),
  tenencia: z.enum(TENENCIAS).optional(),
});

export type FiltrosDeInventario = z.infer<typeof filtrosDeInventarioSchema>;

/** The address's names for the filters — one list, so no screen invents a key. */
export const CLAVES_DE_FILTRO = [
  "identificacion",
  "misionero",
  "estado",
  "modalidad",
  "tipo",
  "diocesisLocalidadId",
  "region",
  "tenencia",
] as const satisfies readonly (keyof FiltrosDeInventario)[];

/**
 * Lenient: a value outside its enum is a typo and is dropped. The strict schema
 * still runs at the router boundary.
 */
export function filtrosDesdeParams(
  params: Record<string, string | string[] | undefined>,
): FiltrosDeInventario {
  const primero = (clave: string): string | undefined => {
    const valor = params[clave];
    const texto = (Array.isArray(valor) ? valor[0] : valor)?.trim();
    return texto ? texto : undefined;
  };

  const candidato: Record<string, string | undefined> = {};
  for (const clave of CLAVES_DE_FILTRO) candidato[clave] = primero(clave);

  // A territory is kept even when the rest of the shape is rejected: a typo
  // elsewhere should not silently widen a Diócesis's figures to the country.
  const territorio = candidato.diocesisLocalidadId;
  const parsed = filtrosDeInventarioSchema.safeParse(candidato);
  if (parsed.success) return limpiar(parsed.data);

  const uno = <T>(clave: keyof FiltrosDeInventario, esquema: z.ZodType<T>) => {
    const r = esquema.safeParse(candidato[clave]);
    return r.success ? r.data : undefined;
  };

  return limpiar({
    identificacion: uno(
      "identificacion",
      filtrosDeInventarioSchema.shape.identificacion,
    ),
    misionero: uno("misionero", filtrosDeInventarioSchema.shape.misionero),
    estado: uno("estado", filtrosDeInventarioSchema.shape.estado),
    modalidad: uno("modalidad", filtrosDeInventarioSchema.shape.modalidad),
    tipo: uno("tipo", filtrosDeInventarioSchema.shape.tipo),
    diocesisLocalidadId: territorio,
    region: uno("region", filtrosDeInventarioSchema.shape.region),
    tenencia: uno("tenencia", filtrosDeInventarioSchema.shape.tenencia),
  });
}

/** Drops the absent keys, so two equivalent filter sets compare equal. */
function limpiar(filtros: FiltrosDeInventario): FiltrosDeInventario {
  const limpio: Record<string, unknown> = {};
  for (const [clave, valor] of Object.entries(filtros)) {
    if (valor !== undefined) limpio[clave] = valor;
  }
  return limpio as FiltrosDeInventario;
}

export function hayFiltros(filtros: FiltrosDeInventario): boolean {
  return CLAVES_DE_FILTRO.some((clave) => filtros[clave] !== undefined);
}

/** The filters as a query string, for a tablero figure's link or a shared view. */
export function comoQueryString(filtros: FiltrosDeInventario): string {
  const params = new URLSearchParams();
  for (const clave of CLAVES_DE_FILTRO) {
    const valor = filtros[clave];
    if (valor !== undefined) params.set(clave, valor);
  }
  return params.toString();
}

// ── Result pattern ────────────────────────────────────────────────────────────

export type { ActionResult } from "@/lib/action-result";
