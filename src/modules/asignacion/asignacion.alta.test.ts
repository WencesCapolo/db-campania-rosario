import { beforeEach, describe, expect, it } from "vitest";
import { MisioneroService } from "@/modules/misionero/misionero.service";
import { PeregrinaService } from "@/modules/peregrina/peregrina.service";
import {
  crearActor,
  crearMisioneroDirecto,
  crearPeregrinaDirecta,
  crearTerritorioDePrueba,
  type TerritorioDePrueba,
} from "@/test/factories";
import type { CurrentUser } from "@/modules/user/user.types";
import { altaConEntrega } from "./asignacion.alta";

let territorio: TerritorioDePrueba;
let asesor: CurrentUser;
let responsable: CurrentUser;

beforeEach(async () => {
  territorio = await crearTerritorioDePrueba();
  asesor = await crearActor({ rol: "asesor_nacional" });
  responsable = await crearActor({
    rol: "responsable_diocesano",
    diocesisLocalidadId: territorio.villaMaria.id,
  });
});

const persona = () => ({
  tipo: "persona" as const,
  datos: { nombre: "Lucía", apellido: "Gómez", diocesisLocalidadId: territorio.villaMaria.id },
});

describe("alta con entrega", () => {
  it("carga a la persona y una imagen nueva en su Diócesis/Localidad, ya a su cargo", async () => {
    const alta = await altaConEntrega(responsable, {
      quien: persona(),
      imagen: { tipo: "nueva", datos: { tipo: "peregrina", modalidad: "FAM" } },
    });

    const imagen = await PeregrinaService.getById(responsable, alta.asignacion!.peregrina.id);
    expect(imagen.diocesisLocalidad.id).toBe(territorio.villaMaria.id);
    expect(imagen.tenenciaActual?.id).toBe(alta.tenedor.id);
  });

  it("a un Matrimonio le entrega la imagen a la pareja, no a uno de los dos", async () => {
    const existente = await crearPeregrinaDirecta({
      diocesisLocalidadId: territorio.villaMaria.id,
      createdById: asesor.id,
    });

    const alta = await altaConEntrega(responsable, {
      quien: {
        tipo: "matrimonio",
        datos: {
          nombreA: "Ana",
          apellidoA: "Pérez",
          nombreB: "Juan",
          apellidoB: "Pérez",
          diocesisLocalidadId: territorio.villaMaria.id,
        },
      },
      imagen: { tipo: "existente", peregrinaId: existente.id },
    });

    expect(alta.tenedor.tipo).toBe("matrimonio");
    expect(alta.asignacion?.tenedor.tipo).toBe("matrimonio");
  });

  it("si la entrega se rechaza, la persona no queda cargada", async () => {
    const ajena = await crearPeregrinaDirecta({
      diocesisLocalidadId: territorio.zapala.id,
      createdById: asesor.id,
    });
    await crearMisioneroDirecto({ diocesisLocalidadId: territorio.villaMaria.id, createdById: asesor.id });

    await expect(
      altaConEntrega(asesor, {
        quien: persona(),
        imagen: { tipo: "existente", peregrinaId: ajena.id },
      })
    ).rejects.toThrow();

    expect((await MisioneroService.listPagina(asesor, {})).total).toBe(1);
  });
});
