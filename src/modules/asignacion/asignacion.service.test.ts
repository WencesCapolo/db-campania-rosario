import { beforeEach, describe, expect, it } from "vitest";
import { nombreDeTenedor } from "@/lib/formato";
import { AsignacionService } from "./asignacion.service";
import { PeregrinaService } from "@/modules/peregrina/peregrina.service";
import { MisioneroService } from "@/modules/misionero/misionero.service";
import {
  crearActor,
  crearMisioneroDirecto,
  crearPeregrinaDirecta,
  crearTerritorioDePrueba,
  type TerritorioDePrueba,
} from "@/test/factories";
import type { CurrentUser } from "@/modules/user/user.types";
import { ConflictoError, ValidacionError } from "@/lib/errors";

/**
 * El historial de Asignaciones. La invariante — una Peregrina tiene como máximo
 * una Asignación abierta — se prueba en el servicio y, aparte, en la base de datos.
 */

let territorio: TerritorioDePrueba;
let responsable: CurrentUser;
let otroResponsable: CurrentUser;

let peregrina: { id: string; identificacion: string };
let ana: { id: string };
let beto: { id: string };
let carla: { id: string };

beforeEach(async () => {
  territorio = await crearTerritorioDePrueba();

  responsable = await crearActor({ rol: "responsable_diocesano", diocesisLocalidadId: territorio.villaMaria.id });
  // Un segundo login de la misma Diócesis/Localidad: "otra persona" registra algo.
  otroResponsable = await crearActor({ rol: "responsable_diocesano", diocesisLocalidadId: territorio.villaMaria.id });

  peregrina = await crearPeregrinaDirecta({
    diocesisLocalidadId: territorio.villaMaria.id,
    createdById: responsable.id,
  });
  ana = await crearMisioneroDirecto({
    diocesisLocalidadId: territorio.villaMaria.id,
    createdById: responsable.id,
    nombre: "Ana",
    apellido: "Álvarez",
  });
  beto = await crearMisioneroDirecto({
    diocesisLocalidadId: territorio.villaMaria.id,
    createdById: responsable.id,
    nombre: "Beto",
    apellido: "Benítez",
  });
  carla = await crearMisioneroDirecto({
    diocesisLocalidadId: territorio.villaMaria.id,
    createdById: responsable.id,
    nombre: "Carla",
    apellido: "Castro",
  });
});

async function abiertas(actor: CurrentUser, peregrinaId: string) {
  const historial = await AsignacionService.historialDePeregrina(
    actor,
    peregrinaId
  );
  return historial.filter((a) => a.abierta);
}

// ── La invariante ─────────────────────────────────────────────────────────────

