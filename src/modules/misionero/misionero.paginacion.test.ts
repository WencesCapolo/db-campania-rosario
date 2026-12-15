import { beforeEach, describe, expect, it } from "vitest";
import { MisioneroService } from "./misionero.service";
import {
  crearActor,
  crearMisioneroDirecto,
  crearTerritorioDePrueba,
  type TerritorioDePrueba,
} from "@/test/factories";
import { FILAS_POR_PAGINA } from "@/lib/paginacion";
import type { CurrentUser } from "@/modules/user/user.types";
import type { TenedorDTO } from "./matrimonio.types";

/** The listado answers in Tenedores (ADR 0010). */
function idDe(fila: TenedorDTO): string {
  return fila.tipo === "persona" ? fila.persona.id : fila.matrimonio.id;
}

function apellidoDe(fila: TenedorDTO): string {
  return fila.tipo === "persona"
    ? fila.persona.apellido
    : fila.matrimonio.misioneroA.apellido;
}

/**
 * Apellido and nombre are not unique, so the tiebreaker (ADR 0008) is asserted
 * with people who share a name exactly.
 */

let territorio: TerritorioDePrueba;
let asesor: CurrentUser;

const CUANTOS = FILAS_POR_PAGINA + 5;

async function sembrarHomonimos(
  cuantos: number,
  diocesisLocalidadId: string
): Promise<void> {
  for (let i = 0; i < cuantos; i += 1) {
    await crearMisioneroDirecto({
      diocesisLocalidadId,
      createdById: asesor.id,
      nombre: "María",
      apellido: "Gómez",
    });
  }
}

async function idsDeTodasLasPaginas(
  actor: CurrentUser,
  filtros = {}
): Promise<string[]> {
  const primera = await MisioneroService.listPagina(actor, filtros, 1);
  const ids = primera.filas.map(idDe);

  for (let n = 2; n <= primera.paginas; n += 1) {
    const pagina = await MisioneroService.listPagina(actor, filtros, n);
    ids.push(...pagina.filas.map(idDe));
  }

  return ids;
}

beforeEach(async () => {
  territorio = await crearTerritorioDePrueba();
  asesor = await crearActor({ rol: "asesor_nacional" });
});

describe("un apellido repetido no rompe las páginas", () => {
  it("veinticinco homónimos aparecen una vez cada uno", async () => {
    await sembrarHomonimos(CUANTOS, territorio.villaMaria.id);

    const ids = await idsDeTodasLasPaginas(asesor);

    // Nombre and apellido are identical for all of them, so the whole assertion
    // rests on the `id` tiebreaker. Without it the planner is free to return a
    // different order per query and the offset skips people silently.
    expect(ids).toHaveLength(CUANTOS);
    expect(new Set(ids).size).toBe(CUANTOS);
  });
});

describe("el total es del conjunto, no de la página", () => {
  it("cuenta a todos mientras devuelve una página", async () => {
    await sembrarHomonimos(CUANTOS, territorio.villaMaria.id);

    const pagina = await MisioneroService.listPagina(asesor, {}, 1);

    expect(pagina.total).toBe(CUANTOS);
    expect(pagina.filas).toHaveLength(FILAS_POR_PAGINA);
    expect(pagina.paginas).toBe(2);
  });

  it("la búsqueda por nombre cuenta lo que la búsqueda encuentra", async () => {
    await sembrarHomonimos(CUANTOS, territorio.villaMaria.id);
    await crearMisioneroDirecto({
      diocesisLocalidadId: territorio.villaMaria.id,
      createdById: asesor.id,
      nombre: "Ana",
      apellido: "Quiroga",
    });

    const pagina = await MisioneroService.listPagina(asesor, { q: "quiroga" }, 1);

    // The count and the rows come from one predicate.
    expect(pagina.total).toBe(1);
    expect(pagina.paginas).toBe(1);
    expect(pagina.filas).toHaveLength(1);

    const fila = pagina.filas[0];
    expect(fila && apellidoDe(fila)).toBe("Quiroga");
  });

  it("una página que no existe se recorta a la última", async () => {
    await sembrarHomonimos(CUANTOS, territorio.villaMaria.id);

    const pedida = await MisioneroService.listPagina(asesor, {}, 40);

    expect(pedida.pagina).toBe(2);
    expect(pedida.filas).toHaveLength(CUANTOS - FILAS_POR_PAGINA);
  });
});

