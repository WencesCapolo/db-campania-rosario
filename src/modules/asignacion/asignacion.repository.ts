import type { Transaccion } from "@/db";
import { conexion } from "@/db/unidad-de-trabajo";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  inArray,
  isNull,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { asignacion } from "./asignacion.schema";
import type { AsignacionRow, NewAsignacionRow } from "./asignacion.schema";
import { peregrina } from "@/modules/peregrina/peregrina.schema";
import { IDENTIFICACION } from "@/modules/peregrina/peregrina.repository";
import { misionero } from "@/modules/misionero/misionero.schema";
import { matrimonio } from "@/modules/misionero/matrimonio.schema";
// Importado y no reescrito: dos copias de «no es cónyuge de nadie» divergen.
import { sinMatrimonioActivo } from "@/modules/misionero/misionero.repository";
import { diocesisLocalidad } from "@/modules/territorio/territorio.schema";
import type { FiltrosTerritoriales } from "@/modules/territorio/territorio.types";
import type { Tenedor } from "@/modules/misionero/matrimonio.types";
import {
  type TenedorResueltoDTO,
  matrimonioResuelto,
  personaResuelta,
} from "@/lib/tenedor";

/**
 * Every read resolves the Identificación and the Tenedor's name. `tenedor` is one
 * field, not two half-filled columns, so no caller has to check which is null (ADR 0010).
 */
export interface AsignacionCompleta {
  asignacion: AsignacionRow;
  peregrinaIdentificacion: string;
  tenedor: TenedorResueltoDTO;
}

/** Una imagen abierta, vista desde el Tenedor que la tiene: lo que necesita una celda del listado. */
export interface TenenciaDeTenedor {
  tenedor: Tenedor;
  peregrinaId: string;
  peregrinaIdentificacion: string;
  diocesisLocalidadId: string;
}

/** Una imagen que hace demasiado que no cambia de manos. El Tenedor entero, porque pueden ser dos. */
export interface PeregrinaEstancada {
  peregrinaId: string;
  identificacion: string;
  abiertaAt: Date;
  dias: number;
  tenedor: TenedorResueltoDTO;
}

/** The two spouses, joined through the Matrimonio, so one query resolves either kind of period. */
const esposoA = alias(misionero, "esposo_a");
const esposoB = alias(misionero, "esposo_b");

/** La Diócesis/Localidad de una pareja es la del cónyuge A (ADR 0010). */
const diocesisDelMatrimonio = alias(diocesisLocalidad, "diocesis_matrimonio");

function completa() {
  return conexion()
    .select({
      asignacion,
      peregrinaIdentificacion: IDENTIFICACION,
      misioneroId: misionero.id,
      misioneroNombre: misionero.nombre,
      misioneroApellido: misionero.apellido,
      misioneroBajaAt: misionero.bajaAt,
      matrimonioId: matrimonio.id,
      matrimonioBajaAt: matrimonio.bajaAt,
      esposoAId: esposoA.id,
      esposoANombre: esposoA.nombre,
      esposoAApellido: esposoA.apellido,
      esposoABajaAt: esposoA.bajaAt,
      esposoBId: esposoB.id,
      esposoBNombre: esposoB.nombre,
      esposoBApellido: esposoB.apellido,
      esposoBBajaAt: esposoB.bajaAt,
    })
    .from(asignacion)
    .innerJoin(peregrina, eq(peregrina.id, asignacion.peregrinaId))
    // Left joins: an inner join on one leg of the polymorphic pointer silently
    // drops the other leg's rows (ADR 0010). No `baja_at` filter: history keeps
    // resolving to the names of those who held it.
    .leftJoin(misionero, eq(misionero.id, asignacion.misioneroId))
    .leftJoin(matrimonio, eq(matrimonio.id, asignacion.matrimonioId))
    .leftJoin(esposoA, eq(esposoA.id, matrimonio.misioneroAId))
    .leftJoin(esposoB, eq(esposoB.id, matrimonio.misioneroBId));
}

type FilaCompleta = Awaited<ReturnType<typeof completa>>[number];