describe("la invariante: una sola Asignación abierta por Peregrina", () => {
  it("asignar una Peregrina que ya tiene alguien se rechaza, y dice quién la tiene", async () => {
    await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });

    const intento = AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: beto.id },
      nota: null,
    });

    await expect(intento).rejects.toThrow(ConflictoError);
    // El rechazo sirve para hacer la llamada siguiente, no sólo para negarse.
    await expect(intento).rejects.toThrow(/Ana Álvarez/);

    // Y no cerró la de Ana por las suyas.
    const abierta = await abiertas(responsable, peregrina.id);
    expect(abierta).toHaveLength(1);
    expect(abierta[0].tenedor.id).toBe(ana.id);
  });

  it("pasarla cierra exactamente una y abre exactamente una, de punta a punta de una cadena de tres", async () => {
    await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });
    expect(await abiertas(responsable, peregrina.id)).toHaveLength(1);

    const { cerrada, abierta } = await AsignacionService.entregar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: beto.id },
      notaCierre: null,
      nota: null,
    });
    expect(cerrada.tenedor.id).toBe(ana.id);
    expect(cerrada.abierta).toBe(false);
    expect(cerrada.cerradaAt).not.toBeNull();
    expect(abierta.tenedor.id).toBe(beto.id);
    expect(abierta.abierta).toBe(true);
    expect(await abiertas(responsable, peregrina.id)).toHaveLength(1);

    await AsignacionService.entregar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: carla.id },
      notaCierre: null,
      nota: null,
    });
    expect(await abiertas(responsable, peregrina.id)).toHaveLength(1);

    const historial = await AsignacionService.historialDePeregrina(
      responsable,
      peregrina.id
    );
    // Y la cadena quedó en orden, que es la pregunta que alguien hace primero.
    expect(historial.map((a) => a.tenedor.id)).toEqual([
      ana.id,
      beto.id,
      carla.id,
    ]);
  });

  it("la base de datos también la sostiene: dos asignaciones simultáneas dejan una sola abierta", async () => {
    // Las dos leen "no la tiene nadie" antes de que ninguna escriba: decide el índice.
    const resultados = await Promise.allSettled([
      AsignacionService.asignar(responsable, {
        peregrinaId: peregrina.id,
        tenedor: { tipo: "persona", id: ana.id },
        nota: null,
      }),
      AsignacionService.asignar(otroResponsable, {
        peregrinaId: peregrina.id,
        tenedor: { tipo: "persona", id: beto.id },
        nota: null,
      }),
    ]);

    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);

    const rechazada = resultados.find((r) => r.status === "rejected");
    expect(rechazada?.status).toBe("rejected");
    if (rechazada?.status === "rejected") {
      // Y el que pierde recibe una explicación, no "algo falló al guardar".
      expect(rechazada.reason).toBeInstanceOf(ConflictoError);
    }

    expect(await abiertas(responsable, peregrina.id)).toHaveLength(1);
  });

  it("pasarla al mismo Misionero que ya la tiene se rechaza sin tocar nada", async () => {
    await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });

    await expect(
      AsignacionService.entregar(responsable, {
        peregrinaId: peregrina.id,
        tenedor: { tipo: "persona", id: ana.id },
        notaCierre: null,
        nota: null,
      })
    ).rejects.toThrow(ValidacionError);

    const historial = await AsignacionService.historialDePeregrina(
      responsable,
      peregrina.id
    );
    expect(historial).toHaveLength(1);
    expect(historial[0].abierta).toBe(true);
  });

  it("pasar una que no tiene nadie se rechaza y nombra la operación correcta", async () => {
    await expect(
      AsignacionService.entregar(responsable, {
        peregrinaId: peregrina.id,
        tenedor: { tipo: "persona", id: ana.id },
        notaCierre: null,
        nota: null,
      })
    ).rejects.toThrow(/no está a cargo de nadie/);
  });
});

// ── Devolución ────────────────────────────────────────────────────────────────

describe("devolver", () => {
  it("cierra la Asignación y la Peregrina queda sin ninguna abierta", async () => {
    await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });

    const cerrada = await AsignacionService.devolver(responsable, {
      peregrinaId: peregrina.id,
      notaCierre: "Quedó en la casa diocesana.",
    });

    expect(cerrada.abierta).toBe(false);
    expect(cerrada.notaCierre).toBe("Quedó en la casa diocesana.");
    expect(await abiertas(responsable, peregrina.id)).toHaveLength(0);

    // Y una imagen guardada centralmente no es una imagen que nunca tuvo dueño:
    // el historial sigue ahí.
    const historial = await AsignacionService.historialDePeregrina(
      responsable,
      peregrina.id
    );
    expect(historial).toHaveLength(1);

    // La tenencia actual queda vacía, y el puntero desnormalizado con ella.
    expect(await AsignacionService.tenenciaActual(responsable, peregrina.id)).toBeNull();
    const dto = await PeregrinaService.getById(responsable, peregrina.id);
    expect(dto.tenenciaActual).toBeNull();
  });

  it("devolver una que no tiene nadie se rechaza", async () => {
    await expect(
      AsignacionService.devolver(responsable, {
        peregrinaId: peregrina.id,
        notaCierre: null,
      })
    ).rejects.toThrow(/no hay nada que devolver/);
  });

  it("después de devolver se la puede asignar de nuevo", async () => {
    await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });
    await AsignacionService.devolver(responsable, {
      peregrinaId: peregrina.id,
      notaCierre: null,
    });

    const nueva = await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: beto.id },
      nota: null,
    });

    expect(nueva.abierta).toBe(true);
    expect(await abiertas(responsable, peregrina.id)).toHaveLength(1);
  });
});

