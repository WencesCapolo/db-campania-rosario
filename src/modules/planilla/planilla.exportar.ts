import type { CurrentUser } from "@/modules/user/user.types";
import {
  PeregrinaRepository,
  type PeregrinaConTerritorio,
} from "@/modules/peregrina/peregrina.repository";
import {
  ESTADO_LABELS,
  MODALIDAD_LABELS,
  TIPO_LABELS,
  identificacionDe,
  type FiltrosDeInventario,
} from "@/modules/peregrina/peregrina.types";
import { MisioneroRepository } from "@/modules/misionero/misionero.repository";
import { mapearMatrimonio, mapearMisionero } from "@/modules/misionero/misionero.mapper";
import { CENTRO_LABELS, type MisioneroDTO } from "@/modules/misionero/misionero.types";
import type { CentroTipo } from "@/modules/misionero/misionero.schema";
import { valorDeTenedor, type Tenedor } from "@/modules/misionero/matrimonio.types";
import { AsignacionRepository } from "@/modules/asignacion/asignacion.repository";
import { acotarALaDiocesis } from "@/lib/authorization/capacidades";
import { nombreCompleto, nombreDeTenedor } from "@/lib/formato";
import { celdaDeFecha, escribirLibro, type ColumnaDeSalida } from "./planilla.libro";
import { type FiltrosDeMisionerosParaExportar } from "./planilla.types";

/** Las dos descargas: los listados con sus filtros, enteros, como planilla (ADR 0017). */

/** El listado de Peregrinas con sus filtros, entero, como planilla. */
export async function exportarPeregrinas(
  actor: CurrentUser,
  filtros: FiltrosDeInventario
): Promise<Buffer> {
  const filas = await PeregrinaRepository.findFiltradas(
    acotarALaDiocesis(actor, filtros, "PlanillaService.peregrinas")
  );

  const columnas: ColumnaDeSalida[] = [
    { titulo: "Identificación", ancho: 18 },
    { titulo: "Código", ancho: 16 },
    { titulo: "Numeración anterior", ancho: 20 },
    { titulo: "Modalidad", ancho: 10 },
    { titulo: "Nombre de la Modalidad", ancho: 30 },
    { titulo: "Tipo", ancho: 12 },
    { titulo: "Estado", ancho: 20 },
    { titulo: "¿Quién la tiene?", ancho: 32 },
    { titulo: "Teléfono", ancho: 24 },
    { titulo: "WhatsApp", ancho: 24 },
    { titulo: "Email", ancho: 34 },
    { titulo: "Diócesis/Localidad", ancho: 26 },
    { titulo: "Provincia", ancho: 20 },
    { titulo: "Región", ancho: 10 },
    { titulo: "Fecha de consagración", ancho: 14, fecha: true },
  ];

  return escribirLibro([
    {
      nombre: "Peregrinas",
      columnas,
      filas: filas.map((f) => [
        identificacionDe(f.peregrina),
        f.peregrina.codigo,
        f.peregrina.numeracionAnterior,
        f.peregrina.modalidad,
        MODALIDAD_LABELS[f.peregrina.modalidad],
        TIPO_LABELS[f.peregrina.tipo],
        ESTADO_LABELS[f.peregrina.estado],
        f.tenedorActual ? nombreDeTenedor(f.tenedorActual) : "Nadie",
        contacto(f.personasActuales, "telefono"),
        contacto(f.personasActuales, "whatsapp"),
        contacto(f.personasActuales, "email"),
        f.diocesis.nombre,
        f.provincia.nombre,
        f.diocesis.region,
        celdaDeFecha(f.peregrina.fechaConsagracion),
      ]),
    },
  ]);
}

/**
 * El listado de Misioneros con sus filtros, entero, como planilla.
 *
 * Una fila por **persona** y no por Tenedor: una planilla se ordena por
 * apellido, y un matrimonio en una celda no se ordena. Los dos cónyuges dicen
 * con quién están casados y llevan las imágenes de la casa.
 */
export async function exportarMisioneros(
  actor: CurrentUser,
  filtros: FiltrosDeMisionerosParaExportar
): Promise<Buffer> {
  const roster = await MisioneroRepository.findFiltrados(
    acotarALaDiocesis(actor, filtros, "PlanillaService.misioneros")
  );

  const tenedores: Tenedor[] = roster.map((f) =>
    f.tipo === "persona"
      ? { tipo: "persona", id: f.persona.misionero.id }
      : { tipo: "matrimonio", id: f.matrimonio.matrimonio.id }
  );
  const imagenes = new Map<string, string[]>();
  for (const t of await AsignacionRepository.findAbiertasDeTenedores(tenedores)) {
    const clave = valorDeTenedor(t.tenedor);
    imagenes.set(clave, [...(imagenes.get(clave) ?? []), t.peregrinaIdentificacion]);
  }

  const fila = (
    p: MisioneroDTO,
    tenedor: Tenedor,
    conyuge: MisioneroDTO | null,
    centro: { tipo: CentroTipo | null; nombre: string | null }
  ) => [
    p.apellido,
    p.nombre,
    p.telefono,
    p.whatsapp,
    p.email,
    p.diocesisLocalidad.nombre,
    p.provincia,
    p.region,
    centro.tipo ? CENTRO_LABELS[centro.tipo] : null,
    centro.nombre,
    celdaDeFecha(p.fechaConsagracion),
    conyuge ? nombreCompleto(conyuge) : null,
    (imagenes.get(valorDeTenedor(tenedor)) ?? []).join(", ") || null,
  ];

  const filas = roster.flatMap((f) => {
    if (f.tipo === "persona") {
      const p = mapearMisionero(f.persona);
      return [
        fila(p, { tipo: "persona", id: p.id }, null, {
          tipo: p.centroTipo,
          nombre: p.centroNombre,
        }),
      ];
    }
    const m = mapearMatrimonio(f.matrimonio);
    const casa: Tenedor = { tipo: "matrimonio", id: m.id };
    const centro = { tipo: m.centroTipo, nombre: m.centroNombre };
    return [
      fila(m.misioneroA, casa, m.misioneroB, centro),
      fila(m.misioneroB, casa, m.misioneroA, centro),
    ];
  });

  return escribirLibro([
    {
      nombre: "Misioneros",
      columnas: [
        { titulo: "Apellido", ancho: 20 },
        { titulo: "Nombre", ancho: 20 },
        { titulo: "Teléfono", ancho: 18 },
        { titulo: "WhatsApp", ancho: 18 },
        { titulo: "Email", ancho: 30 },
        { titulo: "Diócesis/Localidad", ancho: 26 },
        { titulo: "Provincia", ancho: 20 },
        { titulo: "Región", ancho: 10 },
        { titulo: "Tipo de Centro", ancho: 14 },
        { titulo: "Nombre del Centro", ancho: 28 },
        { titulo: "Fecha de consagración", ancho: 14, fecha: true },
        { titulo: "Matrimonio con", ancho: 26 },
        { titulo: "Imágenes a cargo", ancho: 30 },
      ],
      filas,
    },
  ]);
}

/** De un Matrimonio, el dato de cada uno con su nombre. */
function contacto(
  personas: PeregrinaConTerritorio["personasActuales"],
  dato: "telefono" | "whatsapp" | "email"
): string | null {
  if (personas.length === 1) return personas[0][dato];
  const conDato = personas.filter((p) => p[dato]);
  return conDato.map((p) => `${p.nombre}: ${p[dato]}`).join(" / ") || null;
}