/** A couple as the two pickers' selects bring it back: one row, both spouses. */
function parejaResuelta(m: {
  id: string;
  bajaAt: Date | null;
  aId: string;
  aNombre: string;
  aApellido: string;
  aBajaAt: Date | null;
  bId: string;
  bNombre: string;
  bApellido: string;
  bBajaAt: Date | null;
}): TenedorResueltoDTO {
  return matrimonioResuelto(
    m,
    { id: m.aId, nombre: m.aNombre, apellido: m.aApellido, bajaAt: m.aBajaAt },
    { id: m.bId, nombre: m.bNombre, apellido: m.bApellido, bajaAt: m.bBajaAt }
  );
}

/** A row that joined both legs, whichever query produced it. */
interface ColumnasDeTenedor {
  misioneroId: string | null;
  misioneroNombre: string | null;
  misioneroApellido: string | null;
  misioneroBajaAt: Date | null;
  matrimonioId: string | null;
  matrimonioBajaAt: Date | null;
  esposoAId: string | null;
  esposoANombre: string | null;
  esposoAApellido: string | null;
  esposoABajaAt: Date | null;
  esposoBId: string | null;
  esposoBNombre: string | null;
  esposoBApellido: string | null;
  esposoBBajaAt: Date | null;
}

/**
 * Throws when neither leg resolved: `asignacion_un_solo_tenedor` guarantees one,
 * so reaching it means a join was dropped — silence made loud (ADR 0010).
 */
function tenedorDeColumnasResueltas(
  fila: ColumnasDeTenedor,
  contexto: string
): TenedorResueltoDTO {
  if (fila.misioneroId !== null) {
    return personaResuelta({
      id: fila.misioneroId,
      nombre: fila.misioneroNombre ?? "",
      apellido: fila.misioneroApellido ?? "",
      bajaAt: fila.misioneroBajaAt,
    });
  }

  if (fila.matrimonioId !== null && fila.esposoAId && fila.esposoBId) {
    return matrimonioResuelto(
      { id: fila.matrimonioId, bajaAt: fila.matrimonioBajaAt },
      {
        id: fila.esposoAId,
        nombre: fila.esposoANombre ?? "",
        apellido: fila.esposoAApellido ?? "",
        bajaAt: fila.esposoABajaAt,
      },
      {
        id: fila.esposoBId,
        nombre: fila.esposoBNombre ?? "",
        apellido: fila.esposoBApellido ?? "",
        bajaAt: fila.esposoBBajaAt,
      }
    );
  }

  throw new Error(
    `Sin Tenedor resuelto (${contexto}): ni Misionero ni Matrimonio. ` +
      "Falta una de las dos patas del join."
  );
}

function aCompleta(fila: FilaCompleta): AsignacionCompleta {
  return {
    asignacion: fila.asignacion,
    peregrinaIdentificacion: fila.peregrinaIdentificacion,
    tenedor: tenedorDeColumnasResueltas(fila, fila.asignacion.id),
  };
}

async function leerVarias(
  consulta: PromiseLike<FilaCompleta[]>
): Promise<AsignacionCompleta[]> {
  return (await consulta).map(aCompleta);
}

async function leerUna(
  consulta: PromiseLike<FilaCompleta[]>
): Promise<AsignacionCompleta | undefined> {
  const [fila] = await consulta;
  return fila ? aCompleta(fila) : undefined;
}

/** With `punteroDeTenedor`, the only places a `Tenedor` becomes a pair of columns. */
function columnasDeTenedor(t: Tenedor): {
  misioneroId: string | null;
  matrimonioId: string | null;
} {
  return t.tipo === "persona"
    ? { misioneroId: t.id, matrimonioId: null }
    : { misioneroId: null, matrimonioId: t.id };
}

/** The denormalised pointer on Peregrina. Null on both columns means *libre*. */
function punteroDeTenedor(t: Tenedor | null): {
  misioneroActualId: string | null;
  matrimonioActualId: string | null;
} {
  if (!t) return { misioneroActualId: null, matrimonioActualId: null };
  return t.tipo === "persona"
    ? { misioneroActualId: t.id, matrimonioActualId: null }
    : { misioneroActualId: null, matrimonioActualId: t.id };
}

