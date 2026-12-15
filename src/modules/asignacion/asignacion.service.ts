import { enNombreDe } from "@/db/unidad-de-trabajo";
import {
  AsignacionRepository,
  esSegundaAsignacionAbierta,
  type AsignacionCompleta,
} from "./asignacion.repository";
import type {
  AsignacionDTO,
  AsignarInput,
  CorregirInput,
  DevolverInput,
  EntregarInput,
  RegistroDTO,
  TenenciaDeTenedorDTO,
} from "./asignacion.types";
import type { TenedorResueltoDTO } from "@/lib/tenedor";
import type { CurrentUser } from "@/modules/user/user.types";
import { PeregrinaRepository } from "@/modules/peregrina/peregrina.repository";
import type { PeregrinaConTerritorio } from "@/modules/peregrina/peregrina.repository";
import { identificacionDe } from "@/modules/peregrina/peregrina.types";
import { MatrimonioRepository } from "@/modules/misionero/matrimonio.repository";
import { MisioneroRepository } from "@/modules/misionero/misionero.repository";
import {
  valorDeTenedor,
  type Tenedor,
} from "@/modules/misionero/matrimonio.types";
import { nombreDeTenedor } from "@/lib/formato";
import {
  acotarALaDiocesis,
  enSuDiocesis,
  exigirDiocesis,
  exigirModalidad,
} from "@/lib/authorization/capacidades";
import type { FiltrosTerritoriales } from "@/modules/territorio/territorio.types";
import {
  ConflictoError,
  NoEncontradoError,
  ValidacionError,
} from "@/lib/errors";

const MS_POR_DIA = 24 * 60 * 60 * 1000;

/**
 * The chain of custody. A Peregrina has at most one open Asignación — checked here
 * for a sentence a person can act on, and by a partial unique index against races.
 * A Tenedor may hold several at once. An Asignación's Modalidad is its Peregrina's.
 */
export class AsignacionService {
  // ── Helpers ───────────────────────────────────────────────────────────────

  private static registro(usuarioId: string | null): RegistroDTO | null {
    return usuarioId ? { usuarioId } : null;
  }

  private static toDTO(row: AsignacionCompleta): AsignacionDTO {
    const a = row.asignacion;
    const fin = a.cerradaAt ?? new Date();

    return {
      id: a.id,
      peregrina: {
        id: a.peregrinaId,
        identificacion: row.peregrinaIdentificacion,
      },
      tenedor: row.tenedor,
      abiertaAt: a.abiertaAt,
      cerradaAt: a.cerradaAt,
      abierta: a.cerradaAt === null,
      // The interval, not a verdict: the screen draws the "estancada" line.
      diasEnCargo: Math.max(
        0,
        Math.floor((fin.getTime() - a.abiertaAt.getTime()) / MS_POR_DIA)
      ),
      registradaPor: { usuarioId: a.registradaPorId },
      cerradaPor: AsignacionService.registro(a.cerradaPorId),
      notaApertura: a.notaApertura,
      notaCierre: a.notaCierre,
      corregidaAt: a.corregidaAt,
      corregidaPor: AsignacionService.registro(a.corregidaPorId),
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
    };
  }

  /** The Peregrina about to be acted on, if it exists and is in the Actor's Diócesis/Localidad. */
  private static async exigirPeregrina(
    actor: CurrentUser,
    peregrinaId: string,
    operacion: string
  ): Promise<PeregrinaConTerritorio> {
    const row = await PeregrinaRepository.findById(peregrinaId);
    if (!row) throw new NoEncontradoError("No existe esa Peregrina.");
    exigirDiocesis(actor, row.peregrina.diocesisLocalidadId, operacion);
    return row;
  }

