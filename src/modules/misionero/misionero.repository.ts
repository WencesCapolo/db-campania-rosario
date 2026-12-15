import { coincideAlgunNombre } from "@/lib/busqueda";
import type { Transaccion } from "@/db";
import { conexion } from "@/db/unidad-de-trabajo";
import { misionero } from "./misionero.schema";
import { matrimonio } from "./matrimonio.schema";
import {
  eq,
  desc,
  ilike,
  or,
  and,
  sql,
  isNull,
  inArray,
} from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { alias, unionAll } from "drizzle-orm/pg-core";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { MisioneroRow, NewMisioneroRow } from "./misionero.schema";
import {
  diocesisLocalidad,
  provincia,
} from "@/modules/territorio/territorio.schema";
import type {
  DiocesisLocalidadRow,
  ProvinciaRow,
} from "@/modules/territorio/territorio.schema";
import type { FiltrosTerritoriales } from "@/modules/territorio/territorio.types";
import type { FiltrosDeMisionero } from "./misionero.types";
import {
  MatrimonioRepository,
  type MatrimonioConEsposos,
} from "./matrimonio.repository";
import type { TipoDeTenedor } from "./matrimonio.types";

/** Every read joins the territory: Provincia and Región are derived. */
export interface MisioneroConTerritorio {
  misionero: MisioneroRow;
  diocesis: DiocesisLocalidadRow;
  provincia: ProvinciaRow;
}

/**
 * Bajas are excluded by default. History does not come through here:
 * `AsignacionRepository` joins `misionero` unfiltered, so names keep resolving.
 */
export interface OpcionesDeLectura {
  incluirBajas?: boolean;
}

/** One row of the collapsed listado: a person, or a household, fully hydrated. */
export type FilaDeRoster =
  | { tipo: "persona"; persona: MisioneroConTerritorio }
  | { tipo: "matrimonio"; matrimonio: MatrimonioConEsposos };

function conTerritorio() {
  return conexion()
    .select({ misionero, diocesis: diocesisLocalidad, provincia })
    .from(misionero)
    .innerJoin(
      diocesisLocalidad,
      eq(diocesisLocalidad.id, misionero.diocesisLocalidadId)
    )
    .innerJoin(provincia, eq(provincia.id, diocesisLocalidad.provinciaId));
}

/** The baja exclusion, unless asked for, plus whatever the read narrows by. */
function vigentes(opts: OpcionesDeLectura, ...extras: (SQL | undefined)[]) {
  return and(
    opts.incluirBajas ? undefined : isNull(misionero.bajaAt),
    ...extras
  );
}

/** The territorial filters, as SQL — a Diócesis/Localidad or a Región chosen. */
function condicionDeFiltros(
  filtros: FiltrosTerritoriales
): (SQL | undefined)[] {
  return [
    filtros.diocesisLocalidadId
      ? eq(misionero.diocesisLocalidadId, filtros.diocesisLocalidadId)
      : undefined,
    filtros.region ? eq(diocesisLocalidad.region, filtros.region) : undefined,
  ];
}

/** Counts, never rows. `count(*)` comes back as `bigint`, hence the cast. */
const TOTAL = sql<number>`cast(count(*) as int)`;

// ── El listado colapsado ──────────────────────────────────────────────────────
//
// Individuals not in an active Matrimonio, plus Matrimonios (ADR 0010). A
// `UNION ALL` in SQL, so the paginador's total is an aggregate over the same
// predicate as the rows (ADR 0008).

const conyugeA = alias(misionero, "conyuge_a");
const conyugeB = alias(misionero, "conyuge_b");
const diocesisDelMatrimonio = alias(diocesisLocalidad, "diocesis_matrimonio");

/**
 * "This person is nobody's spouse right now": a Misionero in an active
 * Matrimonio is never a Tenedor alone. A Matrimonio de baja does not match.
 */
function sinMatrimonioActivo(persona: PgColumn): SQL {
  return sql`not exists (
    select 1 from ${matrimonio} as m
    where m.baja_at is null
      and (m.misionero_a_id = ${persona} or m.misionero_b_id = ${persona})
  )`;
}

/**
 * Whether the Tenedor holds an open Asignación. By table name, not the
 * asignacion schema: the import chain runs misionero → asignacion.
 */
function segunTenencia(tenencia: "con" | "sin", delTenedor: SQL): SQL {
  const abierta = sql`select 1 from "asignacion" where "cerrada_at" is null and ${delTenedor}`;
  return tenencia === "con" ? sql`exists (${abierta})` : sql`not exists (${abierta})`;
}

/**
 * One predicate, two shapes: a filter that reached one leg and not the other
 * would return fewer rows and no error (ADR 0010).
 */