/** The holder columns are unreachable here, so no caller can pass both or neither. */
export type AperturaDeAsignacion = Omit<
  NewAsignacionRow,
  "misioneroId" | "matrimonioId"
> & { tenedor: Tenedor };

/** The Tenedor a written row ended up naming, for the pointer it derives. */
function tenedorDeColumnas(fila: {
  misioneroId: string | null;
  matrimonioId: string | null;
}): Tenedor | null {
  if (fila.misioneroId) return { tipo: "persona", id: fila.misioneroId };
  if (fila.matrimonioId) return { tipo: "matrimonio", id: fila.matrimonioId };
  return null;
}

/** An open period: no closing timestamp. This is the tenencia actual. */
const abierta = isNull(asignacion.cerradaAt);

/**
 * "This person had it", alone or as half of a Matrimonio. Only valid inside
 * `completa()`. No `matrimonio.baja_at` filter: it is history and the baja guard,
 * and a guard that can be wrong in the permissive direction is not a guard.
 */
function tenidaPor(misioneroId: string) {
  return or(
    eq(asignacion.misioneroId, misioneroId),
    eq(matrimonio.misioneroAId, misioneroId),
    eq(matrimonio.misioneroBId, misioneroId)
  );
}

/** True when the partial unique index refused a second open Asignación for one Peregrina. */
export function esSegundaAsignacionAbierta(error: unknown): boolean {
  // Drizzle wraps the driver error: the `23505` and constraint name are down the `cause` chain.
  for (let actual: unknown = error; actual instanceof Error; actual = actual.cause) {
    const codigo = (actual as { code?: unknown }).code;
    const restriccion = (actual as { constraint?: unknown }).constraint;

    if (codigo === "23505" && restriccion === CLAVE_ASIGNACION_ABIERTA) {
      return true;
    }
    if (actual.message.includes(CLAVE_ASIGNACION_ABIERTA)) return true;
  }
  return false;
}

const CLAVE_ASIGNACION_ABIERTA = "asignacion_peregrina_abierta_key";

/**
 * Los Tenedores de un territorio, partidos por si tienen algo a cargo; una pareja
 * cuenta una vez (ADR 0010). Un solo predicado leído en los dos sentidos, filtrado
 * por el territorio de la persona y no de la imagen: una imagen movida de Diócesis
 * sigue en la casa de quien la tiene. Filtra bajas, a diferencia de `tenidaPor`:
 * pregunta quién tiene las manos libres *ahora*.
 */
async function tenedoresPorTenencia(
  filtros: FiltrosTerritoriales,
  tenencia: "con" | "sin"
): Promise<TenedorResueltoDTO[]> {
  const abiertaDeLaPersona = conexion()
    .select({ uno: sql`1` })
    .from(asignacion)
    .where(and(abierta, eq(asignacion.misioneroId, misionero.id)));

  const abiertaDeLaPareja = conexion()
    .select({ uno: sql`1` })
    .from(asignacion)
    .where(and(abierta, eq(asignacion.matrimonioId, matrimonio.id)));

  const segunTenencia = (sub: typeof abiertaDeLaPersona) =>
    tenencia === "sin" ? notExists(sub) : exists(sub);

  const dePersonas = [
    filtros.diocesisLocalidadId
      ? eq(misionero.diocesisLocalidadId, filtros.diocesisLocalidadId)
      : undefined,
    filtros.region ? eq(diocesisLocalidad.region, filtros.region) : undefined,
    isNull(misionero.bajaAt),
    sinMatrimonioActivo(misionero.id),
    segunTenencia(abiertaDeLaPersona),
  ].filter((f) => f !== undefined);

  const deParejas = [
    filtros.diocesisLocalidadId
      ? eq(esposoA.diocesisLocalidadId, filtros.diocesisLocalidadId)
      : undefined,
    filtros.region
      ? eq(diocesisDelMatrimonio.region, filtros.region)
      : undefined,
    isNull(matrimonio.bajaAt),
    segunTenencia(abiertaDeLaPareja),
  ].filter((f) => f !== undefined);

  const [personas, parejas] = await Promise.all([
    conexion()
      .select({
        id: misionero.id,
        nombre: misionero.nombre,
        apellido: misionero.apellido,
        bajaAt: misionero.bajaAt,
      })
      .from(misionero)
      .innerJoin(
        diocesisLocalidad,
        eq(diocesisLocalidad.id, misionero.diocesisLocalidadId)
      )
      .where(and(...dePersonas)),

    conexion()
      .select({
        id: matrimonio.id,
        bajaAt: matrimonio.bajaAt,
        aId: esposoA.id,
        aNombre: esposoA.nombre,
        aApellido: esposoA.apellido,
        aBajaAt: esposoA.bajaAt,
        bId: esposoB.id,
        bNombre: esposoB.nombre,
        bApellido: esposoB.apellido,
        bBajaAt: esposoB.bajaAt,
      })
      .from(matrimonio)
      .innerJoin(esposoA, eq(esposoA.id, matrimonio.misioneroAId))
      .innerJoin(esposoB, eq(esposoB.id, matrimonio.misioneroBId))
      .innerJoin(
        diocesisDelMatrimonio,
        eq(diocesisDelMatrimonio.id, esposoA.diocesisLocalidadId)
      )
      .where(and(...deParejas)),
  ]);

  const filas: TenedorResueltoDTO[] = [
    ...personas.map(personaResuelta),
    ...parejas.map(parejaResuelta),
  ];

  // El mismo orden del roster.
  return filas.sort((a, b) => {
    const ka = claveDeOrden(a);
    const kb = claveDeOrden(b);
    return (
      ka.apellido.localeCompare(kb.apellido, "es") ||
      ka.nombre.localeCompare(kb.nombre, "es") ||
      ka.id.localeCompare(kb.id)
    );
  });
}

