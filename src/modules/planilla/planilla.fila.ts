import {
  MODALIDAD_LABELS,
  MODALIDADES,
  TIPO_LABELS,
  componerCodigo,
  createPeregrinaSchema,
  normalizarCodigo,
  type CreatePeregrinaInput,
} from "@/modules/peregrina/peregrina.types";
import {
  peregrinaTipoEnum,
  type Modalidad,
  type PeregrinaTipo,
} from "@/modules/peregrina/peregrina.schema";
import {
  CENTRO_LABELS,
  CENTRO_TIPOS,
  createMisioneroSchema,
  type CreateMisioneroInput,
} from "@/modules/misionero/misionero.types";
import { nombreEnLista } from "@/lib/formato";
import { claveDeTitulo, type FilaLeida, type ValorLeido } from "./planilla.libro";
import {
  Resolutor,
  diaDeCelda,
  iguales,
  textoDe,
  type TerritorioDeImportacion,
} from "./planilla.lectura";
import {
  COLUMNAS,
  COLUMNAS_DE_IMAGEN_NUEVA,
  COLUMNAS_DE_PERSONA,
  type ColumnaDeImportacion,
} from "./planilla.types";

// ── Lo que se planea con cada fila ────────────────────────────────────────────

export type ImagenPlaneada =
  | {
      tipo: "existente";
      codigoEscrito: string;
      /** Puesto por la revisión contra la base; vacío si no se encontró. */
      peregrinaId: string;
    }
  | {
      tipo: "nueva";
      datos: CreatePeregrinaInput;
      provincia: { id: string; abreviatura: string };
      /** El Código que se le escribe, o null si se registra por su numeración. */
      codigo: { codigo: string; numero: number } | null;
      /** Sin número ni numeración: el número lo pone la revisión. */
      automatico: boolean;
    };

export interface FilaPlaneada {
  numero: number;
  /** Null cuando la fila trae sólo una imagen. */
  nombreMostrado: string | null;
  imagenMostrada: string | null;
  /** Null cuando la fila no trae persona, o no pasó el esquema del alta. */
  misionero: CreateMisioneroInput | null;
  imagen: ImagenPlaneada | null;
  /** La Modalidad de la imagen, cuando se sabe — la que `exigirModalidad` mira. */
  modalidad: Modalidad | null;
  /** La Diócesis/Localidad de la fila, cuando se encontró — la que `exigirDiocesis` mira. */
  diocesisLocalidadId: string | null;
  yaCargada: boolean;
  errores: string[];
  avisos: string[];
}

/**
 * Una fila, por sí sola: lo que dice cada celda, pasado por los mismos esquemas
 * que el alta a mano. Lo que necesita la base o las otras filas lo agrega
 * después `PlanillaService`.
 */
