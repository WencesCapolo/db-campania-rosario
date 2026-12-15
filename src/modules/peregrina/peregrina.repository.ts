import type { Transaccion } from "@/db";
import { conexion } from "@/db/unidad-de-trabajo";
import { peregrina } from "./peregrina.schema";
import {
  eq,
  desc,
  and,
  max,
  sql,
  asc,
  isNull,
  isNotNull,
  ilike,
  like,
  inArray,
  or,
  ne,
} from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type {
  PeregrinaRow,
  NewPeregrinaRow,
  PeregrinaEstado,
  Modalidad,
} from "./peregrina.schema";
import { normalizarCodigo, type FiltrosDeInventario } from "./peregrina.types";
import {
  diocesisLocalidad,
  provincia,
} from "@/modules/territorio/territorio.schema";
import type {
  DiocesisLocalidadRow,
  ProvinciaRow,
} from "@/modules/territorio/territorio.schema";
import { misionero, type MisioneroRow } from "@/modules/misionero/misionero.schema";
import { matrimonio } from "@/modules/misionero/matrimonio.schema";
import { alias } from "drizzle-orm/pg-core";
import { coincideAlgunNombre } from "@/lib/busqueda";
import {
  matrimonioResuelto,
  personaResuelta,
  type TenedorResueltoDTO,
} from "@/lib/tenedor";

/**
 * Every read joins the territory and the tenencia actual, off the denormalised
 * pointers that `AsignacionRepository` keeps. `tenedorActual` is one field over
 * two nullable columns (ADR 0010).
 */
export interface PeregrinaConTerritorio {
  peregrina: PeregrinaRow;
  diocesis: DiocesisLocalidadRow;
  provincia: ProvinciaRow;
  tenedorActual: TenedorResueltoDTO | null;
  /** Quien la tiene, en persona: uno, o los dos de un Matrimonio. */
  personasActuales: MisioneroRow[];
}

/** Los dos esposos del Matrimonio que tiene la imagen (ADR 0010). */
const esposoA = alias(misionero, "esposo_a");
const esposoB = alias(misionero, "esposo_b");

/**
 * Las dos patas del puntero polimórfico se juntan acá y en `agregando()`, y en
 * ningún otro lado: olvidar una devuelve menos filas y ningún error (ADR 0010).
 * Ninguna se filtra por baja: un dado de baja con una imagen es un hecho a ver.
 */
function conTerritorio() {
  return conexion()
    .select({
      peregrina,
      diocesis: diocesisLocalidad,
      provincia,
      misioneroActual: misionero,
      matrimonioActual: matrimonio,
      esposoA,
      esposoB,
    })
    .from(peregrina)
    .innerJoin(
      diocesisLocalidad,
      eq(diocesisLocalidad.id, peregrina.diocesisLocalidadId),
    )
    .innerJoin(provincia, eq(provincia.id, diocesisLocalidad.provinciaId))
    .leftJoin(misionero, eq(misionero.id, peregrina.misioneroActualId))
    .leftJoin(matrimonio, eq(matrimonio.id, peregrina.matrimonioActualId))
    .leftJoin(esposoA, eq(esposoA.id, matrimonio.misioneroAId))
    .leftJoin(esposoB, eq(esposoB.id, matrimonio.misioneroBId));
}

/** One row of `conTerritorio()`, inferred rather than restated. */
type FilaConTerritorio = Awaited<ReturnType<typeof conTerritorio>>[number];

function aPeregrinaConTerritorio(
  fila: FilaConTerritorio,
): PeregrinaConTerritorio {
  return {
    peregrina: fila.peregrina,
    diocesis: fila.diocesis,
    provincia: fila.provincia,
    tenedorActual: tenedorDeFila(fila),
    personasActuales: [fila.misioneroActual ?? fila.esposoA, fila.esposoB].filter(
      (p) => p !== null,
    ),
  };
}