  /**
   * Image and Tenedor in one Diócesis/Localidad — ADR 0018. A rule of the
   * Campaña rather than a permission, so it holds for every rol. A couple's
   * territory is spouse A's.
   */
  private static async exigirMismaDiocesis(
    peregrina: PeregrinaConTerritorio,
    tenedor: Tenedor
  ): Promise<void> {
    const diocesis =
      tenedor.tipo === "persona"
        ? (await MisioneroRepository.findById(tenedor.id, { incluirBajas: true }))
            ?.misionero.diocesisLocalidadId
        : (await MatrimonioRepository.findById(tenedor.id, { incluirBajas: true }))
            ?.esposoA.misionero.diocesisLocalidadId;
    if (diocesis === peregrina.peregrina.diocesisLocalidadId) return;

    throw new ValidacionError(
      `La Peregrina ${identificacionDe(peregrina.peregrina)} es de ${peregrina.diocesis.nombre}, ` +
        "y se entrega sólo a alguien de esa misma Diócesis/Localidad."
    );
  }

  /**
   * El Tenedor sobre el que se va a escribir, o una negativa — una sola guarda
   * para las dos clases (ADR 0010).
   */
  private static async exigirTenedor(
    tenedor: Tenedor
  ): Promise<TenedorResueltoDTO> {
    const row = await AsignacionRepository.findTenedor(tenedor);
    if (!row) {
      throw new NoEncontradoError(
        tenedor.tipo === "persona"
          ? "No existe ese Misionero."
          : "No existe ese Matrimonio."
      );
    }
    return row;
  }

  /** Quien se fue de la Campaña — o el Matrimonio que terminó — no recibe nada. */
  private static exigirTenedorActivo(tenedor: TenedorResueltoDTO): void {
    if (!tenedor.deBaja) return;

    throw new ValidacionError(
      tenedor.tipo === "persona"
        ? `${nombreDeTenedor(tenedor)} está dado de baja, así que no puede ` +
          "tener una Peregrina a cargo. Reactivalo primero."
        : `El Matrimonio de ${nombreDeTenedor(tenedor)} está dado de baja, ` +
          "así que no puede tener una Peregrina a cargo."
    );
  }

  /**
   * Un Misionero casado nunca tiene una imagen solo (ADR 0010). Regla de negocio
   * sin restricción de storage; la corre toda puerta que abre un período.
   */
  private static async exigirQueNoEsteCasado(tenedor: Tenedor): Promise<void> {
    if (tenedor.tipo !== "persona") return;

    const casado = await MatrimonioRepository.deMisionero(tenedor.id);
    if (!casado) return;

    // La negativa nombra a la pareja, para decir a quién elegir.
    const pareja = await AsignacionRepository.findTenedor({
      tipo: "matrimonio",
      id: casado.id,
    });

    const comoSeLlaman = pareja
      ? `«${nombreDeTenedor(pareja)}»`
      : "que integra";

    throw new ValidacionError(
      `Esa persona está en el Matrimonio ${comoSeLlaman}, y un Matrimonio tiene ` +
        "la imagen a cargo como una sola persona. Elegí el Matrimonio en la lista."
    );
  }

  // ── Reads ──────────────────────────────────────────────────────────────────

  /**
   * The full chain of custody, oldest first. For an Extraviada the last entry
   * stays open on purpose: it is the answer to "who had it".
   */
  static async historialDePeregrina(
    actor: CurrentUser,
    peregrinaId: string
  ): Promise<AsignacionDTO[]> {
    await AsignacionService.exigirPeregrina(actor, peregrinaId, "AsignacionService.historialDePeregrina");

    const rows = await AsignacionRepository.findHistorialDePeregrina(peregrinaId);
    return rows.map(AsignacionService.toDTO);
  }

  /** Every Peregrina a Misionero has ever had charge of, including through their Matrimonio. */
  static async historialDeMisionero(
    actor: CurrentUser,
    misioneroId: string
  ): Promise<AsignacionDTO[]> {
    const misionero = await MisioneroRepository.findById(misioneroId, { incluirBajas: true });
    if (!misionero) throw new NoEncontradoError("No existe ese Misionero.");
    exigirDiocesis(actor, misionero.misionero.diocesisLocalidadId, "AsignacionService.historialDeMisionero");

    const rows = await AsignacionRepository.findHistorialDeMisionero(misioneroId);
    return rows.map(AsignacionService.toDTO);
  }

