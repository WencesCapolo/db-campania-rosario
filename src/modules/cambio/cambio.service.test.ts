import { beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { NoAutorizadoError } from "@/lib/errors";
import { AsignacionService } from "@/modules/asignacion/asignacion.service";
import { InvitacionService } from "@/modules/invitacion/invitacion.service";
import { MisioneroService } from "@/modules/misionero/misionero.service";
import { PeregrinaService } from "@/modules/peregrina/peregrina.service";
import { TerritorioService } from "@/modules/territorio/territorio.service";
import type { CurrentUser } from "@/modules/user/user.types";
import { crearActor, crearTerritorioDePrueba, type TerritorioDePrueba } from "@/test/factories";
import { CambioService } from "./cambio.service";

let territorio: TerritorioDePrueba;
let admin: CurrentUser;

beforeEach(async () => {
  territorio = await crearTerritorioDePrueba();
  admin = await crearActor({ rol: "admin" });
  // Las fábricas escriben sin pasar por un servicio; lo que se mira es lo que sigue.
  await db.execute(sql`delete from cambio`);
});

describe("el registro de cambios", () => {
  it("firma cada escritura con su Usuario, borrado incluido", async () => {
    await TerritorioService.crearProvincia(admin, { nombre: "Santa Fe", abreviatura: "SFE" });
    await InvitacionService.invitar(admin, { email: "nueva@ejemplo.test", rol: "asesor_nacional" });
    const misionero = await MisioneroService.create(admin, {
      nombre: "Juan",
      apellido: "Gómez",
      telefono: null,
      centroTipo: null,
      centroNombre: null,
      fechaConsagracion: null,
      diocesisLocalidadId: territorio.villaMaria.id,
    });
    const peregrina = await PeregrinaService.create(admin, {
      tipo: "peregrina",
      modalidad: "JOV",
      diocesisLocalidadId: territorio.villaMaria.id,
    });
    await AsignacionService.asignar(admin, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: misionero.id },
      nota: null,
    });
    await PeregrinaService.borrar(admin, peregrina.id);

    const filas = await db.execute<{ usuario_id: string | null; tabla: string; operacion: string }>(
      sql`select usuario_id, tabla, operacion from cambio`
    );

    expect(filas.rows.every((f) => f.usuario_id === admin.id)).toBe(true);
    expect(new Set(filas.rows.map((f) => f.tabla))).toEqual(
      new Set(["provincia", "invitacion", "misionero", "peregrina", "asignacion"])
    );
    expect(filas.rows.filter((f) => f.operacion === "borrado").map((f) => f.tabla).sort()).toEqual([
      "asignacion",
      "peregrina",
    ]);
  });

  it("sólo lo leen los rols que configuran", async () => {
    const responsable = await crearActor({ rol: "responsable_diocesano", diocesisLocalidadId: territorio.villaMaria.id });

    await expect(CambioService.listPagina(responsable, {})).rejects.toThrow(NoAutorizadoError);
    await expect(CambioService.listPagina(admin, {})).resolves.toMatchObject({ pagina: 1 });
  });
});