/** El cónyuge A archiva a la pareja, igual que en el roster. */
function claveDeOrden(t: TenedorResueltoDTO): {
  apellido: string;
  nombre: string;
  id: string;
} {
  const p = t.tipo === "persona" ? t.persona : t.matrimonio.misioneroA;
  return { apellido: p.apellido, nombre: p.nombre, id: t.id };
}

/** The `asignacion` table and the Peregrina's denormalised pointer, which is written nowhere else. */
export class AsignacionRepository {
  // ── Reads ──────────────────────────────────────────────────────────────────

  static async findById(
    id: string
  ): Promise<AsignacionCompleta | undefined> {
    return leerUna(completa().where(eq(asignacion.id, id)).limit(1));
  }

  /** A Tenedor with its names, before a mutation writes it. */
  static async findTenedor(
    t: Tenedor
  ): Promise<TenedorResueltoDTO | undefined> {
    if (t.tipo === "persona") {
      const [fila] = await conexion()
        .select({
          id: misionero.id,
          nombre: misionero.nombre,
          apellido: misionero.apellido,
          bajaAt: misionero.bajaAt,
        })
        .from(misionero)
        .where(eq(misionero.id, t.id))
        .limit(1);
      return fila && personaResuelta(fila);
    }

    const [fila] = await conexion()
      .select({
        id: matrimonio.id,
        bajaAt: matrimonio.bajaAt,
        aId: esposoA.id,
        aNombre: esposoA.nombre,
        aApellido: esposoA.apellido,
        aBajaAt: esposoA.bajaAt,
        bId: esposoB.id,
        bNombre: esposoB.nombre,
        bApellido: esposoB.apellido,
        bBajaAt: esposoB.bajaAt,
      })
      .from(matrimonio)
      // Inner is safe: both spouse columns are `not null` foreign keys.
      .innerJoin(esposoA, eq(esposoA.id, matrimonio.misioneroAId))
      .innerJoin(esposoB, eq(esposoB.id, matrimonio.misioneroBId))
      .where(eq(matrimonio.id, t.id))
      .limit(1);
    return fila && parejaResuelta(fila);
  }

  /** The tenencia actual, if anybody has this image. */
  static async findAbiertaDePeregrina(
    peregrinaId: string
  ): Promise<AsignacionCompleta | undefined> {
    return leerUna(
      completa()
        .where(and(eq(asignacion.peregrinaId, peregrinaId), abierta))
        .limit(1)
    );
  }

