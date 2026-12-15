import { beforeEach, describe, expect, it } from "vitest";
import { PeregrinaService } from "@/modules/peregrina/peregrina.service";
import { AsignacionService } from "@/modules/asignacion/asignacion.service";
import { MisioneroService } from "@/modules/misionero/misionero.service";
import { TerritorioService } from "@/modules/territorio/territorio.service";
import { InvitacionService } from "@/modules/invitacion/invitacion.service";
import { UserService } from "@/modules/user/user.service";
import { PlanillaService } from "@/modules/planilla/planilla.service";
import { COLUMNAS } from "@/modules/planilla/planilla.types";
import ExcelJS from "exceljs";
import {
  crearActor,
  crearMisioneroDirecto,
  crearPeregrinaDirecta,
  crearTerritorioDePrueba,
  type TerritorioDePrueba,
} from "@/test/factories";
import type { CurrentUser } from "@/modules/user/user.types";
import { NoAutorizadoError } from "@/lib/errors";

/**
 * ADR 0016 y 0018 — quién configura, qué Modalidad se carga, y dónde.
 *
 * Admin y Asesor Nacional configuran y ven el país. El Responsable Diocesano y
 * el Dirigente Joven leen y cargan sólo su Diócesis/Localidad; el primero, de
 * cualquier Modalidad; el segundo, sólo `JOV`.
 *
 * La mitad negativa es la que importa, como con el territorio antes: que el
 * Dirigente Joven pueda cargar una `JOV` pasa igual si puede cargar cualquiera.
 */

let territorio: TerritorioDePrueba;
let asesor: CurrentUser;
let responsable: CurrentUser;
let dirigente: CurrentUser;

beforeEach(async () => {
  territorio = await crearTerritorioDePrueba();
  asesor = await crearActor({ rol: "asesor_nacional" });
  responsable = await crearActor({ rol: "responsable_diocesano", diocesisLocalidadId: territorio.villaMaria.id });
  dirigente = await crearActor({ rol: "dirigente_joven", diocesisLocalidadId: territorio.villaMaria.id });
});

function imagen(modalidad: "JOV" | "FAM", diocesisLocalidadId?: string) {
  return crearPeregrinaDirecta({
    diocesisLocalidadId: diocesisLocalidadId ?? territorio.villaMaria.id,
    createdById: asesor.id,
    modalidad,
  });
}

function persona(diocesisLocalidadId?: string) {
  return crearMisioneroDirecto({
    diocesisLocalidadId: diocesisLocalidadId ?? territorio.villaMaria.id,
    createdById: asesor.id,
  });
}

describe("el Dirigente Joven lee todas las Modalidades de su Diócesis/Localidad", () => {
  it("lee una Peregrina de otra Modalidad", async () => {
    const fam = await imagen("FAM");

    const leida = await PeregrinaService.getById(dirigente, fam.id);

    expect(leida.modalidad).toBe("FAM");
  });

  it("el listado le trae todas las Modalidades de la suya y nada de otra", async () => {
    const jov = await imagen("JOV");
    const fam = await imagen("FAM");
    await imagen("FAM", territorio.zapala.id);

    const pagina = await PeregrinaService.listPagina(dirigente, {});

    expect(pagina.filas.map((p) => p.id).sort()).toEqual([jov.id, fam.id].sort());
  });

  it("carga y edita Misioneros de la suya", async () => {
    const creado = await MisioneroService.create(dirigente, {
      nombre: "Lucía",
      apellido: "Gómez",
      diocesisLocalidadId: territorio.villaMaria.id,
    });
    const editado = await MisioneroService.update(dirigente, creado.id, { apellido: "Pérez" });

    expect(editado.apellido).toBe("Pérez");
  });
});