export function leerFila(fila: FilaLeida, territorios: Resolutor): FilaPlaneada {
  const errores: string[] = [];
  const avisos: string[] = [];
  const celda = (c: ColumnaDeImportacion) => fila.celdas.get(claveDeTitulo(COLUMNAS[c]));
  const texto = (c: ColumnaDeImportacion) => textoDe(celda(c));

  const fecha = (c: ColumnaDeImportacion): string | undefined => {
    const v = celda(c);
    if (v === undefined) return undefined;
    const leida = fechaDe(v);
    if (leida === null) {
      errores.push(
        `«${COLUMNAS[c]}»: no se entiende «${textoDe(v)}». Escribí día, mes y año, como 15/08/1998.`
      );
      return undefined;
    }
    return leida;
  };

  // ── El territorio ──
  const textoDeDiocesis = texto("diocesis");
  let lugar: TerritorioDeImportacion | null = null;
  if (!textoDeDiocesis) {
    errores.push("Falta la Diócesis/Localidad.");
  } else {
    const resuelto = territorios.resolver(textoDeDiocesis);
    if ("error" in resuelto) errores.push(resuelto.error);
    else lugar = resuelto.territorio;
  }

  // ── El Centro ──
  const textoDeCentro = texto("centroTipo");
  const centroTipo = textoDeCentro
    ? CENTRO_TIPOS.find((c) => iguales(CENTRO_LABELS[c], textoDeCentro))
    : undefined;
  if (textoDeCentro && !centroTipo) {
    errores.push(
      `«${COLUMNAS.centroTipo}»: «${textoDeCentro}» no es una opción. ` +
        `Elegí ${CENTRO_TIPOS.map((c) => CENTRO_LABELS[c]).join(", ")}.`
    );
  }

  // ── La persona, con el esquema del alta, si la fila trae una ──
  const traePersona = COLUMNAS_DE_PERSONA.some((c) => celda(c) !== undefined);
  const persona = createMisioneroSchema.safeParse({
    nombre: texto("nombre") ?? "",
    apellido: texto("apellido") ?? "",
    telefono: texto("telefono") ?? null,
    whatsapp: texto("whatsapp") ?? null,
    email: texto("email") ?? null,
    // El mensaje de un territorio que falta ya está arriba, más preciso.
    diocesisLocalidadId: lugar?.id ?? "-",
    centroTipo: centroTipo ?? null,
    centroNombre: texto("centroNombre") ?? null,
    fechaConsagracion: fecha("fechaConsagracion"),
  });
  if (traePersona && !persona.success) {
    errores.push(...persona.error.issues.map((i) => i.message));
  }

  const nombre = texto("nombre");
  const apellido = texto("apellido");
  const nombreMostrado = !traePersona
    ? null
    : nombre && apellido
      ? nombreEnLista({ nombre, apellido })
      : (apellido ?? nombre ?? "(sin nombre)");

  // ── La imagen ──
  const codigoEscrito = texto("codigo");
  const traeNueva = COLUMNAS_DE_IMAGEN_NUEVA.some((c) => celda(c) !== undefined);

  let imagen: ImagenPlaneada | null = null;
  let imagenMostrada: string | null = null;

  if (codigoEscrito && traeNueva) {
    errores.push(
      "Escribí el Código de una imagen ya cargada o los datos de una imagen " +
        "nueva, no los dos."
    );
  } else if (codigoEscrito) {
    const codigo = normalizarCodigo(codigoEscrito);
    imagen = { tipo: "existente", codigoEscrito: codigo, peregrinaId: "" };
    imagenMostrada = `${codigo} (ya registrada)`;
  } else if (traeNueva) {
    const textoDeModalidad = texto("modalidad");
    const modalidad = textoDeModalidad ? modalidadDe(textoDeModalidad) : null;
    if (!textoDeModalidad) {
      errores.push("Falta la Modalidad de la imagen nueva.");
    } else if (!modalidad) {
      errores.push(
        `«${COLUMNAS.modalidad}»: «${textoDeModalidad}» no es una Modalidad. Elegila de la lista.`
      );
    }

    const textoDeTipo = texto("tipo");
    const tipo: PeregrinaTipo | undefined = textoDeTipo
      ? peregrinaTipoEnum.enumValues.find((t) => iguales(TIPO_LABELS[t], textoDeTipo))
      : "peregrina";
    if (!tipo) {
      errores.push(
        `«${COLUMNAS.tipo}»: «${textoDeTipo}» no es una opción. Elegí Peregrina o Auxiliar.`
      );
    }

    const textoDeNumero = texto("numero");
    const numero = textoDeNumero === undefined ? undefined : numeroDe(textoDeNumero);
    if (Number.isNaN(numero)) {
      errores.push(
        `«${COLUMNAS.numero}»: «${textoDeNumero}» no es un número. Escribí sólo el ` +
          "número, como 12: la Provincia y la Modalidad ya las sabe el sistema."
      );
    }

    const datos = createPeregrinaSchema.safeParse({
      numeracionAnterior: texto("numeracionAnterior"),
      numero: Number.isNaN(numero) ? undefined : numero,
      fechaConsagracion: fecha("fechaImagen"),
      tipo: tipo ?? "peregrina",
      modalidad: modalidad ?? "JOV",
      diocesisLocalidadId: lugar?.id ?? "-",
    });
    if (!datos.success) {
      errores.push(...datos.error.issues.map((i) => `Imagen nueva: ${i.message}`));
    }

    if (datos.success && lugar && modalidad && tipo && !Number.isNaN(numero)) {
      const d = datos.data;
      const codigo =
        d.numero !== undefined
          ? {
              codigo: componerCodigo(lugar.provincia.abreviatura, d.modalidad, d.numero),
              numero: d.numero,
            }
          : null;
      imagen = {
        tipo: "nueva",
        datos: d,
        provincia: lugar.provincia,
        codigo,
        automatico: d.numero === undefined && d.numeracionAnterior === undefined,
      };
      imagenMostrada = codigo
        ? `${codigo.codigo} (nueva)`
        : d.numeracionAnterior !== undefined
          ? `${d.numeracionAnterior} (nueva, sin Código)`
          : "(nueva)";
    }
  }

  if (!traePersona && !codigoEscrito && !traeNueva) {
    errores.push(
      "La fila no trae ni un Misionero ni una imagen. Escribí el nombre y el " +
        "apellido, o los datos de una imagen."
    );
  }

  return {
    numero: fila.numero,
    nombreMostrado,
    imagenMostrada,
    misionero: traePersona && persona.success ? persona.data : null,
    imagen,
    modalidad: imagen?.tipo === "nueva" ? imagen.datos.modalidad : null,
    diocesisLocalidadId: lugar?.id ?? null,
    yaCargada: false,
    errores,
    avisos,
  };
}

// ── Lectura de celdas ─────────────────────────────────────────────────────────

/** Un número entero escrito en la celda, o NaN si dice otra cosa. */
export function numeroDe(texto: string): number {
  return /^\d+$/.test(texto) ? Number(texto) : Number.NaN;
}

/**
 * Una fecha como `AAAA-MM-DD`, venga como venga: una celda de fecha, un número
 * de serie de Excel en una celda sin formato, o texto en `dd/mm/aaaa`. Si no se
 * entiende, null; si se entiende pero no existe —el 31 de febrero—, la rechaza
 * después `fechaDeConsagracionSchema`, con su mensaje.
 */
export function fechaDe(v: ValorLeido): string | null {
  if (v instanceof Date) return diaDeCelda(v);
  if (typeof v === "number") {
    // Días desde el 30/12/1899, que es como Excel cuenta.
    return Number.isInteger(v) && v > 0
      ? diaDeCelda(new Date(Date.UTC(1899, 11, 30) + v * 86_400_000))
      : null;
  }
  const t = v.trim();
  const dma = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  if (dma) return `${dma[3]}-${dma[2]!.padStart(2, "0")}-${dma[1]!.padStart(2, "0")}`;
  const amd = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (amd) return `${amd[1]}-${amd[2]!.padStart(2, "0")}-${amd[3]!.padStart(2, "0")}`;
  return null;
}

/** «JOV», «Jóvenes» o «JOV — Jóvenes», como venga del desplegable o a mano. */
function modalidadDe(texto: string): Modalidad | null {
  const codigo = /^([A-Za-z]{3})(\b|$)/.exec(texto.trim())?.[1]?.toUpperCase();
  const porCodigo = MODALIDADES.find((m) => m === codigo);
  if (porCodigo) return porCodigo;
  return MODALIDADES.find((m) => iguales(MODALIDAD_LABELS[m], texto)) ?? null;
}
