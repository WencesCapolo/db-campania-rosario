import { beforeEach, describe, expect, it } from "vitest";
import { PeregrinaService } from "./peregrina.service";
import {
  crearActor,
  crearPeregrinaDirecta,
  crearTerritorioDePrueba,
  type TerritorioDePrueba,
} from "@/test/factories";
import { FILAS_POR_PAGINA } from "@/lib/paginacion";
import type { CurrentUser } from "@/modules/user/user.types";
import type { PeregrinaDTO } from "./peregrina.types";

/**
 * The three ways a paginated list lies (ADR 0008): a row on two pages or none,
 * a total that is the page size, and a page past the end answered with nothing.
 */

let territorio: TerritorioDePrueba;
let asesor: CurrentUser;

/** Enough to need three pages, so a middle page exists to get wrong. */
const CUANTAS = FILAS_POR_PAGINA * 2 + 5;

async function sembrar(
  cuantas: number,
  diocesisLocalidadId: string
): Promise<void> {
  for (let i = 0; i < cuantas; i += 1) {
    await crearPeregrinaDirecta({
      diocesisLocalidadId,
      createdById: asesor.id,
      modalidad: i % 5 === 0 ? "FAM" : "JOV",
    });
  }
}

async function todasLasPaginas(
  actor: CurrentUser,
  filtros = {}
): Promise<PeregrinaDTO[]> {
  const primera = await PeregrinaService.listPagina(actor, filtros, 1);
  const filas = [...primera.filas];

  for (let n = 2; n <= primera.paginas; n += 1) {
    const pagina = await PeregrinaService.listPagina(actor, filtros, n);
    filas.push(...pagina.filas);
  }

  return filas;
}

beforeEach(async () => {
  territorio = await crearTerritorioDePrueba();
  asesor = await crearActor({ rol: "asesor_nacional" });
});

describe("las páginas cubren el listado exactamente una vez", () => {
  it("ninguna fila se repite ni se pierde entre páginas", async () => {
    await sembrar(CUANTAS, territorio.villaMaria.id);

    const paginadas = await todasLasPaginas(asesor);
    const completas = await PeregrinaService.listFiltradas(asesor, {});

    // The pages must partition the unpaginated read. An `order by` that ties
    // shows one Código twice here and drops another.
    expect(paginadas.map((p) => p.codigo)).toEqual(
      completas.map((p) => p.codigo)
    );
    expect(new Set(paginadas.map((p) => p.id)).size).toBe(CUANTAS);
  });
});

describe("el total es del conjunto, no de la página", () => {
  it("cuenta todo lo que coincide mientras devuelve una página", async () => {
    await sembrar(CUANTAS, territorio.villaMaria.id);

    const pagina = await PeregrinaService.listPagina(asesor, {}, 1);

    // `filas.length` would make it 20 for a Diócesis with 45 images.
    expect(pagina.total).toBe(CUANTAS);
    expect(pagina.filas.length).toBeLessThan(pagina.total);
  });

  it("el total sigue a los filtros, y las páginas con él", async () => {
    await sembrar(CUANTAS, territorio.villaMaria.id);

    const fam = await PeregrinaService.listPagina(
      asesor,
      { modalidad: "FAM" },
      1
    );

    // Every fifth seeded image is FAM. A total that ignored the filter would
    // offer three pages of which two came back empty.
    const esperadas = Math.ceil(CUANTAS / 5);
    expect(fam.total).toBe(esperadas);
    expect(fam.paginas).toBe(1);
    expect(fam.filas).toHaveLength(esperadas);
    expect(fam.filas.every((p) => p.modalidad === "FAM")).toBe(true);
  });

  it("un listado vacío tiene una página, no cero", async () => {
    const vacio = await PeregrinaService.listPagina(asesor, {}, 1);

    // "Página 1 de 0" would be the heading of the empty state. An empty listado
    // still has a first page: it is the page that says nothing matched.
    expect(vacio).toMatchObject({ total: 0, paginas: 1, pagina: 1, filas: [] });
  });
});

describe("una página que no existe", () => {
  it("se recorta a la última en lugar de devolver nada", async () => {
    await sembrar(CUANTAS, territorio.villaMaria.id);

    const pedida = await PeregrinaService.listPagina(asesor, {}, 99);
    const ultima = await PeregrinaService.listPagina(asesor, {}, 3);

    // A bookmark taken before images were borradas. An empty list would read
    // as "there is nothing here", which is a lie about the data.
    expect(pedida.pagina).toBe(3);
    expect(pedida.filas.map((p) => p.codigo)).toEqual(
      ultima.filas.map((p) => p.codigo)
    );
  });
});

