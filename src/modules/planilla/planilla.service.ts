import { enNombreDe } from "@/db/unidad-de-trabajo";
import type { CurrentUser } from "@/modules/user/user.types";
import {
  PeregrinaRepository,
  codigoRepetidoEn,
  type PeregrinaConTerritorio,
} from "@/modules/peregrina/peregrina.repository";
import {
  ESTADO_LABELS,
  MODALIDAD_LABELS,
  MODALIDADES,
  TIPO_LABELS,
  componerCodigo,
  createPeregrinaSchema,
  identificacionDe,
  normalizarCodigo,
  type CreatePeregrinaInput,
  type FiltrosDeInventario,
} from "@/modules/peregrina/peregrina.types";
import {
  peregrinaTipoEnum,
  type Modalidad,
  type PeregrinaTipo,
} from "@/modules/peregrina/peregrina.schema";
import { MisioneroRepository } from "@/modules/misionero/misionero.repository";
import { mapearMatrimonio, mapearMisionero } from "@/modules/misionero/misionero.mapper";
import {
  CENTRO_LABELS,
  CENTRO_TIPOS,
  createMisioneroSchema,
  type CreateMisioneroInput,
  type MisioneroDTO,
} from "@/modules/misionero/misionero.types";
import type { CentroTipo } from "@/modules/misionero/misionero.schema";
import { valorDeTenedor, type Tenedor } from "@/modules/misionero/matrimonio.types";
import {
  AsignacionRepository,
  esSegundaAsignacionAbierta,
} from "@/modules/asignacion/asignacion.repository";
import { TerritorioRepository } from "@/modules/territorio/territorio.repository";
import { normalizarNombre } from "@/modules/territorio/territorio.reference";
import {
  acotarALaDiocesis,
  cargaLaModalidad,
  diocesisPropia,
  enSuDiocesis,
  exigirDiocesis,
  exigirModalidad,
  modalidadPropia,
} from "@/lib/authorization/capacidades";
import { ConflictoError, ValidacionError } from "@/lib/errors";
import {
  nombreCompleto,
  nombreDeTenedor,
  nombreEnLista,
} from "@/lib/formato";
import {
  celdaDeFecha,
  claveDeTitulo,
  escribirLibro,
  type ColumnaDeSalida,
  type FilaLeida,
  type HojaDeSalida,
  type ValorLeido,
} from "./planilla.libro";
import {
  Resolutor,
  diaDeCelda,
  etiquetaDeTerritorio,
  iguales,
  leerFilas,
  textoDe,
  type TerritorioDeImportacion,
} from "./planilla.lectura";
import { PlanillaRepository, type CargaDePlanilla } from "./planilla.repository";
import {
  COLUMNAS,
  COLUMNAS_DE_IMAGEN_NUEVA,
  COLUMNAS_DE_PERSONA,
  COLUMNAS_OBLIGATORIAS,
  HOJA_DE_MISIONEROS,
  MAXIMO_DE_FILAS,
  type ColumnaDeImportacion,
  type FilaRevisadaDTO,
  type FiltrosDeMisionerosParaExportar,
  type RevisionDTO,
  type TotalesDeCargaDTO,
} from "./planilla.types";

/**
 * PlanillaService — ADR 0017.
 *
 * Downstream of every other module, like `tablero`, and for the same reason: it
 * composes their repositories — Misionero, Peregrina, Asignación and the
 * territory — and nothing imports it.
 *
 * Every method takes the Actor first (ADR 0001). The downloads are reads, so
 * every rol has them. The import is three kinds of write, and each is held to
 * exactly what the same write by hand is held to: the same Zod schemas, the
 * same `exigirModalidad`, the same guards `asignar` applies.
 */
export class PlanillaService {
  // ── Descargas ──────────────────────────────────────────────────────────────

