import { enNombreDe } from "@/db/unidad-de-trabajo";
import {
  MisioneroRepository,
  type FilaDeRoster,
  type MisioneroConTerritorio,
} from "./misionero.repository";
import { mapearMatrimonio, mapearMisionero } from "./misionero.mapper";
import type { TenedorDTO } from "./matrimonio.types";
import type {
  MisioneroDTO,
  CreateMisioneroInput,
  UpdateMisioneroInput,
  AddResumenAnualInput,
} from "./misionero.types";
import type { CurrentUser } from "@/modules/user/user.types";
import { exigirDiocesisVigente } from "@/modules/territorio/territorio.guardas";
import type { FiltrosTerritoriales } from "@/modules/territorio/territorio.types";
import {
  armarPagina,
  cantidadDePaginas,
  paginaExistente,
  rango,
  type Pagina,
} from "@/lib/paginacion";
import {
  ConflictoError,
  NoEncontradoError,
  ValidacionError,
} from "@/lib/errors";
import { acotarALaDiocesis, exigirDiocesis } from "@/lib/authorization/capacidades";
import { AsignacionRepository } from "@/modules/asignacion/asignacion.repository";
import { MatrimonioRepository } from "./matrimonio.repository";
// ↑ The guard reads the Asignación table itself, the source of truth, rather
//   than the denormalised pointer.

/**
 * A rol that loads records reads and writes the Misioneros of its
 * Diócesis/Localidad (ADR 0018); a Misionero has no Modalidad to bound.
 */
export class MisioneroService {
  // ── Helpers ───────────────────────────────────────────────────────────────

  private static toDTO(row: MisioneroConTerritorio): MisioneroDTO {
    return mapearMisionero(row);
  }

  /** One roster row — a person, or the household that replaces two of them. */
  private static toTenedorDTO(fila: FilaDeRoster): TenedorDTO {
    return fila.tipo === "persona"
      ? { tipo: "persona", persona: mapearMisionero(fila.persona) }
      : { tipo: "matrimonio", matrimonio: mapearMatrimonio(fila.matrimonio) };
  }

  /** The row, given de baja or not, if it is in the Actor's Diócesis/Localidad. */
  private static async exigirExistente(
    actor: CurrentUser,
    id: string,
    operacion: string
  ): Promise<MisioneroConTerritorio> {
    const row = await MisioneroRepository.findById(id, { incluirBajas: true });
    if (!row) throw new NoEncontradoError("No existe ese Misionero.");
    exigirDiocesis(actor, row.misionero.diocesisLocalidadId, operacion);
    return row;
  }

  // ── Reads ──────────────────────────────────────────────────────────────────

  static async getById(actor: CurrentUser, id: string): Promise<MisioneroDTO> {
    const row = await MisioneroService.exigirExistente(actor, id, "MisioneroService.getById");
    return MisioneroService.toDTO(row);
  }

  /**
   * The id of the active Matrimonio this Misionero belongs to, or null: a
   * spouse's territory and Centro are changed on the couple's page.
   */
  static async matrimonioActivo(
    actor: CurrentUser,
    id: string
  ): Promise<string | null> {
    await MisioneroService.exigirExistente(actor, id, "MisioneroService.matrimonioActivo");
    const fila = await MatrimonioRepository.deMisionero(id);
    return fila?.id ?? null;
  }

  /**
   * The collapsed roster: individuals who are nobody's spouse, plus households,
   * as `TenedorDTO` (ADR 0010). A search hits either spouse.
   */
  static async listFiltrados(
    actor: CurrentUser,
    filtros: FiltrosTerritoriales & { q?: string }
  ): Promise<TenedorDTO[]> {
    const rows = await MisioneroRepository.findFiltrados(
      acotarALaDiocesis(actor, filtros, "MisioneroService.listFiltrados")
    );
    return rows.map(MisioneroService.toTenedorDTO);
  }

  /**
   * The same roster in pages, counted over the union so a couple counts once;
   * a page past the end is clamped (ADR 0008).
   */
  static async listPagina(
    actor: CurrentUser,
    filtros: FiltrosTerritoriales & { q?: string },
    pagina = 1
  ): Promise<Pagina<TenedorDTO>> {
    filtros = acotarALaDiocesis(actor, filtros, "MisioneroService.listPagina");
    const total = await MisioneroRepository.contarFiltrados(filtros);
    const actual = paginaExistente(pagina, cantidadDePaginas(total));

    const rows = await MisioneroRepository.findFiltrados(
      filtros,
      {},
      rango(actual)
    );

    return armarPagina(rows.map(MisioneroService.toTenedorDTO), total, actual);
  }

  // ── Writes ─────────────────────────────────────────────────────────────────

  static async create(
    actor: CurrentUser,
    input: CreateMisioneroInput
  ): Promise<MisioneroDTO> {
    return enNombreDe(actor, async () => {
      const territorio = await exigirDiocesisVigente(input.diocesisLocalidadId);
      exigirDiocesis(actor, input.diocesisLocalidadId, "MisioneroService.create");

      const row = await MisioneroRepository.create({
        nombre: input.nombre,
        apellido: input.apellido,
        telefono: input.telefono ?? null,
        whatsapp: input.whatsapp ?? null,
        email: input.email ?? null,
        estado: "activo",
        diocesisLocalidadId: territorio.diocesis.id,
        centroTipo: input.centroTipo ?? null,
        centroNombre: input.centroNombre ?? null,
        fechaConsagracion: input.fechaConsagracion ?? null,
        resumenesAnuales: "{}",
        createdById: actor.id,
      });

      return MisioneroService.toDTO(row);
    });
  }

