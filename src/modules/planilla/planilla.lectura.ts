import { TerritorioRepository } from "@/modules/territorio/territorio.repository";
import { normalizarNombre } from "@/modules/territorio/territorio.reference";
import { claveDeTitulo, leerHoja, type FilaLeida, type ValorLeido } from "./planilla.libro";
import { MAXIMO_DE_BYTES, MAXIMO_DE_FILAS } from "./planilla.types";

/**
 * Lo que toda planilla que se sube comparte, sea de Misioneros o de
 * Invitaciones: el tamaño, las columnas obligatorias, el texto de una celda y
 * la Diócesis/Localidad que nombra.
 */

/**
 * Las filas con datos de la hoja, o lo que está mal en la planilla entera y no
 * en una fila: el peso, una columna que falta, ninguna fila o demasiadas.
 */
export async function leerFilas(
  archivo: Buffer,
  nombreDeHoja: string,
  obligatorias: string[]
): Promise<{ filas: FilaLeida[] } | { error: string }> {
  if (archivo.byteLength > MAXIMO_DE_BYTES) {
    return {
      error:
        `El archivo pesa más de ${MAXIMO_DE_BYTES / 1024 / 1024} MB. ` +
        `Partilo en planillas de hasta ${MAXIMO_DE_FILAS} filas.`,
    };
  }

  const hoja = await leerHoja(archivo, nombreDeHoja);

  const faltan = obligatorias.filter((c) => !hoja.titulos.includes(claveDeTitulo(c)));
  if (faltan.length > 0) {
    const varias = faltan.length > 1;
    return {
      error:
        `Falta${varias ? "n" : ""} la${varias ? "s" : ""} columna${varias ? "s" : ""} ` +
        faltan.map((c) => `«${c}»`).join(", ") +
        ". Usá la plantilla que se descarga de esta pantalla: la primera fila " +
        "tiene que tener los títulos.",
    };
  }
  if (hoja.filas.length === 0) {
    return { error: "La planilla no tiene ninguna fila con datos debajo de los títulos." };
  }
  if (hoja.filas.length > MAXIMO_DE_FILAS) {
    return {
      error:
        `La planilla tiene ${hoja.filas.length} filas, y el máximo es ` +
        `${MAXIMO_DE_FILAS}. Partila en varias.`,
    };
  }
  return { filas: hoja.filas };
}

/** El texto de una celda. Un teléfono escrito como número sigue siendo texto. */
export function textoDe(v: ValorLeido | undefined): string | undefined {
  if (v === undefined) return undefined;
  if (v instanceof Date) return diaDeCelda(v);
  const t = String(v).trim();
  return t === "" ? undefined : t;
}

/** El día de una celda de fecha: Excel las guarda a medianoche UTC. */
export function diaDeCelda(d: Date): string {
  const mes = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dia = String(d.getUTCDate()).padStart(2, "0");
  return `${d.getUTCFullYear()}-${mes}-${dia}`;
}

export const iguales = (a: string, b: string) => normalizarNombre(a) === normalizarNombre(b);

export function etiquetaDeTerritorio(nombre: string, provincia: string): string {
  return `${nombre} (${provincia})`;
}

export interface TerritorioDeImportacion {
  id: string;
  etiqueta: string;
  nombre: string;
  provincia: { id: string; abreviatura: string };
}

/**
 * Encuentra una Diócesis/Localidad vigente por lo que dice la celda: la
 * etiqueta del desplegable, «Rosario (Santa Fe)», o el nombre solo cuando no se
 * repite entre Provincias. Sin acentos ni mayúsculas, como el resto del
 * territorio. Una dada de baja no se encuentra.
 */
export class Resolutor {
  private porEtiqueta = new Map<string, TerritorioDeImportacion>();
  private porNombre = new Map<string, TerritorioDeImportacion[]>();

  private constructor(territorios: TerritorioDeImportacion[]) {
    for (const t of territorios) {
      this.porEtiqueta.set(normalizarNombre(t.etiqueta), t);
      const n = normalizarNombre(t.nombre);
      this.porNombre.set(n, [...(this.porNombre.get(n) ?? []), t]);
    }
  }

  static async deLosVigentes(): Promise<Resolutor> {
    return new Resolutor(
      (await TerritorioRepository.findDiocesisLocalidades()).map((t) => ({
        id: t.diocesis.id,
        etiqueta: etiquetaDeTerritorio(t.diocesis.nombre, t.provincia.nombre),
        nombre: t.diocesis.nombre,
        provincia: { id: t.provincia.id, abreviatura: t.provincia.abreviatura },
      }))
    );
  }

  resolver(texto: string): { territorio: TerritorioDeImportacion } | { error: string } {
    const n = normalizarNombre(texto).replace(/\s+/g, " ");
    const exacta = this.porEtiqueta.get(n);
    if (exacta) return { territorio: exacta };
    const porNombre = this.porNombre.get(n) ?? [];
    if (porNombre.length > 1) {
      return {
        error:
          `Hay más de una Diócesis/Localidad «${texto}». Elegila de la lista de ` +
          "la planilla, que dice la Provincia.",
      };
    }
    return porNombre[0]
      ? { territorio: porNombre[0] }
      : { error: `No encontramos la Diócesis/Localidad «${texto}». Elegila de la lista de la planilla.` };
  }
}