  /** El listado de Peregrinas con sus filtros, entero, como planilla. */
  static async peregrinas(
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
  static async misioneros(
    actor: CurrentUser,
    filtros: FiltrosDeMisionerosParaExportar
  ): Promise<Buffer> {
    const { imagen, ...delRoster } = filtros;
    let roster = await MisioneroRepository.findFiltrados(
      acotarALaDiocesis(actor, delRoster, "PlanillaService.misioneros")
    );

    // El filtro de tenencia, como lo hace el listado: la intersección con los
    // Tenedores que tienen —o no— alguna imagen, sin mirar dónde está la imagen.
    if (imagen) {
      const conOSin =
        imagen === "sin"
          ? await AsignacionRepository.findTenedoresSinPeregrina()
          : await AsignacionRepository.findTenedoresConPeregrina();
      const claves = new Set(conOSin.map((t) => valorDeTenedor(t)));
      roster = roster.filter((f) =>
        claves.has(
          valorDeTenedor(
            f.tipo === "persona"
              ? { tipo: "persona", id: f.persona.misionero.id }
              : { tipo: "matrimonio", id: f.matrimonio.matrimonio.id }
          )
        )
      );
    }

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

  /**
   * La plantilla para importar, armada para este Actor: los desplegables salen
   * de la base y de los enums, y traen sólo lo que el Actor carga — su
   * Diócesis/Localidad, o todas para quien no tiene una, y sus Modalidades —
   * porque cualquier otra opción terminaría en un error al revisar.
   */
  static async plantilla(actor: CurrentUser): Promise<Buffer> {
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

  // ── Importar ───────────────────────────────────────────────────────────────

  /** Lee la planilla y dice, fila por fila, qué se cargaría y qué está mal. */
  static async revisar(actor: CurrentUser, archivo: Buffer): Promise<RevisionDTO> {
    return (await PlanillaService.planificar(actor, archivo)).revision;
  }

  /**
   * Carga la planilla — todo o nada.
   *
   * Se revisa otra vez, sobre el estado de la base de ahora y no el de cuando
   * se mostró la revisión: alguien pudo entregar una de esas imágenes en el
   * medio. Primero la Modalidad de cada imagen, con `exigirModalidad`, para que
   * una planilla fuera del rol sea una denegación registrada y no un error de
   * validación más. Después, si queda un solo error, no se escribe nada. Una
   * fila ya cargada no escribe nada, así que no se le exige nada (ADR 0021).
   */
  static async importar(
    actor: CurrentUser,
    archivo: Buffer
  ): Promise<TotalesDeCargaDTO> {
    return enNombreDe(actor, async () => {
      const operacion = "PlanillaService.importar";
      const { revision, filas } = await PlanillaService.planificar(actor, archivo);
      const aCargar = filas.filter((f) => !f.yaCargada);

      for (const f of aCargar) {
        if (f.diocesisLocalidadId) exigirDiocesis(actor, f.diocesisLocalidadId, operacion);
        if (f.modalidad) exigirModalidad(actor, f.modalidad, operacion);
      }

      if (!revision.lista) {
        throw new ValidacionError(
          "La planilla tiene errores, así que no se cargó nada. Revisala de nuevo."
        );
      }

      const carga: CargaDePlanilla = { misioneros: [], peregrinas: [], aperturas: [] };
      const ahora = new Date();

      for (const f of aCargar) {
        let misioneroId: string | null = null;
        if (f.misionero) {
          misioneroId = crypto.randomUUID();
          carga.misioneros.push({
            id: misioneroId,
            nombre: f.misionero.nombre,
            apellido: f.misionero.apellido,
            telefono: f.misionero.telefono ?? null,
            whatsapp: f.misionero.whatsapp ?? null,
            email: f.misionero.email ?? null,
            estado: "activo",
            diocesisLocalidadId: f.misionero.diocesisLocalidadId,
            centroTipo: f.misionero.centroTipo ?? null,
            centroNombre: f.misionero.centroNombre ?? null,
            fechaConsagracion: f.misionero.fechaConsagracion ?? null,
            resumenesAnuales: "{}",
            createdById: actor.id,
          });
        }

        let peregrinaId: string | null = null;
        if (f.imagen?.tipo === "existente") peregrinaId = f.imagen.peregrinaId;
        if (f.imagen?.tipo === "nueva") {
          peregrinaId = crypto.randomUUID();
          const n = f.imagen.datos;
          carga.peregrinas.push({
            id: peregrinaId,
            ...(f.imagen.codigo && {
              codigo: f.imagen.codigo.codigo,
              codigoNum: f.imagen.codigo.numero,
            }),
            ...(n.numeracionAnterior !== undefined && {
              numeracionAnterior: n.numeracionAnterior,
            }),
            fechaConsagracion: n.fechaConsagracion ?? null,
            tipo: n.tipo,
            estado: "activa",
            modalidad: n.modalidad,
            diocesisLocalidadId: n.diocesisLocalidadId,
            createdById: actor.id,
          });
        }

        if (peregrinaId && misioneroId) {
          carga.aperturas.push({
            peregrinaId,
            tenedor: { tipo: "persona", id: misioneroId },
            abiertaAt: ahora,
            registradaPorId: actor.id,
            notaApertura: "Cargada desde una planilla.",
          });
        }
      }

      try {
        await PlanillaRepository.cargar(carga);
      } catch (error) {
        const codigo = codigoRepetidoEn(error);
        if (codigo !== null) {
          throw new ConflictoError(
            `Mientras tanto alguien registró una imagen con el Código ${codigo}. ` +
              "No se cargó nada: revisá la planilla de nuevo."
          );
        }
        if (esSegundaAsignacionAbierta(error)) {
          throw new ConflictoError(
            "Mientras tanto alguien entregó una de las imágenes de la planilla. " +
              "No se cargó nada: revisá la planilla de nuevo."
          );
        }
        throw error;
      }

      return revision.totales;
    });
  }

  /**
   * La revisión, y lo que se escribiría si la revisión está lista. Una sola
   * función para las dos, así lo que se muestra y lo que se carga no pueden
   * contar historias distintas.
   */
  private static async planificar(
    actor: CurrentUser,
    archivo: Buffer
  ): Promise<{ revision: RevisionDTO; filas: FilaPlaneada[] }> {
    const vacia = (errores: string[]) => ({
      revision: {
        filas: [],
        errores,
        lista: false,
        totales: { misioneros: 0, imagenesNuevas: 0, entregas: 0, yaCargadas: 0 },
      },
      filas: [],
    });

    const hoja = await leerFilas(
      archivo,
      HOJA_DE_MISIONEROS,
      COLUMNAS_OBLIGATORIAS.map((c) => COLUMNAS[c])
    );
    if ("error" in hoja) return vacia([hoja.error]);

    const territorios = await Resolutor.deLosVigentes();

    // ── Cada fila por sí sola ──
    const filas = hoja.filas.map((f) => leerFila(f, territorios));
    for (const f of filas) {
      if (f.diocesisLocalidadId && !enSuDiocesis(actor, f.diocesisLocalidadId)) {
        f.errores.push("Es de otra Diócesis/Localidad. Tu usuario carga sólo la suya.");
      }
    }

    // ── Contra la base: lo que ya está se saltea ──
    const base = await leerLoQueYaEsta(filas);
    for (const f of filas) {
      if (f.errores.length === 0) clasificar(f, base);
    }

    // ── Lo que se va a escribir, contra la base y contra las otras filas ──
    const aCargar = filas.filter((f) => !f.yaCargada);
    await PlanillaService.revisarImagenes(actor, aCargar, base);
    avisarRepetidas(aCargar);

    const revision: RevisionDTO = {
      filas: filas.map(
        (f): FilaRevisadaDTO => ({
          numero: f.numero,
          misionero: f.nombreMostrado,
          imagen: f.imagenMostrada,
          yaCargada: f.yaCargada,
          errores: [...new Set(f.errores)],
          avisos: [...new Set(f.avisos)],
        })
      ),
      errores: [],
      lista: filas.every((f) => f.errores.length === 0),
      totales: {
        misioneros: aCargar.filter((f) => f.misionero !== null).length,
        imagenesNuevas: aCargar.filter((f) => f.imagen?.tipo === "nueva").length,
        entregas: aCargar.filter((f) => f.imagen !== null && f.misionero !== null).length,
        yaCargadas: filas.length - aCargar.length,
      },
    };

    return { revision, filas };
  }

  /**
   * Las imágenes que la planilla escribe, contra la base y entre sí: las
   * guardas de `AsignacionService.asignar` y de `PeregrinaService.create`, fila
   * por fila.
   */
  private static async revisarImagenes(
    actor: CurrentUser,
    filas: FilaPlaneada[],
    base: LoQueYaEsta
  ): Promise<void> {
    // Un Código en dos filas es un error en las dos: no hay forma de saber
    // cuál de las dos personas se la lleva, ni cuál imagen nueva es la real.
    const filasPorCodigo = new Map<string, number[]>();
    for (const f of filas) {
      const c = codigoDeFila(f);
      if (c) filasPorCodigo.set(c, [...(filasPorCodigo.get(c) ?? []), f.numero]);
    }

    const negativaDelRol = (m: Modalidad) =>
      `Tu usuario carga sólo imágenes de ${MODALIDAD_LABELS[modalidadPropia(actor.role) ?? m]}, ` +
      `y esta es de ${MODALIDAD_LABELS[m]}.`;

    for (const f of filas) {
      const img = f.imagen;
      if (!img) continue;

      const codigo = codigoDeFila(f);
      const repetida = codigo ? filasPorCodigo.get(codigo) ?? [] : [];
      if (codigo && repetida.length > 1) {
        f.errores.push(
          `El Código ${codigo} está en más de una fila (${repetida.join(", ")}).`
        );
      }

      if (img.tipo === "existente") {
        const encontrada = base.porCodigo.get(img.codigoEscrito);
        if (!encontrada) {
          f.errores.push(
            `No hay ninguna imagen con el Código ${img.codigoEscrito}. Si es nueva, ` +
              "dejá vacío el Código y llená las columnas de la imagen nueva."
          );
          continue;
        }
        img.peregrinaId = encontrada.peregrina.id;
        if (
          f.diocesisLocalidadId &&
          encontrada.peregrina.diocesisLocalidadId !== f.diocesisLocalidadId
        ) {
          f.errores.push(
            f.misionero
              ? `La imagen ${img.codigoEscrito} es de ${encontrada.diocesis.nombre}, y se ` +
                  "entrega sólo a alguien de esa misma Diócesis/Localidad."
              : `La imagen ${img.codigoEscrito} es de ${encontrada.diocesis.nombre}, ` +
                  "no de la Diócesis/Localidad de la fila."
          );
        }
        // Sin Misionero no hay entrega: la fila nombra una imagen que ya está.
        if (!f.misionero) continue;
        f.modalidad = encontrada.peregrina.modalidad;
        if (!cargaLaModalidad(actor.role, encontrada.peregrina.modalidad)) {
          f.errores.push(negativaDelRol(encontrada.peregrina.modalidad));
        }
        if (encontrada.tenedorActual) {
          f.errores.push(
            `La imagen ${img.codigoEscrito} ya la tiene ` +
              `${nombreDeTenedor(encontrada.tenedorActual)}. Para pasársela a ` +
              "otra persona, usá «Entregar una imagen» en la plataforma."
          );
        }
        continue;
      }

      f.modalidad = img.datos.modalidad;
      if (!cargaLaModalidad(actor.role, img.datos.modalidad)) {
        f.errores.push(negativaDelRol(img.datos.modalidad));
      }
      if (img.codigo && base.porCodigo.has(img.codigo.codigo)) {
        f.errores.push(
          `Ya hay una imagen con el Código ${img.codigo.codigo}. Revisá el número, ` +
            "o si es esa imagen, escribí su Código en la columna de imágenes ya cargadas."
        );
      }
      const numeracion = img.datos.numeracionAnterior;
      const conLaMisma =
        !img.codigo && numeracion !== undefined
          ? base.porNumeracion.get(claveDeNumeracion(img.datos.diocesisLocalidadId, numeracion))
          : undefined;
      if (conLaMisma?.[0]) {
        const quien = conLaMisma[0].tenedorActual;
        f.errores.push(
          `Ya hay una imagen «${numeracion}» en esta Diócesis/Localidad` +
            (quien ? `, y la tiene ${nombreDeTenedor(quien)}. ` : ". ") +
            "Si es esa, sacá la fila; si es otra, escribile un número."
        );
      }
    }

    // Las nuevas sin número ni numeración anterior: el siguiente número libre
    // de su Provincia y Modalidad, salteando los que la planilla escribe a mano.
    const pedidos = new Map<string, { provincia: { id: string; abreviatura: string }; modalidad: Modalidad; filas: FilaPlaneada[] }>();
    for (const f of filas) {
      if (f.imagen?.tipo !== "nueva" || !f.imagen.automatico) continue;
      const clave = `${f.imagen.provincia.id}:${f.imagen.datos.modalidad}`;
      const pedido = pedidos.get(clave) ?? {
        provincia: f.imagen.provincia,
        modalidad: f.imagen.datos.modalidad,
        filas: [],
      };
      pedido.filas.push(f);
      pedidos.set(clave, pedido);
    }
    for (const pedido of pedidos.values()) {
      const ocupados = new Set(
        filas.flatMap((f) =>
          f.imagen?.tipo === "nueva" &&
          f.imagen.codigo &&
          !f.imagen.automatico &&
          f.imagen.provincia.id === pedido.provincia.id &&
          f.imagen.datos.modalidad === pedido.modalidad
            ? [f.imagen.codigo.numero]
            : []
        )
      );
      let numero = await PeregrinaRepository.nextCodigoNum(
        pedido.provincia.abreviatura,
        pedido.modalidad
      );
      for (const f of pedido.filas) {
        while (ocupados.has(numero)) numero++;
        if (f.imagen?.tipo !== "nueva") continue;
        f.imagen.codigo = {
          codigo: componerCodigo(pedido.provincia.abreviatura, pedido.modalidad, numero),
          numero,
        };
        f.imagenMostrada = `${f.imagen.codigo.codigo} (nueva)`;
        numero++;
      }
    }
  }
}

// ── Lo que ya está cargado — ADR 0021 ─────────────────────────────────────────

/** Lo que la base ya tiene de lo que la planilla nombra, leído una vez. */
interface LoQueYaEsta {
  porCodigo: Map<string, PeregrinaConTerritorio>;
  /** Por `claveDeNumeracion`: no es única entre Diócesis (ADR 0012). */
  porNumeracion: Map<string, PeregrinaConTerritorio[]>;
  /** Los Misioneros vigentes con el nombre de una fila, por `claveDePersona`. */
  homonimos: Map<string, string[]>;
  /** Las imágenes que tiene alguno de esos Misioneros. */
  aCargoDeHomonimos: PeregrinaConTerritorio[];
}

function claveDePersona(m: { nombre: string; apellido: string; diocesisLocalidadId: string }): string {
  const n = (t: string) => normalizarNombre(t).replace(/\s+/g, " ");
  return `${m.diocesisLocalidadId}:${n(m.nombre)}:${n(m.apellido)}`;
}

function claveDeNumeracion(diocesisLocalidadId: string, numeracion: string): string {
  return `${diocesisLocalidadId}:${numeracion}`;
}

/** El Código que la fila nombra o escribe a mano, antes de numerar las demás. */
function codigoDeFila(f: FilaPlaneada): string | undefined {
  if (f.imagen?.tipo === "existente") return f.imagen.codigoEscrito;
  if (f.imagen?.tipo === "nueva") return f.imagen.codigo?.codigo;
  return undefined;
}

async function leerLoQueYaEsta(filas: FilaPlaneada[]): Promise<LoQueYaEsta> {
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
function clasificar(f: FilaPlaneada, base: LoQueYaEsta): void {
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
function avisarRepetidas(filas: FilaPlaneada[]): void {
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

// ── Lo que se planea con cada fila ────────────────────────────────────────────

type ImagenPlaneada =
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

interface FilaPlaneada {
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
function leerFila(fila: FilaLeida, territorios: Resolutor): FilaPlaneada {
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
function numeroDe(texto: string): number {
  return /^\d+$/.test(texto) ? Number(texto) : Number.NaN;
}

/**
 * Una fecha como `AAAA-MM-DD`, venga como venga: una celda de fecha, un número
 * de serie de Excel en una celda sin formato, o texto en `dd/mm/aaaa`. Si no se
 * entiende, null; si se entiende pero no existe —el 31 de febrero—, la rechaza
 * después `fechaDeConsagracionSchema`, con su mensaje.
 */
function fechaDe(v: ValorLeido): string | null {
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

function etiquetaDeModalidad(m: Modalidad): string {
  return `${m} — ${MODALIDAD_LABELS[m]}`;
}

/** «JOV», «Jóvenes» o «JOV — Jóvenes», como venga del desplegable o a mano. */
function modalidadDe(texto: string): Modalidad | null {
  const codigo = /^([A-Za-z]{3})(\b|$)/.exec(texto.trim())?.[1]?.toUpperCase();
  const porCodigo = MODALIDADES.find((m) => m === codigo);
  if (porCodigo) return porCodigo;
  return MODALIDADES.find((m) => iguales(MODALIDAD_LABELS[m], texto)) ?? null;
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