describe("quien carga, sólo en su Diócesis/Localidad — ADR 0018", () => {
  for (const rol of ["responsable_diocesano", "dirigente_joven"] as const) {
    const actor = () => (rol === "responsable_diocesano" ? responsable : dirigente);

    it(`${rol}: NO lee una Peregrina ni un Misionero de otra`, async () => {
      const ajena = await imagen("JOV", territorio.zapala.id);
      const ajeno = await persona(territorio.zapala.id);

      await expect(PeregrinaService.getById(actor(), ajena.id)).rejects.toThrow(NoAutorizadoError);
      await expect(MisioneroService.getById(actor(), ajeno.id)).rejects.toThrow(NoAutorizadoError);
      expect((await MisioneroService.listPagina(actor(), {})).total).toBe(0);
    });

    it(`${rol}: NO pide por la dirección el listado de otra`, async () => {
      await expect(
        PeregrinaService.listPagina(actor(), { diocesisLocalidadId: territorio.zapala.id })
      ).rejects.toThrow(NoAutorizadoError);
    });

    it(`${rol}: NO registra en otra`, async () => {
      await expect(
        PeregrinaService.create(actor(), {
          tipo: "peregrina",
          modalidad: "JOV",
          diocesisLocalidadId: territorio.zapala.id,
        })
      ).rejects.toThrow(NoAutorizadoError);
      await expect(
        MisioneroService.create(actor(), {
          nombre: "Lucía",
          apellido: "Gómez",
          diocesisLocalidadId: territorio.zapala.id,
        })
      ).rejects.toThrow(NoAutorizadoError);

      expect((await PeregrinaService.listPagina(asesor, {})).total).toBe(0);
      expect((await MisioneroService.listPagina(asesor, {})).total).toBe(0);
    });

    it(`${rol}: NO edita ni borra una de otra, y queda intacta`, async () => {
      const ajena = await imagen("JOV", territorio.zapala.id);

      await expect(
        PeregrinaService.update(actor(), ajena.id, { estado: "en_reparacion" })
      ).rejects.toThrow(NoAutorizadoError);
      await expect(PeregrinaService.borrar(actor(), ajena.id)).rejects.toThrow(NoAutorizadoError);

      expect((await PeregrinaService.getById(asesor, ajena.id)).estado).toBe("activa");
    });

    it(`${rol}: NO muda una suya a otra, ni a un Misionero`, async () => {
      const suya = await imagen("JOV");
      const suyo = await persona();

      await expect(
        PeregrinaService.update(actor(), suya.id, { diocesisLocalidadId: territorio.zapala.id })
      ).rejects.toThrow(NoAutorizadoError);
      await expect(
        MisioneroService.update(actor(), suyo.id, { diocesisLocalidadId: territorio.zapala.id })
      ).rejects.toThrow(NoAutorizadoError);

      expect((await PeregrinaService.getById(asesor, suya.id)).diocesisLocalidad.id).toBe(
        territorio.villaMaria.id
      );
      expect((await MisioneroService.getById(asesor, suyo.id)).diocesisLocalidad.id).toBe(
        territorio.villaMaria.id
      );
    });

    it(`${rol}: NO ve qué imagen tiene alguien de otra, aunque pida por su id`, async () => {
      const ajena = await imagen("JOV", territorio.zapala.id);
      const ajeno = await persona(territorio.zapala.id);
      await AsignacionService.asignar(asesor, {
        peregrinaId: ajena.id,
        tenedor: { tipo: "persona", id: ajeno.id },
      });

      const [tenencia] = await AsignacionService.tenenciasDeTenedores(actor(), [
        { tipo: "persona", id: ajeno.id },
      ]);

      expect(tenencia?.peregrinas).toEqual([]);
    });

    it(`${rol}: NO entrega ni devuelve una de otra`, async () => {
      const ajena = await imagen("JOV", territorio.zapala.id);
      const ajeno = await persona(territorio.zapala.id);
      await AsignacionService.asignar(asesor, {
        peregrinaId: ajena.id,
        tenedor: { tipo: "persona", id: ajeno.id },
      });

      await expect(
        AsignacionService.devolver(actor(), { peregrinaId: ajena.id })
      ).rejects.toThrow(NoAutorizadoError);

      expect((await PeregrinaService.getById(asesor, ajena.id)).tenenciaActual?.id).toBe(ajeno.id);
    });
  }

  it("nadie entrega una imagen a alguien de otra Diócesis/Localidad, ni un Asesor", async () => {
    const jov = await imagen("JOV");
    const ajeno = await persona(territorio.zapala.id);

    await expect(
      AsignacionService.asignar(asesor, {
        peregrinaId: jov.id,
        tenedor: { tipo: "persona", id: ajeno.id },
      })
    ).rejects.toThrow(/misma Diócesis/);

    expect((await PeregrinaService.getById(asesor, jov.id)).tenenciaActual).toBeNull();
  });

  it("un Asesor muda una imagen libre, y NO una que alguien tiene", async () => {
    const libre = await imagen("JOV");
    const tenida = await imagen("JOV");
    await AsignacionService.asignar(asesor, {
      peregrinaId: tenida.id,
      tenedor: { tipo: "persona", id: (await persona()).id },
    });

    const mudada = await PeregrinaService.update(asesor, libre.id, {
      diocesisLocalidadId: territorio.zapala.id,
    });
    await expect(
      PeregrinaService.update(asesor, tenida.id, { diocesisLocalidadId: territorio.zapala.id })
    ).rejects.toThrow(/devolución/);

    expect(mudada.diocesisLocalidad.id).toBe(territorio.zapala.id);
  });
});

