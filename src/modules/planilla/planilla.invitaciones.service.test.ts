import { beforeEach, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { PlanillaDeInvitacionesService } from "./planilla.invitaciones.service";
import { COLUMNAS_DE_INVITACION } from "./planilla.types";
import { InvitacionService } from "@/modules/invitacion/invitacion.service";
import {
  crearActor,
  crearTerritorioDePrueba,
  type TerritorioDePrueba,
} from "@/test/factories";
import type { CurrentUser } from "@/modules/user/user.types";
import { NoAutorizadoError, ValidacionError } from "@/lib/errors";

/**
 * ADR 0018 — invitar en tanda. Todo o nada, como la planilla de Misioneros:
 * una fila mal y no se invita a nadie.
 */

let territorio: TerritorioDePrueba;
let admin: CurrentUser;
let asesor: CurrentUser;

beforeEach(async () => {
  territorio = await crearTerritorioDePrueba();
  admin = await crearActor({ rol: "admin" });
  asesor = await crearActor({ rol: "asesor_nacional" });
});

type Fila = [correo: string, rol: string, diocesis?: string];

async function planilla(filas: Fila[]) {
  const libro = new ExcelJS.Workbook();
  const ws = libro.addWorksheet("Invitaciones");
  ws.addRow(Object.values(COLUMNAS_DE_INVITACION));
  for (const f of filas) ws.addRow([f[0], f[1], f[2] ?? null]);
  return Buffer.from(await libro.xlsx.writeBuffer());
}

async function pendientes() {
  return InvitacionService.listarPendientes(admin);
}

describe("invitar con una planilla", () => {
  it("crea todas las invitaciones, cada una con su Diócesis/Localidad", async () => {
    const creadas = await PlanillaDeInvitacionesService.importar(
      asesor,
      await planilla([
        ["Ana@Gmail.com ", "Responsable Diocesano", "Villa María (Córdoba)"],
        ["juan@gmail.com", "Dirigente Joven", "Zapala"],
      ])
    );

    expect(creadas).toBe(2);
    expect(
      (await pendientes())
        .map((i) => [i.email, i.rol, i.diocesisLocalidadId, i.invitadaPorId])
        .sort()
    ).toEqual([
      ["ana@gmail.com", "responsable_diocesano", territorio.villaMaria.id, asesor.id],
      ["juan@gmail.com", "dirigente_joven", territorio.zapala.id, asesor.id],
    ]);
  });

  it("una fila mal y no se invita a nadie: el mismo correo dos veces es un error en las dos", async () => {
    const archivo = await planilla([
      ["ana@gmail.com", "Responsable Diocesano", "Villa María (Córdoba)"],
      ["ANA@gmail.com", "Dirigente Joven", "Zapala"],
      ["pedro@gmail.com", "Responsable Diocesano", "Río Cuarto (Córdoba)"],
    ]);

    const revision = await PlanillaDeInvitacionesService.revisar(asesor, archivo);
    expect(revision.lista).toBe(false);
    expect(revision.filas.map((f) => f.errores.length > 0)).toEqual([true, true, false]);

    await expect(PlanillaDeInvitacionesService.importar(asesor, archivo)).rejects.toThrow(
      ValidacionError
    );
    expect(await pendientes()).toEqual([]);
  });

  it("un Responsable Diocesano sin Diócesis/Localidad es un error", async () => {
    const revision = await PlanillaDeInvitacionesService.revisar(
      asesor,
      await planilla([["ana@gmail.com", "Responsable Diocesano"]])
    );

    expect(revision.lista).toBe(false);
    expect(revision.filas[0]?.errores).toEqual(["Elegí la Diócesis/Localidad."]);
  });

  it("un rol que el Actor no reparte se rechaza, y no se invita a nadie", async () => {
    const archivo = await planilla([
      ["ana@gmail.com", "Responsable Diocesano", "Villa María (Córdoba)"],
      ["colega@gmail.com", "Asesor Nacional"],
    ]);

    await expect(PlanillaDeInvitacionesService.importar(asesor, archivo)).rejects.toThrow(
      NoAutorizadoError
    );
    expect(await pendientes()).toEqual([]);
  });
});