  /** The whole chain of custody, oldest first. */
  static async findHistorialDePeregrina(
    peregrinaId: string
  ): Promise<AsignacionCompleta[]> {
    return leerVarias(
      completa()
        .where(eq(asignacion.peregrinaId, peregrinaId))
        .orderBy(asc(asignacion.abiertaAt), asc(asignacion.createdAt))
    );
  }

  /** Every Peregrina this Misionero has ever had, most recent first — including what their Matrimonio held. */
  static async findHistorialDeMisionero(
    misioneroId: string
  ): Promise<AsignacionCompleta[]> {
    return leerVarias(
      completa()
        .where(tenidaPor(misioneroId))
        .orderBy(desc(asignacion.abiertaAt), desc(asignacion.createdAt))
    );
  }

  /**
   * Every image this Misionero still has, alone or through a Matrimonio — the baja
   * guard. The image's territory does not enter: it may have moved while held.
   */
  static async findAbiertasDeMisionero(
    misioneroId: string
  ): Promise<AsignacionCompleta[]> {
    return leerVarias(
      completa()
        .where(and(tenidaPor(misioneroId), abierta))
        .orderBy(asc(IDENTIFICACION))
    );
  }

  /** Every image this Matrimonio still has open, wherever it is filed — the baja guard (ADR 0010). */
  static async findAbiertasDeMatrimonio(
    matrimonioId: string
  ): Promise<AsignacionCompleta[]> {
    return leerVarias(
      completa()
        .where(and(eq(asignacion.matrimonioId, matrimonioId), abierta))
        .orderBy(asc(IDENTIFICACION))
    );
  }

  /**
   * Las imágenes abiertas de una página de Tenedores, en una consulta. La de una
   * pareja es de la pareja y de nadie más; el territorio de la imagen no entra.
   */
  static async findAbiertasDeTenedores(
    tenedores: Tenedor[]
  ): Promise<TenenciaDeTenedor[]> {
    const personaIds = tenedores
      .filter((t) => t.tipo === "persona")
      .map((t) => t.id);
    const matrimonioIds = tenedores
      .filter((t) => t.tipo === "matrimonio")
      .map((t) => t.id);

    // `inArray` con una lista vacía es SQL inválido.
    if (personaIds.length === 0 && matrimonioIds.length === 0) return [];

    const pedidos = [
      personaIds.length
        ? inArray(asignacion.misioneroId, personaIds)
        : undefined,
      matrimonioIds.length
        ? inArray(asignacion.matrimonioId, matrimonioIds)
        : undefined,
    ].filter((f) => f !== undefined);

    const filas = await conexion()
      .select({
        misioneroId: asignacion.misioneroId,
        matrimonioId: asignacion.matrimonioId,
        peregrinaId: peregrina.id,
        peregrinaIdentificacion: IDENTIFICACION,
        diocesisLocalidadId: peregrina.diocesisLocalidadId,
      })
      .from(asignacion)
      .innerJoin(peregrina, eq(peregrina.id, asignacion.peregrinaId))
      .where(and(abierta, or(...pedidos)))
      .orderBy(asc(IDENTIFICACION));

    return filas.map((fila) => {
      const tenedor = tenedorDeColumnas(fila);
      if (!tenedor) {
        throw new Error(
          `Asignación abierta de la Peregrina ${fila.peregrinaId} sin Tenedor: ` +
            "ni Misionero ni Matrimonio."
        );
      }
      return {
        tenedor,
        peregrinaId: fila.peregrinaId,
        peregrinaIdentificacion: fila.peregrinaIdentificacion,
        diocesisLocalidadId: fila.diocesisLocalidadId,
      };
    });
  }

  /** Tenedores with no image in their charge, by the holder's territory. */
  static async findTenedoresSinPeregrina(
    filtros: FiltrosTerritoriales = {}
  ): Promise<TenedorResueltoDTO[]> {
    return tenedoresPorTenencia(filtros, "sin");
  }

  /** Tenedores with at least one image in their charge: the same predicate, read the other way. */
  static async findTenedoresConPeregrina(
    filtros: FiltrosTerritoriales = {}
  ): Promise<TenedorResueltoDTO[]> {
    return tenedoresPorTenencia(filtros, "con");
  }