// ── Lo que el historial guarda ────────────────────────────────────────────────

describe("lo que queda registrado", () => {
  it("cada entrada atribuye el login que la registró, no una persona", async () => {
    const abierta = await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });

    // La cuenta la comparte la Diócesis/Localidad entera (ADR 0022): resuelve a un login.
    expect(abierta.registradaPor.usuarioId).toBe(responsable.id);
    expect(abierta.cerradaPor).toBeNull();

    const { cerrada } = await AsignacionService.entregar(otroResponsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: beto.id },
      notaCierre: null,
      nota: null,
    });
    expect(cerrada.registradaPor.usuarioId).toBe(responsable.id);
    expect(cerrada.cerradaPor?.usuarioId).toBe(otroResponsable.id);
  });

  it("guarda la nota de apertura y la de cierre por separado", async () => {
    await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: "Entregada en la peregrinación diocesana.",
    });

    const cerrada = await AsignacionService.devolver(responsable, {
      peregrinaId: peregrina.id,
      notaCierre: "Volvió con el marco roto.",
    });

    expect(cerrada.notaApertura).toBe("Entregada en la peregrinación diocesana.");
    expect(cerrada.notaCierre).toBe("Volvió con el marco roto.");
  });

  it("cuenta cuánto tiempo estuvo a cargo, sin decidir qué es mucho", async () => {
    const abierta = await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });
    expect(abierta.diasEnCargo).toBe(0);

    // Se corrige la fecha de entrega a hace cuarenta días: el servicio devuelve el
    // intervalo y la pantalla decide dónde está el límite.
    const hace40 = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
    const corregida = await AsignacionService.corregir(responsable, {
      asignacionId: abierta.id,
      abiertaAt: hace40,
    });

    expect(corregida.diasEnCargo).toBe(40);
    expect(corregida.abierta).toBe(true);
  });

  it("un Misionero puede tener varias Peregrinas a la vez", async () => {
    const otra = await crearPeregrinaDirecta({
      diocesisLocalidadId: territorio.villaMaria.id,
      createdById: responsable.id,
    });

    await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });
    await AsignacionService.asignar(responsable, {
      peregrinaId: otra.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });

    const historial = await AsignacionService.historialDeMisionero(
      responsable,
      ana.id
    );
    expect(historial.filter((a) => a.abierta)).toHaveLength(2);
  });

  it("el historial de un Misionero trae todas las Peregrinas que tuvo", async () => {
    const otra = await crearPeregrinaDirecta({
      diocesisLocalidadId: territorio.villaMaria.id,
      createdById: responsable.id,
    });

    await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });
    await AsignacionService.devolver(responsable, {
      peregrinaId: peregrina.id,
      notaCierre: null,
    });
    await AsignacionService.asignar(responsable, {
      peregrinaId: otra.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });

    const historial = await AsignacionService.historialDeMisionero(
      responsable,
      ana.id
    );
    expect(historial).toHaveLength(2);
    expect(new Set(historial.map((a) => a.peregrina.identificacion))).toEqual(
      new Set([peregrina.identificacion, otra.identificacion])
    );
  });

});

// ── Estados ───────────────────────────────────────────────────────────────────