  static async update(
    actor: CurrentUser,
    id: string,
    input: UpdateMisioneroInput
  ): Promise<MisioneroDTO> {
    return enNombreDe(actor, async () => {
      const operacion = "MisioneroService.update";
      const actual = await MisioneroService.exigirExistente(actor, id, operacion);

      // A spouse's territory and Centro belong to the household (ADR 0010).
      const tocaLaCasa =
        input.diocesisLocalidadId !== undefined ||
        input.centroTipo !== undefined ||
        input.centroNombre !== undefined;
      if (tocaLaCasa && (await MatrimonioRepository.deMisionero(id))) {
        throw new ValidacionError(
          "Es parte de un matrimonio: el territorio y el Centro se cambian " +
            "desde la ficha del matrimonio, para los dos a la vez."
        );
      }

      if (
        input.diocesisLocalidadId !== undefined &&
        input.diocesisLocalidadId !== actual.misionero.diocesisLocalidadId
      ) {
        exigirDiocesis(actor, input.diocesisLocalidadId, operacion);
        const pendientes = await AsignacionRepository.findAbiertasDeMisionero(id);
        if (pendientes.length > 0) {
          throw new ConflictoError(
            `Tiene a cargo ${pendientes.map((p) => p.peregrinaIdentificacion).join(", ")}. ` +
              "Registrá la devolución antes de pasarlo a otra Diócesis/Localidad."
          );
        }
        await exigirDiocesisVigente(input.diocesisLocalidadId);
      }

      const row = await MisioneroRepository.update(id, {
        ...(input.nombre !== undefined && { nombre: input.nombre }),
        ...(input.apellido !== undefined && { apellido: input.apellido }),
        ...(input.telefono !== undefined && { telefono: input.telefono ?? null }),
        ...(input.whatsapp !== undefined && { whatsapp: input.whatsapp ?? null }),
        ...(input.email !== undefined && { email: input.email ?? null }),
        ...(input.estado !== undefined && { estado: input.estado }),
        ...(input.diocesisLocalidadId !== undefined && {
          diocesisLocalidadId: input.diocesisLocalidadId,
        }),
        ...(input.centroTipo !== undefined && { centroTipo: input.centroTipo ?? null }),
        ...(input.centroNombre !== undefined && {
          centroNombre: input.centroNombre ?? null,
        }),
        ...(input.fechaConsagracion !== undefined && {
          fechaConsagracion: input.fechaConsagracion ?? null,
        }),
      });

      return MisioneroService.toDTO(row);
    });
  }

  static async addResumenAnual(
    actor: CurrentUser,
    input: AddResumenAnualInput
  ): Promise<MisioneroDTO> {
    return enNombreDe(actor, async () => {
      await MisioneroService.exigirExistente(actor, input.misioneroId, "MisioneroService.addResumenAnual");

      if (input.year > new Date().getFullYear()) {
        throw new ValidacionError("Año inválido.");
      }

      const row = await MisioneroRepository.upsertResumenAnual(
        input.misioneroId,
        input.year,
        input.resumen
      );

      return MisioneroService.toDTO(row);
    });
  }

  /**
   * A Misionero has left the Campaña. Never destroyed, so history keeps their
   * name; **refused while they still have a Peregrina**, and the refusal names it.
   */
  static async darDeBaja(
    actor: CurrentUser,
    id: string
  ): Promise<MisioneroDTO> {
    return enNombreDe(actor, async () => {
      const actual = await MisioneroService.exigirExistente(actor, id, "MisioneroService.darDeBaja");

      const pendientes =
        await AsignacionRepository.findAbiertasDeMisionero(id);
      if (pendientes.length > 0) {
        throw new ConflictoError(
          MisioneroService.mensajeDePendientes(actual, pendientes)
        );
      }

      const row = await MisioneroRepository.darDeBaja(id);
      if (!row) throw new ConflictoError("Ese Misionero ya estaba dado de baja.");

      return MisioneroService.leerUno(id);
    });
  }

  static async reactivar(
    actor: CurrentUser,
    id: string
  ): Promise<MisioneroDTO> {
    return enNombreDe(actor, async () => {
      await MisioneroService.exigirExistente(actor, id, "MisioneroService.reactivar");

      const row = await MisioneroRepository.reactivar(id);
      if (!row) throw new ConflictoError("Ese Misionero no estaba dado de baja.");

      return MisioneroService.leerUno(id);
    });
  }

  // ── Helpers privados ───────────────────────────────────────────────────────

  /** Says which Peregrina is outstanding, so the refusal is a next step. */
  private static mensajeDePendientes(
    actual: MisioneroConTerritorio,
    pendientes: { peregrinaIdentificacion: string }[]
  ): string {
    const nombre = `${actual.misionero.nombre} ${actual.misionero.apellido}`;
    const identificaciones = pendientes
      .map((p) => p.peregrinaIdentificacion)
      .join(", ");
    const cuantas =
      pendientes.length === 1
        ? `la Peregrina ${identificaciones}`
        : `${pendientes.length} Peregrinas a cargo: ${identificaciones}`;
    return (
      `No se puede dar de baja a ${nombre}: todavía tiene ${cuantas}. ` +
      "Registrá primero que fue devuelta o que pasó a otro Misionero."
    );
  }

  /** Reads a row back after a write, by primary key. */
  private static async leerUno(id: string): Promise<MisioneroDTO> {
    const row = await MisioneroRepository.findById(id, { incluirBajas: true });
    if (!row) throw new NoEncontradoError("No existe ese Misionero.");
    return MisioneroService.toDTO(row);
  }
}