/** Las dos columnas denormalizadas, vueltas una respuesta — o `null`, que es *libre*. */
function tenedorDeFila(fila: FilaConTerritorio): TenedorResueltoDTO | null {
  if (fila.misioneroActual) return personaResuelta(fila.misioneroActual);

  const { matrimonioActual: par, esposoA: a, esposoB: b } = fila;
  if (par && a && b) return matrimonioResuelto(par, a, b);

  return null;
}

async function leerVarias(
  consulta: PromiseLike<FilaConTerritorio[]>,
): Promise<PeregrinaConTerritorio[]> {
  return (await consulta).map(aPeregrinaConTerritorio);
}

async function leerUna(
  consulta: PromiseLike<FilaConTerritorio[]>,
): Promise<PeregrinaConTerritorio | undefined> {
  const [fila] = await consulta;
  return fila ? aPeregrinaConTerritorio(fila) : undefined;
}

/** *Libre* es que no la tenga **nadie**: las dos columnas en null. */
const SIN_TENEDOR = and(
  isNull(peregrina.misioneroActualId),
  isNull(peregrina.matrimonioActualId),
);

const CON_TENEDOR = or(
  isNotNull(peregrina.misioneroActualId),
  isNotNull(peregrina.matrimonioActualId),
);

/**
 * The shared filters as SQL, used by the list and every aggregate so the
 * tablero and the listado cannot disagree (ADR 0007).
 */
function condicionDeFiltros(filtros: FiltrosDeInventario): (SQL | undefined)[] {
  return [
    filtros.estado ? eq(peregrina.estado, filtros.estado) : undefined,
    filtros.modalidad ? eq(peregrina.modalidad, filtros.modalidad) : undefined,
    filtros.tipo ? eq(peregrina.tipo, filtros.tipo) : undefined,
    filtros.diocesisLocalidadId
      ? eq(peregrina.diocesisLocalidadId, filtros.diocesisLocalidadId)
      : undefined,
    filtros.region ? eq(diocesisLocalidad.region, filtros.region) : undefined,
    condicionDeIdentificacion(filtros.identificacion),
    filtros.tenencia === "libre"
      ? SIN_TENEDOR
      : filtros.tenencia === "asignada"
        ? CON_TENEDOR
        : undefined,
    condicionDeTenedor(filtros.misionero),
  ];
}

/**
 * Las dos columnas y no `IDENTIFICACION`: una imagen vieja que ya recibió su
 * Código se sigue encontrando por su Numeración anterior. The Código side is
 * normalised, so «CBA JOV 0012» as painted finds «CBA JOV 00012».
 */
function condicionDeIdentificacion(termino: string | undefined): SQL | undefined {
  if (!termino) return undefined;
  return or(
    ilike(peregrina.codigo, `%${normalizarCodigo(termino)}%`),
    ilike(peregrina.numeracionAnterior, `%${termino.replace(/\s+/g, " ")}%`),
  );
}

/**
 * Quién la tiene, por nombre: el Misionero, o cualquiera de los dos esposos,
 * así «Benítez» encuentra la imagen de «Ana Álvarez y Juan Benítez» (ADR 0010).
 */
function condicionDeTenedor(termino: string | undefined): SQL | undefined {
  return coincideAlgunNombre(termino, misionero, esposoA, esposoB);
}

/**
 * Su Código si tiene uno, y si no, su Numeración anterior (ADR 0012). Una
 * expresión y no una columna, para que no haya un tercer valor que mantener.
 */
export const IDENTIFICACION = sql<string>`coalesce(${peregrina.codigo}, ${peregrina.numeracionAnterior})`;

/**
 * El orden de toda lista de imágenes. Desempata por id porque la Numeración
 * anterior se repite entre Diócesis, y un `order by` que empata es cómo un
 * `offset` se saltea filas en silencio (ADR 0008).
 */
const POR_IDENTIFICACION = [asc(IDENTIFICACION), asc(peregrina.id)] as const;

/** Counts, never rows. `count(*)` comes back as `bigint`, hence the cast. */
const TOTAL = sql<number>`cast(count(*) as int)`;