  /**
   * Images whose open period started more than `dias` days ago. The threshold is
   * a parameter because the Campaña has not chosen one (docs/PRODUCTION-PLAN.md).
   */
  static async findPeregrinasEstancadas(
    dias: number,
    filtros: FiltrosTerritoriales = {}
  ): Promise<PeregrinaEstancada[]> {
    const antiguedad = sql<number>`cast(floor(extract(epoch from (now() - ${asignacion.abiertaAt})) / 86400) as int)`;

    const filas = await conexion()
      .select({
        peregrinaId: peregrina.id,
        identificacion: IDENTIFICACION,
        abiertaAt: asignacion.abiertaAt,
        dias: antiguedad,
        misioneroId: misionero.id,
        misioneroNombre: misionero.nombre,
        misioneroApellido: misionero.apellido,
        misioneroBajaAt: misionero.bajaAt,
        matrimonioId: matrimonio.id,
        matrimonioBajaAt: matrimonio.bajaAt,
        esposoAId: esposoA.id,
        esposoANombre: esposoA.nombre,
        esposoAApellido: esposoA.apellido,
        esposoABajaAt: esposoA.bajaAt,
        esposoBId: esposoB.id,
        esposoBNombre: esposoB.nombre,
        esposoBApellido: esposoB.apellido,
        esposoBBajaAt: esposoB.bajaAt,
      })
      .from(asignacion)
      .innerJoin(peregrina, eq(peregrina.id, asignacion.peregrinaId))
      // Left, for the reason `completa()` is left.
      .leftJoin(misionero, eq(misionero.id, asignacion.misioneroId))
      .leftJoin(matrimonio, eq(matrimonio.id, asignacion.matrimonioId))
      .leftJoin(esposoA, eq(esposoA.id, matrimonio.misioneroAId))
      .leftJoin(esposoB, eq(esposoB.id, matrimonio.misioneroBId))
      .innerJoin(
        diocesisLocalidad,
        eq(diocesisLocalidad.id, peregrina.diocesisLocalidadId)
      )
      .where(
        and(
          abierta,
          filtros.diocesisLocalidadId
            ? eq(peregrina.diocesisLocalidadId, filtros.diocesisLocalidadId)
            : undefined,
          filtros.region
            ? eq(diocesisLocalidad.region, filtros.region)
            : undefined,
          sql`${asignacion.abiertaAt} <= now() - make_interval(days => ${dias})`
        )
      )
      .orderBy(asc(asignacion.abiertaAt));

    return filas.map((fila) => ({
      peregrinaId: fila.peregrinaId,
      identificacion: fila.identificacion,
      abiertaAt: fila.abiertaAt,
      dias: fila.dias,
      tenedor: tenedorDeColumnasResueltas(fila, fila.peregrinaId),
    }));
  }

  // ── Writes ─────────────────────────────────────────────────────────────────
  // Each write moves the Asignación and the pointer together, in one transaction.

  /** Opens a period for a Peregrina nobody currently has. */
  static async abrir(data: AperturaDeAsignacion): Promise<AsignacionCompleta> {
    const id = await conexion().transaction((tx) =>
      AsignacionRepository.abrirEn(tx, data)
    );
    return AsignacionRepository.exigirRecienEscrita(id);
  }

  /** `abrir` inside a transaction somebody else opened — a planilla (ADR 0017). */
  static async abrirEn(
    tx: Transaccion,
    data: AperturaDeAsignacion
  ): Promise<string> {
    const { tenedor, ...resto } = data;

    const [row] = await tx
      .insert(asignacion)
      .values({ ...resto, ...columnasDeTenedor(tenedor) })
      .returning({ id: asignacion.id });
    if (!row) throw new Error("Failed to insert asignacion");

    await tx
      .update(peregrina)
      .set({ ...punteroDeTenedor(tenedor), updatedAt: new Date() })
      .where(eq(peregrina.id, data.peregrinaId));

    return row.id;
  }