describe("el Dirigente Joven escribe sólo Jóvenes", () => {
  it("registra una JOV", async () => {
    const creada = await PeregrinaService.create(dirigente, {
      tipo: "peregrina",
      modalidad: "JOV",
      diocesisLocalidadId: territorio.villaMaria.id,
    });

    expect(creada.modalidad).toBe("JOV");
  });

  it("NO registra una FAM", async () => {
    await expect(
      PeregrinaService.create(dirigente, {
        tipo: "peregrina",
        modalidad: "FAM",
        diocesisLocalidadId: territorio.villaMaria.id,
      })
    ).rejects.toThrow(NoAutorizadoError);

    const pagina = await PeregrinaService.listPagina(asesor, {});
    expect(pagina.total).toBe(0);
  });

  it("NO edita una FAM, y queda intacta", async () => {
    const fam = await imagen("FAM");

    await expect(
      PeregrinaService.update(dirigente, fam.id, { estado: "en_reparacion" })
    ).rejects.toThrow(NoAutorizadoError);

    expect((await PeregrinaService.getById(asesor, fam.id)).estado).toBe("activa");
  });

  it("NO pasa una JOV a otra Modalidad", async () => {
    const jov = await imagen("JOV");

    await expect(
      PeregrinaService.update(dirigente, jov.id, { modalidad: "FAM" })
    ).rejects.toThrow(NoAutorizadoError);

    expect((await PeregrinaService.getById(asesor, jov.id)).modalidad).toBe("JOV");
  });

  it("NO trae una FAM a Jóvenes", async () => {
    const fam = await imagen("FAM");

    await expect(
      PeregrinaService.update(dirigente, fam.id, { modalidad: "JOV" })
    ).rejects.toThrow(NoAutorizadoError);
  });

  it("borra una JOV y NO borra una FAM", async () => {
    const jov = await imagen("JOV");
    const fam = await imagen("FAM");

    await PeregrinaService.borrar(dirigente, jov.id);
    await expect(PeregrinaService.borrar(dirigente, fam.id)).rejects.toThrow(
      NoAutorizadoError
    );

    expect((await PeregrinaService.getById(asesor, fam.id)).id).toBe(fam.id);
  });

  it("NO le genera el Código a una FAM", async () => {
    const fam = await crearPeregrinaDirecta({
      diocesisLocalidadId: territorio.villaMaria.id,
      createdById: asesor.id,
      modalidad: "FAM",
      numeracionAnterior: "Peregrina 7",
    });

    await expect(PeregrinaService.generarCodigo(dirigente, fam.id)).rejects.toThrow(
      NoAutorizadoError
    );
  });

  it("entrega y devuelve una JOV", async () => {
    const jov = await imagen("JOV");
    const ana = await persona();
    const beto = await persona();

    await AsignacionService.asignar(dirigente, {
      peregrinaId: jov.id,
      tenedor: { tipo: "persona", id: ana.id },
    });
    await AsignacionService.entregar(dirigente, {
      peregrinaId: jov.id,
      tenedor: { tipo: "persona", id: beto.id },
    });
    const devuelta = await AsignacionService.devolver(dirigente, {
      peregrinaId: jov.id,
    });

    expect(devuelta.abierta).toBe(false);
  });

  it("NO asigna, entrega, devuelve ni corrige una FAM", async () => {
    const fam = await imagen("FAM");
    const ana = await persona();
    const beto = await persona();

    await expect(
      AsignacionService.asignar(dirigente, {
        peregrinaId: fam.id,
        tenedor: { tipo: "persona", id: ana.id },
      })
    ).rejects.toThrow(NoAutorizadoError);

    const abierta = await AsignacionService.asignar(responsable, {
      peregrinaId: fam.id,
      tenedor: { tipo: "persona", id: ana.id },
    });

    await expect(
      AsignacionService.entregar(dirigente, {
        peregrinaId: fam.id,
        tenedor: { tipo: "persona", id: beto.id },
      })
    ).rejects.toThrow(NoAutorizadoError);
    await expect(
      AsignacionService.devolver(dirigente, { peregrinaId: fam.id })
    ).rejects.toThrow(NoAutorizadoError);
    await expect(
      AsignacionService.corregir(dirigente, {
        asignacionId: abierta.id,
        notaApertura: "corregida",
      })
    ).rejects.toThrow(NoAutorizadoError);

    const tenencia = await AsignacionService.tenenciaActual(asesor, fam.id);
    expect(tenencia?.id).toBe(abierta.id);
  });

  it("para entregar se le ofrecen sólo las JOV", async () => {
    const jov = await imagen("JOV");
    await imagen("FAM");

    const opciones = await PeregrinaService.listParaEntregar(dirigente);
    const libres = await PeregrinaService.listDisponibles(dirigente);

    expect(opciones.map((p) => p.id)).toEqual([jov.id]);
    expect(libres.map((p) => p.id)).toEqual([jov.id]);
  });
});

