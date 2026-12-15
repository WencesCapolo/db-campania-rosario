import type { FilaPlaneada } from "./planilla.fila";
import {
  PeregrinaRepository,
  type PeregrinaConTerritorio,
} from "@/modules/peregrina/peregrina.repository";
import { identificacionDe } from "@/modules/peregrina/peregrina.types";
import { MisioneroRepository } from "@/modules/misionero/misionero.repository";
import { normalizarNombre } from "@/modules/territorio/territorio.reference";

// ── Lo que ya está cargado — ADR 0021 ─────────────────────────────────────────

/** Lo que la base ya tiene de lo que la planilla nombra, leído una vez. */
export interface LoQueYaEsta {
  porCodigo: Map<string, PeregrinaConTerritorio>;
  /** Por `claveDeNumeracion`: no es única entre Diócesis (ADR 0012). */
  porNumeracion: Map<string, PeregrinaConTerritorio[]>;
  /** Los Misioneros vigentes con el nombre de una fila, por `claveDePersona`. */
  homonimos: Map<string, string[]>;
  /** Las imágenes que tiene alguno de esos Misioneros. */
  aCargoDeHomonimos: PeregrinaConTerritorio[];
}

export function claveDePersona(m: { nombre: string; apellido: string; diocesisLocalidadId: string }): string {
  const n = (t: string) => normalizarNombre(t).replace(/\s+/g, " ");
  return `${m.diocesisLocalidadId}:${n(m.nombre)}:${n(m.apellido)}`;
}

export function claveDeNumeracion(diocesisLocalidadId: string, numeracion: string): string {
  return `${diocesisLocalidadId}:${numeracion}`;
}

/** El Código que la fila nombra o escribe a mano, antes de numerar las demás. */
export function codigoDeFila(f: FilaPlaneada): string | undefined {
  if (f.imagen?.tipo === "existente") return f.imagen.codigoEscrito;
  if (f.imagen?.tipo === "nueva") return f.imagen.codigo?.codigo;
  return undefined;
}

export async function leerLoQueYaEsta(filas: FilaPlaneada[]): Promise<LoQueYaEsta> {
  const codigos = filas.flatMap((f) => codigoDeFila(f) ?? []);
  const numeraciones = filas.flatMap((f) =>
    f.imagen?.tipo === "nueva" && !f.imagen.codigo
      ? (f.imagen.datos.numeracionAnterior ?? [])
      : []
  );

  const porNumeracion = new Map<string, PeregrinaConTerritorio[]>();
  for (const p of await PeregrinaRepository.findByNumeracionesAnteriores([...new Set(numeraciones)])) {
    const clave = claveDeNumeracion(p.peregrina.diocesisLocalidadId, p.peregrina.numeracionAnterior ?? "");
    porNumeracion.set(clave, [...(porNumeracion.get(clave) ?? []), p]);
  }

  const homonimos = new Map<string, string[]>();
  const conPersona = filas.flatMap((f) => f.misionero ?? []);
  for (const id of new Set(conPersona.map((m) => m.diocesisLocalidadId))) {
    for (const m of await MisioneroRepository.findByDiocesisLocalidad(id)) {
      const clave = claveDePersona(m.misionero);
      homonimos.set(clave, [...(homonimos.get(clave) ?? []), m.misionero.id]);
    }
  }
  const buscados = conPersona.flatMap((m) => homonimos.get(claveDePersona(m)) ?? []);

  return {
    porCodigo: new Map(
      (await PeregrinaRepository.findByCodigos([...new Set(codigos)])).map(
        (p): [string, PeregrinaConTerritorio] => [p.peregrina.codigo ?? "", p]
      )
    ),
    porNumeracion,
    homonimos,
    aCargoDeHomonimos: await PeregrinaRepository.findACargoDe([...new Set(buscados)]),
  };
}

/**
 * Nueva, ya cargada o conflicto — ADR 0021. Ya cargada es que el Misionero
 * existe con el mismo nombre en la misma Diócesis/Localidad y la imagen de la
 * fila, si trae una, ya está registrada y la tiene él; o, en una fila de sólo
 * una imagen, que esa imagen ya está registrada en la Diócesis/Localidad.
 * Conflicto es un Misionero que ya está con una imagen que no tiene: un error.
 * Lo que no coincide con nada es nuevo, y `revisarImagenes` lo sigue revisando.
 */
export function clasificar(f: FilaPlaneada, base: LoQueYaEsta): void {
  const img = f.imagen;
  const mismos = f.misionero ? base.homonimos.get(claveDePersona(f.misionero)) ?? [] : [];
  const lasTiene = (p: PeregrinaConTerritorio) =>
    p.personasActuales.some((persona) => mismos.includes(persona.id));

  let registrada: PeregrinaConTerritorio | undefined;
  if (img?.tipo === "existente") registrada = base.porCodigo.get(img.codigoEscrito);
  else if (img?.codigo) registrada = base.porCodigo.get(img.codigo.codigo);
  else if (img?.datos.numeracionAnterior !== undefined) {
    const candidatas =
      base.porNumeracion.get(
        claveDeNumeracion(img.datos.diocesisLocalidadId, img.datos.numeracionAnterior)
      ) ?? [];
    registrada = candidatas.find(lasTiene) ?? candidatas[0];
  } else if (img) {
    // Sin número ni numeración no hay qué buscar: sólo se reconoce como la que
    // ese mismo Misionero ya tiene, de la misma Modalidad y el mismo Tipo.
    registrada = base.aCargoDeHomonimos.find(
      (p) =>
        lasTiene(p) &&
        p.peregrina.modalidad === img.datos.modalidad &&
        p.peregrina.tipo === img.datos.tipo
    );
  }

  const yaCargada = () => {
    f.yaCargada = true;
    if (registrada) f.imagenMostrada = identificacionDe(registrada.peregrina);
  };

  if (!f.misionero) {
    if (registrada?.peregrina.diocesisLocalidadId === f.diocesisLocalidadId) yaCargada();
    else if (img?.tipo === "nueva" && img.automatico) {
      f.avisos.push(
        "La imagen no tiene número ni numeración anterior: si volvés a subir " +
          "esta fila, se registra otra imagen."
      );
    }
    return;
  }

  if (mismos.length === 0) return;
  if (!img || (registrada && lasTiene(registrada))) {
    yaCargada();
    return;
  }
  if (img.tipo === "nueva" && img.automatico) {
    f.avisos.push(
      "Ya hay un Misionero con este nombre en esta Diócesis/Localidad. Si es " +
        "la misma persona, sacala de la planilla."
    );
    return;
  }
  f.errores.push(
    "Ya hay un Misionero con este nombre en esta Diócesis/Localidad, y la imagen " +
      "de la fila no la tiene él. Si es la misma persona, hacé la entrega en la " +
      "plataforma y sacá la fila."
  );
}

/** Un aviso, no un error: puede ser otra persona con el mismo nombre. */
export function avisarRepetidas(filas: FilaPlaneada[]): void {
  const enLaPlanilla = new Map<string, number[]>();
  for (const f of filas) {
    if (!f.misionero) continue;
    const k = claveDePersona(f.misionero);
    enLaPlanilla.set(k, [...(enLaPlanilla.get(k) ?? []), f.numero]);
  }
  for (const f of filas) {
    const iguales = f.misionero ? enLaPlanilla.get(claveDePersona(f.misionero)) ?? [] : [];
    if (iguales.length > 1) {
      f.avisos.push(`La misma persona está en más de una fila (${iguales.join(", ")}).`);
    }
  }
}