  /**
   * Closes the open period. `undefined` means nothing was open: the
   * `cerrada_at is null` predicate is the concurrency control, so the loser finds out.
   */
  static async cerrar(
    peregrinaId: string,
    cierre: { cerradaAt: Date; cerradaPorId: string; notaCierre: string | null }
  ): Promise<AsignacionCompleta | undefined> {
    const id = await conexion().transaction(async (tx) => {
      const [row] = await tx
        .update(asignacion)
        .set({
          cerradaAt: cierre.cerradaAt,
          cerradaPorId: cierre.cerradaPorId,
          notaCierre: cierre.notaCierre,
          updatedAt: new Date(),
        })
        .where(and(eq(asignacion.peregrinaId, peregrinaId), abierta))
        .returning();
      if (!row) return undefined;

      await tx
        .update(peregrina)
        .set({ ...punteroDeTenedor(null), updatedAt: new Date() })
        .where(eq(peregrina.id, peregrinaId));

      return row.id;
    });

    return id ? AsignacionRepository.exigirRecienEscrita(id) : undefined;
  }

  /** Closes one period and opens the next, atomically. `undefined` means somebody else moved first. */
  static async cerrarYAbrir(
    peregrinaId: string,
    cierre: { cerradaAt: Date; cerradaPorId: string; notaCierre: string | null },
    apertura: AperturaDeAsignacion
  ): Promise<{ cerrada: string; abierta: string } | undefined> {
    const { tenedor, ...resto } = apertura;

    return conexion().transaction(async (tx) => {
      const [cerrada] = await tx
        .update(asignacion)
        .set({
          cerradaAt: cierre.cerradaAt,
          cerradaPorId: cierre.cerradaPorId,
          notaCierre: cierre.notaCierre,
          updatedAt: new Date(),
        })
        .where(and(eq(asignacion.peregrinaId, peregrinaId), abierta))
        .returning();
      if (!cerrada) return undefined;

      const [nueva] = await tx
        .insert(asignacion)
        .values({ ...resto, ...columnasDeTenedor(tenedor) })
        .returning();
      if (!nueva) throw new Error("Failed to insert asignacion");

      await tx
        .update(peregrina)
        .set({ ...punteroDeTenedor(tenedor), updatedAt: new Date() })
        .where(eq(peregrina.id, peregrinaId));

      return { cerrada: cerrada.id, abierta: nueva.id };
    });
  }

  /** Corrects a record. The correction mark is set here, so none is applied without one. */
  static async corregir(
    id: string,
    data: {
      tenedor?: Tenedor;
    } & Partial<
      Pick<
        AsignacionRow,
        "abiertaAt" | "cerradaAt" | "notaApertura" | "notaCierre"
      >
    >,
    correccion: { corregidaAt: Date; corregidaPorId: string }
  ): Promise<AsignacionCompleta> {
    const { tenedor, ...resto } = data;

    await conexion().transaction(async (tx) => {
      const [row] = await tx
        .update(asignacion)
        .set({
          ...resto,
          ...(tenedor && columnasDeTenedor(tenedor)),
          corregidaAt: correccion.corregidaAt,
          corregidaPorId: correccion.corregidaPorId,
          updatedAt: new Date(),
        })
        .where(eq(asignacion.id, id))
        .returning();
      if (!row) throw new Error(`Asignacion not found: ${id}`);

      // Re-derive the pointer from whichever row is open *after* the write,
      // not from the corrected row: correcting an old, closed period must not
      // touch who has the image now, and closing the open one must clear it.
      const [vigente] = await tx
        .select()
        .from(asignacion)
        .where(and(eq(asignacion.peregrinaId, row.peregrinaId), abierta));
      await tx
        .update(peregrina)
        .set({
          ...punteroDeTenedor(vigente ? tenedorDeColumnas(vigente) : null),
          updatedAt: new Date(),
        })
        .where(eq(peregrina.id, row.peregrinaId));
    });

    return AsignacionRepository.exigirRecienEscrita(id);
  }

  /** Reads back a row this repository has just written, resolved for the caller. */
  static async exigirRecienEscrita(id: string): Promise<AsignacionCompleta> {
    const row = await AsignacionRepository.findById(id);
    if (!row) throw new Error(`Asignacion not found: ${id}`);
    return row;
  }
}