  /** Who has this image right now, or null because nobody does. */
  static async tenenciaActual(
    actor: CurrentUser,
    peregrinaId: string
  ): Promise<AsignacionDTO | null> {
    await AsignacionService.exigirPeregrina(actor, peregrinaId, "AsignacionService.tenenciaActual");

    const row = await AsignacionRepository.findAbiertaDePeregrina(peregrinaId);
    return row ? AsignacionService.toDTO(row) : null;
  }

  /**
   * Las imágenes que tiene cada Tenedor de una página del listado, con la clave
   * `valorDeTenedor` (los ids de persona y de pareja son espacios distintos).
   * Los ids llegan del cliente: sólo se nombran imágenes que el Actor puede leer.
   */
  static async tenenciasDeTenedores(
    actor: CurrentUser,
    tenedores: Tenedor[]
  ): Promise<TenenciaDeTenedorDTO[]> {
    const filas = await AsignacionRepository.findAbiertasDeTenedores(tenedores);

    const porTenedor = new Map<string, TenenciaDeTenedorDTO>();
    for (const t of tenedores) {
      porTenedor.set(valorDeTenedor(t), {
        tenedor: t,
        peregrinas: [],
      });
    }

    for (const fila of filas) {
      if (!enSuDiocesis(actor, fila.diocesisLocalidadId)) continue;
      const tenencia = porTenedor.get(valorDeTenedor(fila.tenedor));
      if (!tenencia) continue;

      tenencia.peregrinas.push({
        id: fila.peregrinaId,
        identificacion: fila.peregrinaIdentificacion,
      });
    }

    return [...porTenedor.values()];
  }

  /** Tenedores with their hands free, filtered by the holder's territory (a couple's is spouse A's). */
  static async listarTenedoresSinPeregrina(
    actor: CurrentUser,
    filtros: FiltrosTerritoriales = {}
  ): Promise<TenedorResueltoDTO[]> {
    return AsignacionRepository.findTenedoresSinPeregrina(
      acotarALaDiocesis(actor, filtros, "AsignacionService.listarTenedoresSinPeregrina")
    );
  }

  /** Tenedores holding at least one image — the other half of the listado's tenencia filter. */
  static async listarTenedoresConPeregrina(
    actor: CurrentUser,
    filtros: FiltrosTerritoriales = {}
  ): Promise<TenedorResueltoDTO[]> {
    return AsignacionRepository.findTenedoresConPeregrina(
      acotarALaDiocesis(actor, filtros, "AsignacionService.listarTenedoresConPeregrina")
    );
  }

  // ── Writes ─────────────────────────────────────────────────────────────────

  /**
   * Gives a Peregrina nobody has to a Tenedor. Refused, naming who has it, rather
   * than quietly closing their period.
   */
  static async asignar(
    actor: CurrentUser,
    input: AsignarInput
  ): Promise<AsignacionDTO> {
    return enNombreDe(actor, async () => {
      const operacion = "AsignacionService.asignar";

      const peregrina = await AsignacionService.exigirPeregrina(actor, input.peregrinaId, operacion);
      exigirModalidad(actor, peregrina.peregrina.modalidad, operacion);

      const tenedor = await AsignacionService.exigirTenedor(input.tenedor);
      AsignacionService.exigirTenedorActivo(tenedor);
      await AsignacionService.exigirQueNoEsteCasado(input.tenedor);
      await AsignacionService.exigirMismaDiocesis(peregrina, input.tenedor);

      const abierta = await AsignacionRepository.findAbiertaDePeregrina(input.peregrinaId);
      if (abierta) {
        throw new ConflictoError(
          `La Peregrina ${identificacionDe(peregrina.peregrina)} ya está a cargo de ` +
            `${nombreDeTenedor(abierta.tenedor)}. ` +
            "Si pasó a otra persona, usá «Pasar a otro Misionero» en lugar de asignarla de nuevo."
        );
      }

      return AsignacionService.abrirTraduciendoElConflicto(
        {
          peregrinaId: input.peregrinaId,
          tenedor: input.tenedor,
          registradaPorId: actor.id,
          notaApertura: input.nota ?? null,
        },
        identificacionDe(peregrina.peregrina)
      );
    });
  }