function condicionDeRoster(
  filtros: FiltrosDeMisionero,
  opts: OpcionesDeLectura
): { personas: SQL | undefined; matrimonios: SQL | undefined } {
  const termino = filtros.q?.trim();

  const personas = [
    opts.incluirBajas ? undefined : isNull(misionero.bajaAt),
    ...condicionDeFiltros(filtros),
    termino
      ? or(
          coincideAlgunNombre(termino, misionero),
          ilike(diocesisLocalidad.nombre, `%${termino}%`)
        )
      : undefined,
    sinMatrimonioActivo(misionero.id),
    filtros.imagen ? segunTenencia(filtros.imagen, sql`"misionero_id" = ${misionero.id}`) : undefined,
  ].filter((f) => f !== undefined);

  // Territory and Región come from spouse A; the search also reaches spouse B.
  const matrimonios = [
    opts.incluirBajas ? undefined : isNull(matrimonio.bajaAt),
    filtros.diocesisLocalidadId
      ? eq(conyugeA.diocesisLocalidadId, filtros.diocesisLocalidadId)
      : undefined,
    filtros.region ? eq(diocesisDelMatrimonio.region, filtros.region) : undefined,
    termino
      ? or(
          coincideAlgunNombre(termino, conyugeA, conyugeB),
          ilike(diocesisDelMatrimonio.nombre, `%${termino}%`)
        )
      : undefined,
    filtros.imagen
      ? segunTenencia(filtros.imagen, sql`"matrimonio_id" = ${matrimonio.id}`)
      : undefined,
  ].filter((f) => f !== undefined);

  return {
    personas: personas.length ? and(...personas) : undefined,
    matrimonios: matrimonios.length ? and(...matrimonios) : undefined,
  };
}

/**
 * The union, projecting only what the list is ordered by; rows are hydrated
 * afterwards by primary key in `findFiltrados`.
 */
function roster(
  filtros: FiltrosDeMisionero,
  opts: OpcionesDeLectura
) {
  const condicion = condicionDeRoster(filtros, opts);

  const individuos = conexion()
    .select({
      tipo: sql<TipoDeTenedor>`'persona'`.as("tipo"),
      id: misionero.id,
      apellido: misionero.apellido,
      nombre: misionero.nombre,
      estado: misionero.estado,
      region: diocesisLocalidad.region,
    })
    .from(misionero)
    .innerJoin(
      diocesisLocalidad,
      eq(diocesisLocalidad.id, misionero.diocesisLocalidadId)
    )
    .where(condicion.personas);

  const parejas = conexion()
    .select({
      tipo: sql<TipoDeTenedor>`'matrimonio'`.as("tipo"),
      id: matrimonio.id,
      apellido: conyugeA.apellido,
      nombre: conyugeA.nombre,
      // The couple's own Estado, not a spouse's.
      estado: matrimonio.estado,
      region: diocesisDelMatrimonio.region,
    })
    .from(matrimonio)
    .innerJoin(conyugeA, eq(conyugeA.id, matrimonio.misioneroAId))
    // Spouse B is joined only for the search; dropping it would fail silently.
    .innerJoin(conyugeB, eq(conyugeB.id, matrimonio.misioneroBId))
    .innerJoin(
      diocesisDelMatrimonio,
      eq(diocesisDelMatrimonio.id, conyugeA.diocesisLocalidadId)
    )
    .where(condicion.matrimonios);

  return unionAll(individuos, parejas);
}

/**
 * `id` is the unique tiebreaker ADR 0008 asks for; it spans two tables' UUIDs,
 * which only needs to be stable. Bare identifiers: they name the union's columns.
 */
const ORDEN_DEL_ROSTER = sql`apellido asc, nombre asc, id asc`;

export class MisioneroRepository {
  // ── Reads ──────────────────────────────────────────────────────────────────

  /** Pass `incluirBajas` to reach one given de baja — reactivating is a write too. */
  static async findById(
    id: string,
    opts: OpcionesDeLectura = {}
  ): Promise<MisioneroConTerritorio | undefined> {
    const [row] = await conTerritorio()
      .where(vigentes(opts, eq(misionero.id, id)))
      .limit(1);
    return row;
  }

  static async findByDiocesisLocalidad(
    diocesisLocalidadId: string,
    opts: OpcionesDeLectura = {}
  ): Promise<MisioneroConTerritorio[]> {
    return conTerritorio()
      .where(
        vigentes(
          opts,
          eq(misionero.diocesisLocalidadId, diocesisLocalidadId)
        )
      )
      .orderBy(desc(misionero.createdAt));
  }

  // ── Writes ─────────────────────────────────────────────────────────────────

  /** Several at once, inside a planilla's transaction (ADR 0017); ids come with the rows. */
  static async insertarVariosEn(
    tx: Transaccion,
    filas: (NewMisioneroRow & { id: string })[]
  ): Promise<void> {
    if (filas.length === 0) return;
    await tx.insert(misionero).values(filas);
  }