/** What an aggregate may group by: a column, or an expression over one. */
type CamposAgregados = Record<
  string,
  PgColumn | SQL<string> | SQL<number> | SQL<number | null>
>;

/**
 * The aggregate `from`. The holder joins are `left` on unique keys, so they never
 * drop or multiply a row, and they must mirror `conTerritorio()` (ADR 0007).
 */
function agregando<T extends CamposAgregados>(campos: T) {
  return conexion()
    .select({ ...campos, total: TOTAL })
    .from(peregrina)
    .innerJoin(
      diocesisLocalidad,
      eq(diocesisLocalidad.id, peregrina.diocesisLocalidadId),
    )
    .leftJoin(misionero, eq(misionero.id, peregrina.misioneroActualId))
    .leftJoin(matrimonio, eq(matrimonio.id, peregrina.matrimonioActualId))
    .leftJoin(esposoA, eq(esposoA.id, matrimonio.misioneroAId))
    .leftJoin(esposoB, eq(esposoB.id, matrimonio.misioneroBId));
}

/** The filters as one `where` — the one every aggregate and the list share. */
function condiciones(filtros: FiltrosDeInventario) {
  return and(...condicionDeFiltros(filtros));
}

/**
 * There is no baja to exclude: a Peregrina exists until it is borrada (ADR 0014).
 * `misioneroActualId` and `matrimonioActualId` are absent from every write here:
 * only `AsignacionRepository` writes them.
 */
export class PeregrinaRepository {
  // ── Reads ──────────────────────────────────────────────────────────────────

  static async findById(
    id: string,
  ): Promise<PeregrinaConTerritorio | undefined> {
    return leerUna(conTerritorio().where(eq(peregrina.id, id)).limit(1));
  }

  /**
   * One past the highest Código written with these letters, wherever the image
   * carrying it is filed now: an image that moved takes its Código with it.
   */
  static async nextCodigoNum(
    abreviatura: string,
    modalidad: Modalidad,
  ): Promise<number> {
    const [result] = await conexion()
      .select({ maxNum: max(peregrina.codigoNum) })
      .from(peregrina)
      .where(like(peregrina.codigo, `${abreviatura} ${modalidad} %`));
    return (result?.maxNum ?? 0) + 1;
  }

  // ── Writes ─────────────────────────────────────────────────────────────────

  /**
   * Several at once, inside a transaction somebody else opened — a planilla
   * (ADR 0017). The ids come in with the rows, for the Asignación that follows.
   * The unique index on `codigo` still refuses a Código that somebody registered
   * in the meantime; `codigoRepetidoEn` reads which one.
   */
  static async insertarVariasEn(
    tx: Transaccion,
    filas: (NewPeregrinaRow & { id: string })[],
  ): Promise<void> {
    if (filas.length === 0) return;
    await tx.insert(peregrina).values(filas);
  }

  static async create(data: NewPeregrinaRow): Promise<PeregrinaConTerritorio> {
    const [row] = await conexion().insert(peregrina).values(data).returning();
    if (!row) throw new Error("Failed to insert peregrina");
    const creada = await PeregrinaRepository.findById(row.id);
    if (!creada) throw new Error(`Peregrina not found: ${row.id}`);
    return creada;
  }

