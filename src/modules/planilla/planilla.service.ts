import { enNombreDe } from "@/db/unidad-de-trabajo";
import type { CurrentUser } from "@/modules/user/user.types";
import {
  PeregrinaRepository,
  codigoRepetidoEn,
} from "@/modules/peregrina/peregrina.repository";
import { MODALIDAD_LABELS, componerCodigo } from "@/modules/peregrina/peregrina.types";
import { type Modalidad } from "@/modules/peregrina/peregrina.schema";
import { esSegundaAsignacionAbierta } from "@/modules/asignacion/asignacion.repository";
import {
  cargaLaModalidad,
  enSuDiocesis,
  exigirDiocesis,
  exigirModalidad,
  modalidadPropia,
} from "@/lib/authorization/capacidades";
import { ConflictoError, ValidacionError } from "@/lib/errors";
import { nombreDeTenedor } from "@/lib/formato";
import { Resolutor, leerFilas } from "./planilla.lectura";
import { PlanillaRepository, type CargaDePlanilla } from "./planilla.repository";
import {
  COLUMNAS,
  COLUMNAS_OBLIGATORIAS,
  HOJA_DE_MISIONEROS,
  type FilaRevisadaDTO,
  type RevisionDTO,
  type TotalesDeCargaDTO,
} from "./planilla.types";
import { exportarMisioneros, exportarPeregrinas } from "./planilla.exportar";
import { armarPlantilla } from "./planilla.plantilla";
import {
  avisarRepetidas,
  clasificar,
  leerLoQueYaEsta,
  codigoDeFila,
  claveDeNumeracion,
  type LoQueYaEsta,
} from "./planilla.existentes";
import { leerFila, type FilaPlaneada } from "./planilla.fila";

/**
 * PlanillaService (ADR 0017). The import is held to exactly what the same write
 * by hand is held to: the same Zod schemas, `exigirModalidad`, and `asignar`'s guards.
 */
export class PlanillaService {
  // ── Descargas ──────────────────────────────────────────────────────────────

  static peregrinas = exportarPeregrinas;
  static misioneros = exportarMisioneros;
  static plantilla = armarPlantilla;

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
              "otra persona, usá «Registrar cambio del portador de una imagen» en la plataforma."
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