  /** Hands the image on: one transaction closes the outgoing period and opens the next. */
  static async entregar(
    actor: CurrentUser,
    input: EntregarInput
  ): Promise<{ cerrada: AsignacionDTO; abierta: AsignacionDTO }> {
    return enNombreDe(actor, async () => {
      const operacion = "AsignacionService.entregar";

      const peregrina = await AsignacionService.exigirPeregrina(actor, input.peregrinaId, operacion);
      exigirModalidad(actor, peregrina.peregrina.modalidad, operacion);

      const tenedor = await AsignacionService.exigirTenedor(input.tenedor);
      AsignacionService.exigirTenedorActivo(tenedor);
      await AsignacionService.exigirQueNoEsteCasado(input.tenedor);
      await AsignacionService.exigirMismaDiocesis(peregrina, input.tenedor);

      const actual = await AsignacionRepository.findAbiertaDePeregrina(input.peregrinaId);
      if (!actual) {
        throw new ConflictoError(
          `La Peregrina ${identificacionDe(peregrina.peregrina)} no está a cargo de nadie, ` +
            "así que no hay a quién pasársela. Usá «Asignar» directamente."
        );
      }
      // Los dos campos: un id de Misionero y uno de Matrimonio son espacios distintos.
      if (
        actual.tenedor.tipo === input.tenedor.tipo &&
        actual.tenedor.id === input.tenedor.id
      ) {
        throw new ValidacionError(
          `La Peregrina ${identificacionDe(peregrina.peregrina)} ya está a cargo de ` +
            `${nombreDeTenedor(actual.tenedor)}.`
        );
      }

      const ahora = new Date();
      let ids: { cerrada: string; abierta: string } | undefined;
      try {
        ids = await AsignacionRepository.cerrarYAbrir(
          input.peregrinaId,
          {
            cerradaAt: ahora,
            cerradaPorId: actor.id,
            notaCierre: input.notaCierre ?? null,
          },
          {
            peregrinaId: input.peregrinaId,
            tenedor: input.tenedor,
            abiertaAt: ahora,
            registradaPorId: actor.id,
            notaApertura: input.nota ?? null,
          }
        );
      } catch (error) {
        throw AsignacionService.traducirConflicto(
          error,
          identificacionDe(peregrina.peregrina)
        );
      }

      if (!ids) {
        // Somebody else registered a move between the read above and this write.
        throw new ConflictoError(
          `Otra persona registró un movimiento de la Peregrina ${identificacionDe(peregrina.peregrina)} ` +
            "justo antes. Volvé a mirar quién la tiene y probá de nuevo."
        );
      }

      const [cerrada, abierta] = await Promise.all([
        AsignacionRepository.exigirRecienEscrita(ids.cerrada),
        AsignacionRepository.exigirRecienEscrita(ids.abierta),
      ]);

      return {
        cerrada: AsignacionService.toDTO(cerrada),
        abierta: AsignacionService.toDTO(abierta),
      };
    });
  }

  /** The image came back and is not going straight out again. */
  static async devolver(
    actor: CurrentUser,
    input: DevolverInput
  ): Promise<AsignacionDTO> {
    return enNombreDe(actor, async () => {
      const operacion = "AsignacionService.devolver";

      const peregrina = await AsignacionService.exigirPeregrina(actor, input.peregrinaId, operacion);
      exigirModalidad(actor, peregrina.peregrina.modalidad, operacion);

      const cerrada = await AsignacionRepository.cerrar(input.peregrinaId, {
        cerradaAt: new Date(),
        cerradaPorId: actor.id,
        notaCierre: input.notaCierre ?? null,
      });

      if (!cerrada) {
        throw new ConflictoError(
          `La Peregrina ${identificacionDe(peregrina.peregrina)} no está a cargo de nadie, ` +
            "así que no hay nada que devolver."
        );
      }

      return AsignacionService.toDTO(cerrada);
    });
  }

