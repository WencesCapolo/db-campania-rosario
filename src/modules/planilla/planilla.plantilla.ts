import type { CurrentUser } from "@/modules/user/user.types";
import {
  MODALIDAD_LABELS,
  MODALIDADES,
  TIPO_LABELS,
} from "@/modules/peregrina/peregrina.types";
import { peregrinaTipoEnum, type Modalidad } from "@/modules/peregrina/peregrina.schema";
import { CENTRO_LABELS, CENTRO_TIPOS } from "@/modules/misionero/misionero.types";
import { TerritorioRepository } from "@/modules/territorio/territorio.repository";
import {
  cargaLaModalidad,
  diocesisPropia,
  modalidadPropia,
} from "@/lib/authorization/capacidades";
import { escribirLibro, type HojaDeSalida } from "./planilla.libro";
import { etiquetaDeTerritorio } from "./planilla.lectura";
import { COLUMNAS, HOJA_DE_MISIONEROS, MAXIMO_DE_FILAS } from "./planilla.types";

/**
 * La plantilla para importar, armada para este Actor: los desplegables salen
 * de la base y de los enums, y traen sólo lo que el Actor carga — su
 * Diócesis/Localidad, o todas para quien no tiene una, y sus Modalidades —
 * porque cualquier otra opción terminaría en un error al revisar.
 */
export async function armarPlantilla(actor: CurrentUser): Promise<Buffer> {
  const diocesis = diocesisPropia(actor);
  const territorios = (await TerritorioRepository.findDiocesisLocalidades()).filter(
    (t) => diocesis === null || t.diocesis.id === diocesis
  );
  const modalidades = MODALIDADES.filter((m) => cargaLaModalidad(actor.role, m));

  const listas = {
    diocesis: territorios.map((t) => etiquetaDeTerritorio(t.diocesis.nombre, t.provincia.nombre)),
    modalidades: modalidades.map(etiquetaDeModalidad),
    tipos: peregrinaTipoEnum.enumValues.map((t) => TIPO_LABELS[t]),
    centros: CENTRO_TIPOS.map((c) => CENTRO_LABELS[c]),
  };
  const rango = (columna: string, n: number) =>
    `Listas!$${columna}$1:$${columna}$${Math.max(n, 1)}`;

  const propia = modalidadPropia(actor.role);

  const misioneros: HojaDeSalida = {
    nombre: HOJA_DE_MISIONEROS,
    filasParaLlenar: MAXIMO_DE_FILAS,
    filas: [],
    columnas: [
      {
        titulo: COLUMNAS.nombre,
        ancho: 18,
        ayuda: "Vacío si la fila trae sólo una imagen.",
      },
      {
        titulo: COLUMNAS.apellido,
        ancho: 18,
        ayuda: "Vacío si la fila trae sólo una imagen.",
      },
      { titulo: COLUMNAS.telefono, ancho: 16 },
      { titulo: COLUMNAS.whatsapp, ancho: 16 },
      { titulo: COLUMNAS.email, ancho: 26 },
      {
        titulo: COLUMNAS.diocesis,
        ancho: 34,
        obligatoria: true,
        lista: rango("A", listas.diocesis.length),
        ayuda: "Elegila de la lista. La imagen de la fila queda en la misma.",
      },
      { titulo: COLUMNAS.centroTipo, ancho: 14, lista: rango("D", listas.centros.length) },
      { titulo: COLUMNAS.centroNombre, ancho: 24 },
      {
        titulo: COLUMNAS.fechaConsagracion,
        ancho: 16,
        fecha: true,
        ayuda: "Del Misionero. Día, mes y año: 15/08/1998.",
      },
      {
        titulo: COLUMNAS.codigo,
        ancho: 22,
        ayuda:
          "Si la imagen ya está en el sistema y no la tiene nadie: su Código, " +
          "como «CBA JOV 00012». Se le entrega al Misionero de la fila. Si la " +
          "imagen es nueva, dejá esta vacía y llená las de la imagen nueva.",
      },
      {
        titulo: COLUMNAS.modalidad,
        ancho: 30,
        lista: rango("B", listas.modalidades.length),
        ayuda: propia
          ? `Tu usuario carga sólo imágenes de ${MODALIDAD_LABELS[propia]}.`
          : "Si la fila trae una imagen nueva, es obligatoria.",
      },
      {
        titulo: COLUMNAS.tipo,
        ancho: 14,
        lista: rango("C", listas.tipos.length),
        ayuda: "Si se deja vacío, es Peregrina.",
      },
      {
        titulo: COLUMNAS.numero,
        ancho: 14,
        ayuda:
          "El número que la imagen ya tiene escrito. Vacío: el sistema le da el " +
          "siguiente, salvo que escribas su numeración anterior.",
      },
      {
        titulo: COLUMNAS.numeracionAnterior,
        ancho: 22,
        ayuda:
          "Lo que la imagen tenía escrito antes del formato de la Campaña, tal " +
          "como se lee. Sin número, queda registrada así y sin Código.",
      },
      {
        titulo: COLUMNAS.fechaImagen,
        ancho: 18,
        fecha: true,
        ayuda: "De la imagen. Día, mes y año: 15/08/1998.",
      },
    ],
  };

  const comoLlenarla: HojaDeSalida = {
    nombre: "Cómo llenarla",
    columnas: [{ titulo: "Cómo llenar la planilla", ancho: 110 }],
    filas: [
      ["En la hoja «Misioneros», cada fila trae un Misionero nuevo, un Misionero con su imagen, o sólo una imagen. La Diócesis/Localidad es obligatoria siempre."],
      ["Un Misionero lleva Nombre y Apellido. Si se le asigna una imagen que ya está en el sistema, escribí su Código; si la imagen es nueva, llená las columnas «… de la imagen nueva»."],
      ["Una imagen sola, que no se le entrega a nadie: dejá vacíos Nombre y Apellido y llená las columnas «… de la imagen nueva»."],
      ["Los matrimonios se cargan como dos filas, una por persona, y se arman después en la plataforma."],
      ["Al subirla, el sistema revisa cada fila y dice qué corregir. Si alguna tiene un error no se carga ninguna: corregí la planilla y volvé a subirla."],
      ["Lo que ya estaba cargado se saltea, así que volver a subir una planilla no duplica nada."],
      [`Hasta ${MAXIMO_DE_FILAS} filas por planilla. Esta planilla sólo crea registros: no cambia los que ya existen.`],
    ],
  };

  // Una hoja por lista, en columnas, y oculta: los desplegables la leen.
  const largo = Math.max(...Object.values(listas).map((l) => l.length));
  const hojaDeListas: HojaDeSalida = {
    nombre: "Listas",
    oculta: true,
    columnas: ["A", "B", "C", "D"].map((titulo) => ({ titulo, ancho: 30 })),
    filas: [],
  };
  for (let i = 0; i < largo; i++) {
    hojaDeListas.filas.push([
      listas.diocesis[i] ?? null,
      listas.modalidades[i] ?? null,
      listas.tipos[i] ?? null,
      listas.centros[i] ?? null,
    ]);
  }

  return escribirLibro([misioneros, comoLlenarla, hojaDeListas]);
}

function etiquetaDeModalidad(m: Modalidad): string {
  return `${m} — ${MODALIDAD_LABELS[m]}`;
}