  static async create(data: NewMisioneroRow): Promise<MisioneroConTerritorio> {
    const [row] = await conexion().insert(misionero).values(data).returning();
    if (!row) throw new Error("Failed to insert misionero");
    const creado = await MisioneroRepository.findById(row.id, {
      incluirBajas: true,
    });
    if (!creado) throw new Error(`Misionero not found: ${row.id}`);
    return creado;
  }

  static async update(
    id: string,
    data: Partial<
      Omit<MisioneroRow, "id" | "createdById" | "createdAt" | "bajaAt">
    >
  ): Promise<MisioneroConTerritorio> {
    const [row] = await conexion()
      .update(misionero)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(misionero.id, id))
      .returning();
    if (!row) throw new Error(`Misionero not found: ${id}`);
    const actualizado = await MisioneroRepository.findById(row.id, {
      incluirBajas: true,
    });
    if (!actualizado) throw new Error(`Misionero not found: ${row.id}`);
    return actualizado;
  }

  /**
   * Merges a single year's resumen into the existing JSON object.
   * Uses Postgres jsonb concatenation to avoid a read-modify-write race.
   */
  static async upsertResumenAnual(
    id: string,
    year: number,
    resumen: string
  ): Promise<MisioneroConTerritorio> {
    const patch = JSON.stringify({ [year]: resumen });
    const [row] = await conexion()
      .update(misionero)
      .set({
        resumenesAnuales: sql`coalesce(${misionero.resumenesAnuales}::jsonb, '{}'::jsonb) || ${patch}::jsonb`,
        updatedAt: new Date(),
      })
      .where(eq(misionero.id, id))
      .returning();
    if (!row) throw new Error(`Misionero not found: ${id}`);
    const actualizado = await MisioneroRepository.findById(row.id, {
      incluirBajas: true,
    });
    if (!actualizado) throw new Error(`Misionero not found: ${row.id}`);
    return actualizado;
  }

  /** Baja lógica; history must keep resolving. `undefined`: already de baja. */
  static async darDeBaja(id: string): Promise<MisioneroRow | undefined> {
    const [row] = await conexion()
      .update(misionero)
      .set({ bajaAt: new Date(), updatedAt: new Date() })
      .where(and(eq(misionero.id, id), isNull(misionero.bajaAt)))
      .returning();
    return row;
  }

  static async reactivar(id: string): Promise<MisioneroRow | undefined> {
    const [row] = await conexion()
      .update(misionero)
      .set({ bajaAt: null, updatedAt: new Date() })
      .where(and(eq(misionero.id, id), sql`${misionero.bajaAt} is not null`))
      .returning();
    return row;
  }

  // ── El listado ─────────────────────────────────────────────────────────────
  //
  // Rows and total count Tenedores, and a couple is one.

  /**
   * The union picks which Tenedores and in what order; a second step hydrates
   * the rows it named, by primary key.
   */
  static async findFiltrados(
    filtros: FiltrosDeMisionero,
    opts: OpcionesDeLectura = {},
    paginacion?: { limit: number; offset: number }
  ): Promise<FilaDeRoster[]> {
    const consulta = roster(filtros, opts).orderBy(ORDEN_DEL_ROSTER);

    const claves = await (paginacion
      ? consulta.limit(paginacion.limit).offset(paginacion.offset)
      : consulta);

    const idsDePersonas = claves
      .filter((c) => c.tipo === "persona")
      .map((c) => c.id);
    const idsDeMatrimonios = claves
      .filter((c) => c.tipo === "matrimonio")
      .map((c) => c.id);

    const [personas, matrimonios] = await Promise.all([
      idsDePersonas.length
        ? conTerritorio().where(inArray(misionero.id, idsDePersonas))
        : Promise.resolve([] as MisioneroConTerritorio[]),
      MatrimonioRepository.findByIds(idsDeMatrimonios, {
        incluirBajas: true,
      }),
    ]);

    const porPersona = new Map(personas.map((p) => [p.misionero.id, p]));
    const porMatrimonio = new Map(matrimonios.map((m) => [m.matrimonio.id, m]));

    return claves.flatMap((clave): FilaDeRoster[] => {
      if (clave.tipo === "persona") {
        const persona = porPersona.get(clave.id);
        return persona ? [{ tipo: "persona", persona }] : [];
      }
      const encontrado = porMatrimonio.get(clave.id);
      return encontrado ? [{ tipo: "matrimonio", matrimonio: encontrado }] : [];
    });
  }

  /** For the paginador: the same `roster` as `findFiltrados`. */
  static async contarFiltrados(
    filtros: FiltrosDeMisionero,
    opts: OpcionesDeLectura = {}
  ): Promise<number> {
    const tenedores = roster(filtros, opts).as("tenedores");
    const [row] = await conexion().select({ total: TOTAL }).from(tenedores);
    return row?.total ?? 0;
  }
}