/**
 * ADR 0017 — una planilla escribe lo mismo que el alta a mano, así que el
 * Dirigente Joven tampoco carga por ahí una imagen que no sea `JOV`. Y como es
 * todo o nada, una sola fila fuera del rol deja la base como estaba.
 */
describe("el Dirigente Joven tampoco carga otra Modalidad por planilla", () => {
  async function planilla(filas: Partial<Record<keyof typeof COLUMNAS, string>>[]) {
    const libro = new ExcelJS.Workbook();
    const ws = libro.addWorksheet("Misioneros");
    const claves = Object.keys(COLUMNAS) as (keyof typeof COLUMNAS)[];
    ws.addRow(claves.map((c) => COLUMNAS[c]));
    for (const f of filas) ws.addRow(claves.map((c) => f[c] ?? null));
    return Buffer.from(await libro.xlsx.writeBuffer());
  }

  const fila = (extra: Partial<Record<keyof typeof COLUMNAS, string>>) => ({
    nombre: "Ana",
    apellido: "Gómez",
    diocesis: "Villa María",
    ...extra,
  });

  it("carga Misioneros con imágenes JOV", async () => {
    const totales = await PlanillaService.importar(
      dirigente,
      await planilla([fila({ modalidad: "JOV" })])
    );

    expect(totales.imagenesNuevas).toBe(1);
  });

  it("NO registra una imagen FAM nueva, y no carga ni al Misionero", async () => {
    const archivo = await planilla([
      fila({ modalidad: "JOV" }),
      fila({ apellido: "Pérez", modalidad: "FAM" }),
    ]);

    const revision = await PlanillaService.revisar(dirigente, archivo);
    expect(revision.lista).toBe(false);
    expect(revision.filas[1]?.errores.join(" ")).toMatch(/sólo imágenes de Jóvenes/);

    await expect(PlanillaService.importar(dirigente, archivo)).rejects.toThrow(
      NoAutorizadoError
    );

    expect((await MisioneroService.listPagina(asesor, {})).total).toBe(0);
    expect((await PeregrinaService.listPagina(asesor, {})).total).toBe(0);
  });

  it("NO se entrega una FAM ya cargada, y queda libre", async () => {
    const fam = await imagen("FAM");

    await expect(
      PlanillaService.importar(
        dirigente,
        await planilla([fila({ codigo: fam.identificacion })])
      )
    ).rejects.toThrow(NoAutorizadoError);

    expect((await PeregrinaService.getById(asesor, fam.id)).tenenciaActual).toBeNull();
    expect((await MisioneroService.listPagina(asesor, {})).total).toBe(0);
  });

  it("su plantilla ofrece sólo Jóvenes", async () => {
    const libro = new ExcelJS.Workbook();
    const archivo = await PlanillaService.plantilla(dirigente);
    await libro.xlsx.load(
      archivo.buffer.slice(archivo.byteOffset, archivo.byteOffset + archivo.byteLength) as ArrayBuffer
    );

    expect(libro.getWorksheet("Listas")?.getColumn(2).values.filter(Boolean)).toEqual([
      "JOV — Jóvenes",
    ]);
  });
});

