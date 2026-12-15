import { conexion } from "@/db/unidad-de-trabajo";
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { matrimonio } from "./matrimonio.schema";
import type { MatrimonioRow, NewMatrimonioRow } from "./matrimonio.schema";
import { misionero } from "./misionero.schema";
import type { NewMisioneroRow } from "./misionero.schema";
import {
  diocesisLocalidad,
  provincia,
} from "@/modules/territorio/territorio.schema";
import type {
  MisioneroConTerritorio,
  OpcionesDeLectura,
} from "./misionero.repository";
// ↑ Types only: `misionero.repository` imports this file for a value, so a value
//   import back would close a runtime cycle.

/**
 * Both spouses resolved, each with their own territory: B's is joined rather
 * than assumed equal to A's, so a read says what is stored.
 */
export interface MatrimonioConEsposos {
  matrimonio: MatrimonioRow;
  esposoA: MisioneroConTerritorio;
  esposoB: MisioneroConTerritorio;
}

/** Everything one submit of the Matrimonio form has to write. */
export interface NuevoMatrimonio {
  esposoA: NewMisioneroRow;
  esposoB: NewMisioneroRow;
  matrimonio: Omit<NewMatrimonioRow, "misioneroAId" | "misioneroBId">;
}

// ── Aliases ───────────────────────────────────────────────────────────────────

const esposoA = alias(misionero, "esposo_a");
const esposoB = alias(misionero, "esposo_b");
const diocesisA = alias(diocesisLocalidad, "diocesis_a");
const provinciaA = alias(provincia, "provincia_a");
const diocesisB = alias(diocesisLocalidad, "diocesis_b");
const provinciaB = alias(provincia, "provincia_b");

function conEsposos() {
  return conexion()
    .select({
      matrimonio,
      esposoA,
      diocesisA,
      provinciaA,
      esposoB,
      diocesisB,
      provinciaB,
    })
    .from(matrimonio)
    .innerJoin(esposoA, eq(esposoA.id, matrimonio.misioneroAId))
    .innerJoin(diocesisA, eq(diocesisA.id, esposoA.diocesisLocalidadId))
    .innerJoin(provinciaA, eq(provinciaA.id, diocesisA.provinciaId))
    .innerJoin(esposoB, eq(esposoB.id, matrimonio.misioneroBId))
    .innerJoin(diocesisB, eq(diocesisB.id, esposoB.diocesisLocalidadId))
    .innerJoin(provinciaB, eq(provinciaB.id, diocesisB.provinciaId));
}

function armar(fila: {
  matrimonio: MatrimonioRow;
  esposoA: typeof misionero.$inferSelect;
  diocesisA: typeof diocesisLocalidad.$inferSelect;
  provinciaA: typeof provincia.$inferSelect;
  esposoB: typeof misionero.$inferSelect;
  diocesisB: typeof diocesisLocalidad.$inferSelect;
  provinciaB: typeof provincia.$inferSelect;
}): MatrimonioConEsposos {
  return {
    matrimonio: fila.matrimonio,
    esposoA: {
      misionero: fila.esposoA,
      diocesis: fila.diocesisA,
      provincia: fila.provinciaA,
    },
    esposoB: {
      misionero: fila.esposoB,
      diocesis: fila.diocesisB,
      provincia: fila.provinciaB,
    },
  };
}

/** The baja exclusion, unless asked for, plus whatever the read narrows by. */
function vigentes(opts: OpcionesDeLectura, ...extras: (SQL | undefined)[]) {
  return and(
    opts.incluirBajas ? undefined : isNull(matrimonio.bajaAt),
    ...extras
  );
}

export class MatrimonioRepository {
  // ── Reads ──────────────────────────────────────────────────────────────────

  /** Pass `incluirBajas` to reach one given de baja. */
  static async findById(
    id: string,
    opts: OpcionesDeLectura = {}
  ): Promise<MatrimonioConEsposos | undefined> {
    const [row] = await conEsposos()
      .where(vigentes(opts, eq(matrimonio.id, id)))
      .limit(1);
    return row ? armar(row) : undefined;
  }

  /**
   * The **active** Matrimonio this person is half of, or null — behind "a
   * married Misionero never holds an image alone" (ADR 0010). Either spouse
   * matches; couples given de baja never do.
   */
  static async deMisionero(
    misioneroId: string
  ): Promise<MatrimonioRow | null> {
    const [row] = await conexion()
      .select({ matrimonio })
      .from(matrimonio)
      .where(
        vigentes(
          {},
          or(
            eq(matrimonio.misioneroAId, misioneroId),
            eq(matrimonio.misioneroBId, misioneroId)
          )
        )
      )
      .limit(1);
    return row?.matrimonio ?? null;
  }

  /** Hydration for the roster's marriage leg: neither filters nor sorts. */
  static async findByIds(
    ids: string[],
    opts: OpcionesDeLectura = {}
  ): Promise<MatrimonioConEsposos[]> {
    if (ids.length === 0) return [];
    const filas = await conEsposos().where(
      vigentes(opts, inArray(matrimonio.id, ids))
    );
    return filas.map(armar);
  }

  // ── Writes ─────────────────────────────────────────────────────────────────

  /** Two Misioneros and one Matrimonio, or none; runs inside the caller's `enNombreDe`. */
  static async crear(datos: NuevoMatrimonio): Promise<string> {
    return conexion().transaction(async (tx) => {
      const [a] = await tx
        .insert(misionero)
        .values(datos.esposoA)
        .returning({ id: misionero.id });
      if (!a) throw new Error("Failed to insert esposo A");

      const [b] = await tx
        .insert(misionero)
        .values(datos.esposoB)
        .returning({ id: misionero.id });
      if (!b) throw new Error("Failed to insert esposo B");

      const [fila] = await tx
        .insert(matrimonio)
        .values({ ...datos.matrimonio, misioneroAId: a.id, misioneroBId: b.id })
        .returning({ id: matrimonio.id });
      if (!fila) throw new Error("Failed to insert matrimonio");

      return fila.id;
    });
  }

  /** What the couple shares and each spouse's own data, all or nothing; runs inside the caller's `enNombreDe`. */
  static async actualizar(
    id: string,
    datos: {
      matrimonio?: Partial<
        Omit<MatrimonioRow, "id" | "createdById" | "createdAt" | "bajaAt">
      >;
      esposoA?: { id: string; cambios: Partial<NewMisioneroRow> };
      esposoB?: { id: string; cambios: Partial<NewMisioneroRow> };
    }
  ): Promise<void> {
    await conexion().transaction(async (tx) => {
      for (const esposo of [datos.esposoA, datos.esposoB]) {
        if (!esposo || Object.keys(esposo.cambios).length === 0) continue;
        await tx
          .update(misionero)
          .set({ ...esposo.cambios, updatedAt: new Date() })
          .where(eq(misionero.id, esposo.id));
      }

      const [fila] = await tx
        .update(matrimonio)
        .set({ ...datos.matrimonio, updatedAt: new Date() })
        .where(eq(matrimonio.id, id))
        .returning({ id: matrimonio.id });
      if (!fila) throw new Error(`Matrimonio not found: ${id}`);
    });
  }

  /** Baja lógica; history keeps resolving to the couple. `undefined`: already de baja. */
  static async darDeBaja(id: string): Promise<MatrimonioRow | undefined> {
    const [row] = await conexion()
      .update(matrimonio)
      .set({ bajaAt: new Date(), updatedAt: new Date() })
      .where(and(eq(matrimonio.id, id), isNull(matrimonio.bajaAt)))
      .returning();
    return row;
  }
}