  /** Corrects a mistaken record: an edit, never a deletion, and always stamped `corregidaAt`. */
  static async corregir(
    actor: CurrentUser,
    input: CorregirInput
  ): Promise<AsignacionDTO> {
    return enNombreDe(actor, async () => {
      const operacion = "AsignacionService.corregir";

      const actual = await AsignacionService.exigirAsignacion(input.asignacionId);
      const peregrina = await AsignacionService.exigirPeregrina(actor, actual.asignacion.peregrinaId, operacion);
      exigirModalidad(actor, peregrina.peregrina.modalidad, operacion);

      const seguiraAbierta =
        input.cerradaAt !== undefined
          ? false
          : actual.asignacion.cerradaAt === null;

      if (input.tenedor !== undefined) {
        const tenedor = await AsignacionService.exigirTenedor(input.tenedor);
        await AsignacionService.exigirMismaDiocesis(peregrina, input.tenedor);
        // A closed period may name somebody given de baja; an open one may not.
        if (seguiraAbierta) {
          AsignacionService.exigirTenedorActivo(tenedor);
          await AsignacionService.exigirQueNoEsteCasado(input.tenedor);
        }
      }

      const abiertaAt = input.abiertaAt ?? actual.asignacion.abiertaAt;
      const cerradaAt = input.cerradaAt ?? actual.asignacion.cerradaAt;

      if (abiertaAt.getTime() > Date.now()) {
        throw new ValidacionError(
          "La fecha de inicio no puede estar en el futuro: una Asignación registra " +
            "lo que ya pasó."
        );
      }
      if (cerradaAt && cerradaAt.getTime() < abiertaAt.getTime()) {
        throw new ValidacionError(
          "La fecha de devolución no puede ser anterior a la de entrega."
        );
      }

      try {
        const row = await AsignacionRepository.corregir(
          input.asignacionId,
          {
            ...(input.tenedor !== undefined && { tenedor: input.tenedor }),
            ...(input.abiertaAt !== undefined && { abiertaAt: input.abiertaAt }),
            ...(input.cerradaAt !== undefined && { cerradaAt: input.cerradaAt }),
            ...(input.notaApertura !== undefined && {
              notaApertura: input.notaApertura ?? null,
            }),
            ...(input.notaCierre !== undefined && {
              notaCierre: input.notaCierre ?? null,
            }),
          },
          { corregidaAt: new Date(), corregidaPorId: actor.id }
        );
        return AsignacionService.toDTO(row);
      } catch (error) {
        throw AsignacionService.traducirConflicto(error, actual.peregrinaIdentificacion);
      }
    });
  }

  // ── Helpers privados ───────────────────────────────────────────────────────

  private static async exigirAsignacion(
    id: string
  ): Promise<AsignacionCompleta> {
    const row = await AsignacionRepository.findById(id);
    if (!row) throw new NoEncontradoError("No existe esa Asignación.");
    return row;
  }

  private static async abrirTraduciendoElConflicto(
    data: Parameters<typeof AsignacionRepository.abrir>[0],
    identificacion: string
  ): Promise<AsignacionDTO> {
    try {
      return AsignacionService.toDTO(await AsignacionRepository.abrir(data));
    } catch (error) {
      throw AsignacionService.traducirConflicto(error, identificacion);
    }
  }

  /** Two people assigned the same image at once and the partial unique index settled it: say so. */
  private static traducirConflicto(error: unknown, identificacion: string): unknown {
    if (esSegundaAsignacionAbierta(error)) {
      return new ConflictoError(
        `Otra persona acaba de registrar quién tiene la Peregrina ${identificacion}. ` +
          "Mirá el historial y volvé a intentarlo si hace falta."
      );
    }
    return error;
  }
}