describe("el Responsable Diocesano carga todas las Modalidades de su Diócesis/Localidad", () => {
  it("registra, edita y borra una FAM", async () => {
    const creada = await PeregrinaService.create(responsable, {
      tipo: "peregrina",
      modalidad: "FAM",
      diocesisLocalidadId: territorio.villaMaria.id,
    });
    await PeregrinaService.update(responsable, creada.id, { modalidad: "JOV" });
    await PeregrinaService.borrar(responsable, creada.id);

    expect((await PeregrinaService.listPagina(asesor, {})).total).toBe(0);
  });

  it("para entregar se le ofrecen todas", async () => {
    await imagen("JOV");
    await imagen("FAM");

    expect(await PeregrinaService.listParaEntregar(responsable)).toHaveLength(2);
  });
});

describe("quien carga no configura", () => {
  for (const rol of ["responsable_diocesano", "dirigente_joven"] as const) {
    it(`${rol}: NO toca el territorio`, async () => {
      const actor = rol === "dirigente_joven" ? dirigente : responsable;

      await expect(
        TerritorioService.crearProvincia(actor, {
          nombre: "Mendoza",
          abreviatura: "MZA",
        })
      ).rejects.toThrow(NoAutorizadoError);
      await expect(
        TerritorioService.darDeBajaDiocesisLocalidad(actor, territorio.zapala.id)
      ).rejects.toThrow(NoAutorizadoError);
    });

    it(`${rol}: NO invita a nadie, ni a su propio rol`, async () => {
      const actor = rol === "dirigente_joven" ? dirigente : responsable;

      for (const invitado of ["responsable_diocesano", "dirigente_joven"] as const) {
        await expect(
          InvitacionService.invitar(actor, {
            email: `otro-${invitado}@ejemplo.test`,
            rol: invitado,
          })
        ).rejects.toThrow(NoAutorizadoError);
      }
      await expect(InvitacionService.listarPendientes(actor)).rejects.toThrow(
        NoAutorizadoError
      );
    });

    it(`${rol}: NO lista ni administra Usuarios`, async () => {
      const actor = rol === "dirigente_joven" ? dirigente : responsable;
      const otro = rol === "dirigente_joven" ? responsable : dirigente;

      await expect(UserService.listarUsuarios(actor)).rejects.toThrow(
        NoAutorizadoError
      );
      await expect(UserService.darDeBaja(actor, otro.id)).rejects.toThrow(
        NoAutorizadoError
      );
    });
  }

  it("un Asesor Nacional invita al Responsable, y a nadie como Dirigente Joven (ADR 0022)", async () => {
    const b = await InvitacionService.invitar(asesor, {
      email: "responsables@ejemplo.test",
      rol: "responsable_diocesano",
      diocesisLocalidadId: territorio.villaMaria.id,
    });
    expect(b.rol).toBe("responsable_diocesano");

    await expect(
      InvitacionService.invitar(asesor, {
        email: "dirigentes@ejemplo.test",
        rol: "dirigente_joven",
        diocesisLocalidadId: territorio.villaMaria.id,
      })
    ).rejects.toThrow(NoAutorizadoError);

    const pendientes = await InvitacionService.listarPendientes(asesor);
    expect(pendientes.map((i) => i.email)).toEqual(["responsables@ejemplo.test"]);
  });
});