describe("estados de la Peregrina", () => {
  it("marcarla extraviada deja la Asignación abierta y el último Misionero a la vista", async () => {
    await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });

    const extraviada = await PeregrinaService.update(responsable, peregrina.id, {
      estado: "extraviada",
    });
    expect(extraviada.estado).toBe("extraviada");

    // Cerrarla borraría la respuesta a "quién la tenía".
    const sigueAbierta = await abiertas(responsable, peregrina.id);
    expect(sigueAbierta).toHaveLength(1);
    expect(sigueAbierta[0].tenedor.id).toBe(ana.id);

    const tenencia = await AsignacionService.tenenciaActual(
      responsable,
      peregrina.id
    );
    expect(nombreDeTenedor(tenencia!.tenedor)).toBe("Ana Álvarez");
    expect(extraviada.tenenciaActual?.id).toBe(ana.id);
  });

  it("el estado no dice nada sobre la tenencia y viceversa", async () => {
    await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });
    await PeregrinaService.update(responsable, peregrina.id, {
      estado: "en_reparacion",
    });

    // Devolverla no cambia el estado…
    const devuelta = await AsignacionService.devolver(responsable, {
      peregrinaId: peregrina.id,
      notaCierre: null,
    });
    expect(devuelta.abierta).toBe(false);
    expect(
      (await PeregrinaService.getById(responsable, peregrina.id)).estado
    ).toBe("en_reparacion");
  });
});

// ── Correcciones ──────────────────────────────────────────────────────────────

describe("corregir una Asignación", () => {
  it("cambia el Misionero de una entrada abierta y actualiza la tenencia", async () => {
    const abierta = await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });

    const corregida = await AsignacionService.corregir(responsable, {
      asignacionId: abierta.id,
      tenedor: { tipo: "persona", id: beto.id },
      notaApertura: "Se había cargado a la persona equivocada.",
    });

    expect(corregida.tenedor.id).toBe(beto.id);
    // La corrección es visible: no queda como si siempre hubiera sido Beto.
    expect(corregida.corregidaAt).not.toBeNull();
    expect(corregida.corregidaPor?.usuarioId).toBe(responsable.id);

    const dto = await PeregrinaService.getById(responsable, peregrina.id);
    expect(dto.tenenciaActual?.id).toBe(beto.id);

    // Una edición y no un borrado: la misma entrada, sin duplicar.
    const historial = await AsignacionService.historialDePeregrina(
      responsable,
      peregrina.id
    );
    expect(historial).toHaveLength(1);
    expect(historial[0].id).toBe(abierta.id);
    expect(historial[0].abierta).toBe(true);
  });

  it("rechaza una devolución anterior a la entrega", async () => {
    const abierta = await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });

    await expect(
      AsignacionService.corregir(responsable, {
        asignacionId: abierta.id,
        cerradaAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
      })
    ).rejects.toThrow(/anterior a la de entrega/);
  });

  it("rechaza una entrega en el futuro: una Asignación registra lo que ya pasó", async () => {
    const abierta = await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });

    await expect(
      AsignacionService.corregir(responsable, {
        asignacionId: abierta.id,
        abiertaAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      })
    ).rejects.toThrow(/no puede estar en el futuro/);
  });

  it("una entrada cerrada puede nombrar a un Misionero dado de baja; una abierta no", async () => {
    await AsignacionService.asignar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: ana.id },
      nota: null,
    });
    const { cerrada, abierta } = await AsignacionService.entregar(responsable, {
      peregrinaId: peregrina.id,
      tenedor: { tipo: "persona", id: beto.id },
      notaCierre: null,
      nota: null,
    });

    await MisioneroService.darDeBaja(responsable, carla.id);

    // Un período cerrado puede nombrar a alguien que ya se fue.
    const corregida = await AsignacionService.corregir(responsable, {
      asignacionId: cerrada.id,
      tenedor: { tipo: "persona", id: carla.id },
    });
    expect(corregida.tenedor.deBaja).toBe(true);

    // Corregir el período viejo no toca quién la tiene ahora.
    const dto = await PeregrinaService.getById(responsable, peregrina.id);
    expect(dto.tenenciaActual?.id).toBe(beto.id);

    // Uno abierto no: tendría una imagen a cargo y no aparecería en ninguna lista.
    await expect(
      AsignacionService.corregir(responsable, {
        asignacionId: abierta.id,
        tenedor: { tipo: "persona", id: carla.id },
      })
    ).rejects.toThrow(/está dado de baja/);
  });
});