  static async update(
    id: string,
    data: Partial<
      Omit<
        PeregrinaRow,
        | "id"
        | "createdById"
        | "createdAt"
        | "misioneroActualId"
        | "matrimonioActualId"
      >
    >,
  ): Promise<PeregrinaConTerritorio> {
    const [row] = await conexion()
      .update(peregrina)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(peregrina.id, id))
      .returning();
    if (!row) throw new Error(`Peregrina not found: ${id}`);
    const actualizada = await PeregrinaRepository.findById(row.id);
    if (!actualizada) throw new Error(`Peregrina not found: ${row.id}`);
    return actualizada;
  }

  /**
   * Da su Código a una imagen que sólo tenía Numeración anterior (ADR 0012).
   * `undefined` means it already had one; the predicate makes that race-free.
   */
  static async ponerCodigo(
    id: string,
    codigo: string,
    codigoNum: number,
  ): Promise<PeregrinaRow | undefined> {
    const [row] = await conexion()
      .update(peregrina)
      .set({ codigo, codigoNum, updatedAt: new Date() })
      .where(and(eq(peregrina.id, id), isNull(peregrina.codigo)))
      .returning();
    return row;
  }

  /**
   * The images carrying any of these Códigos, wherever they are — a planilla
   * names images by what is written on them (ADR 0017).
   */
  static async findByCodigos(
    codigos: readonly string[],
  ): Promise<PeregrinaConTerritorio[]> {
    if (codigos.length === 0) return [];
    return leerVarias(
      conTerritorio().where(inArray(peregrina.codigo, [...codigos])),
    );
  }

  /**
   * The images carrying any of these Numeraciones anteriores, in every
   * Diócesis/Localidad: it is not unique (ADR 0012), so which Diócesis counts is
   * the caller's to say.
   */
  static async findByNumeracionesAnteriores(
    numeraciones: readonly string[],
  ): Promise<PeregrinaConTerritorio[]> {
    if (numeraciones.length === 0) return [];
    return leerVarias(
      conTerritorio().where(
        inArray(peregrina.numeracionAnterior, [...numeraciones]),
      ),
    );
  }

  /** The images these Misioneros have, on their own or with their spouse. */
  static async findACargoDe(
    misioneroIds: readonly string[],
  ): Promise<PeregrinaConTerritorio[]> {
    if (misioneroIds.length === 0) return [];
    const ids = [...misioneroIds];
    return leerVarias(
      conTerritorio().where(
        or(
          inArray(peregrina.misioneroActualId, ids),
          inArray(esposoA.id, ids),
          inArray(esposoB.id, ids),
        ),
      ),
    );
  }

  /**
   * Whether a Código is already written on some image — the unique index covers
   * every row, so this does too: a Código is unique across the country.
   */
  static async existeCodigo(
    codigo: string,
    exceptoId?: string,
  ): Promise<boolean> {
    const [fila] = await conexion()
      .select({ id: peregrina.id })
      .from(peregrina)
      .where(
        and(
          eq(peregrina.codigo, codigo),
          exceptoId ? ne(peregrina.id, exceptoId) : undefined,
        ),
      )
      .limit(1);
    return fila !== undefined;
  }

  /**
   * Destroys an image and every Asignación it had (ADR 0014); runs inside the
   * caller's `enNombreDe`. `asignacion` is named in SQL because the module chain
   * runs peregrina → asignacion. Returns whether the image existed.
   */
  static async borrar(id: string): Promise<boolean> {
    return conexion().transaction(async (tx) => {
      await tx.execute(
        sql`delete from "asignacion" where "asignacion"."peregrina_id" = ${id}`,
      );
      const borradas = await tx
        .delete(peregrina)
        .where(eq(peregrina.id, id))
        .returning({ id: peregrina.id });
      return borradas.length > 0;
    });
  }

  // ── Agregaciones ───────────────────────────────────────────────────────────
  //
  // Every one takes the shared filters, so no figure can be asked a different
  // question than the list on the same screen.

  /** One number: how many images match, at all. */
  static async contarTotal(
    filtros: FiltrosDeInventario,
  ): Promise<number> {
    const [row] = await agregando({}).where(
      condiciones(filtros),
    );
    return row?.total ?? 0;
  }

  static async contarPorEstado(
    filtros: FiltrosDeInventario,
  ): Promise<{ estado: PeregrinaEstado; total: number }[]> {
    return agregando({ estado: peregrina.estado })
      .where(condiciones(filtros))
      .groupBy(peregrina.estado);
  }

  static async contarPorModalidad(
    filtros: FiltrosDeInventario,
  ): Promise<{ modalidad: Modalidad; total: number }[]> {
    return agregando({ modalidad: peregrina.modalidad })
      .where(condiciones(filtros))
      .groupBy(peregrina.modalidad);
  }

  /** The Diócesis side by side, biggest first, each with its Provincia. */
  static async contarPorDiocesisLocalidad(
    filtros: FiltrosDeInventario,
  ): Promise<
    {
      diocesisLocalidadId: string;
      nombre: string;
      provincia: string;
      total: number;
    }[]
  > {
    return agregando({
      diocesisLocalidadId: diocesisLocalidad.id,
      nombre: diocesisLocalidad.nombre,
      provincia: provincia.nombre,
    })
      .innerJoin(provincia, eq(provincia.id, diocesisLocalidad.provinciaId))
      .where(condiciones(filtros))
      .groupBy(diocesisLocalidad.id, diocesisLocalidad.nombre, provincia.nombre)
      .orderBy(desc(TOTAL), asc(diocesisLocalidad.nombre));
  }

  /** Biggest first, grouped through the Diócesis (ADR 0005). */
  static async contarPorProvincia(
    filtros: FiltrosDeInventario,
  ): Promise<{ provinciaId: string; nombre: string; total: number }[]> {
    return agregando({ provinciaId: provincia.id, nombre: provincia.nombre })
      .innerJoin(provincia, eq(provincia.id, diocesisLocalidad.provinciaId))
      .where(condiciones(filtros))
      .groupBy(provincia.id, provincia.nombre)
      .orderBy(desc(TOTAL), asc(provincia.nombre));
  }

  /**
   * Las imágenes que alguien tiene, por el quinquenio de la Fecha de consagración
   * de quien la tiene. Un Matrimonio cuenta una vez, por el más antiguo de los
   * esposos (ADR 0010). `desde` null es «sin fecha cargada», y se devuelve.
   */
  static async contarPorQuinquenioDeConsagracion(
    filtros: FiltrosDeInventario,
  ): Promise<{ desde: number | null; total: number }[]> {
    // `least` ignores null, so one esposo's fecha is enough.
    const fechaDe = sql`coalesce(${misionero.fechaConsagracion}, least(${esposoA.fechaConsagracion}, ${esposoB.fechaConsagracion}))`;
    const anio = sql`cast(extract(year from ${fechaDe}) as int)`;
    const desde = sql<number | null>`(${anio} / 5) * 5`;
    return agregando({ desde })
      .where(and(condiciones(filtros), CON_TENEDOR))
      .groupBy(desde)
      .orderBy(sql`${desde} asc nulls last`);
  }

  /**
   * How many images nobody has right now — "no está afuera ahora", not "nunca
   * estuvo", which is an anti-join in `AsignacionRepository`.
   */
  static async contarSinTenencia(
    filtros: FiltrosDeInventario,
  ): Promise<number> {
    // Filtered to the ones somebody has, none is free (ADR 0007).
    if (filtros.tenencia === "asignada") return 0;
    return PeregrinaRepository.contarTotal({
      ...filtros,
      tenencia: "libre",
    });
  }

  /** The filtered listado. Without `paginacion`, every matching row. */
  static async findFiltradas(
    filtros: FiltrosDeInventario,
    paginacion?: { limit: number; offset: number },
  ): Promise<PeregrinaConTerritorio[]> {
    const consulta = conTerritorio()
      .where(condiciones(filtros))
      .orderBy(...POR_IDENTIFICACION);

    return leerVarias(
      paginacion
        ? consulta.limit(paginacion.limit).offset(paginacion.offset)
        : consulta,
    );
  }
}

const CLAVE_CODIGO = "peregrina_codigo_unique";

/**
 * The Código the unique index just refused, or null (ADR 0013). Drizzle wraps
 * the driver's error, so this walks the `cause` chain.
 */
export function codigoRepetidoEn(error: unknown): string | null {
  for (let actual: unknown = error; actual instanceof Error; actual = actual.cause) {
    const { code, constraint, detail } = actual as {
      code?: unknown;
      constraint?: unknown;
      detail?: unknown;
    };
    if (code === "23505" && constraint === CLAVE_CODIGO) {
      const m = typeof detail === "string" ? /=\((.*)\)/.exec(detail) : null;
      return m?.[1] ?? "ese";
    }
  }
  return null;
}
