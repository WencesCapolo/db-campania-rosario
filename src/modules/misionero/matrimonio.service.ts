import { enNombreDe } from "@/db/unidad-de-trabajo";
import {
  MatrimonioRepository,
  type MatrimonioConEsposos,
} from "./matrimonio.repository";
import { mapearMatrimonio } from "./misionero.mapper";
import type {
  CreateMatrimonioInput,
  MatrimonioDTO,
  UpdateMatrimonioInput,
} from "./matrimonio.types";
import type { CurrentUser } from "@/modules/user/user.types";
import { exigirDiocesisVigente } from "@/modules/territorio/territorio.guardas";
import { nombreDeTenedor } from "@/lib/formato";
import {
  AsignacionRepository,
  type AsignacionCompleta,
} from "@/modules/asignacion/asignacion.repository";
import { ConflictoError, NoEncontradoError } from "@/lib/errors";
import { exigirDiocesis } from "@/lib/authorization/capacidades";

/**
 * A Matrimonio is **one** Tenedor (ADR 0010). It has no territory column, so its
 * territory is spouse A's; this file keeps both spouses in the same Diócesis.
 */
export class MatrimonioService {
  // ── Reads ──────────────────────────────────────────────────────────────────

  static async get(actor: CurrentUser, id: string): Promise<MatrimonioDTO> {
    const row = await MatrimonioService.exigirExistente(actor, id, "MatrimonioService.get");
    return mapearMatrimonio(row);
  }

  // ── Writes ─────────────────────────────────────────────────────────────────

  /**
   * Two Misioneros and one Matrimonio, all or nothing. **Both spouses get the
   * same `diocesisLocalidadId`**: everything downstream reads it off spouse A.
   */
  static async create(
    actor: CurrentUser,
    input: CreateMatrimonioInput
  ): Promise<MatrimonioDTO> {
    return enNombreDe(actor, async () => {
      const territorio = await exigirDiocesisVigente(input.diocesisLocalidadId);
      exigirDiocesis(actor, input.diocesisLocalidadId, "MatrimonioService.create");

      // What the household shares; each spouse keeps their own teléfono.
      const comunes = {
        estado: "activo" as const,
        diocesisLocalidadId: territorio.diocesis.id,
        centroTipo: input.centroTipo ?? null,
        centroNombre: input.centroNombre ?? null,
        resumenesAnuales: "{}",
        createdById: actor.id,
      };

      const id = await MatrimonioRepository.crear({
        esposoA: {
          ...comunes,
          nombre: input.nombreA,
          apellido: input.apellidoA,
          telefono: input.telefonoA ?? null,
          whatsapp: input.whatsappA ?? null,
          email: input.emailA ?? null,
          fechaConsagracion: input.fechaConsagracionA ?? null,
        },
        esposoB: {
          ...comunes,
          nombre: input.nombreB,
          apellido: input.apellidoB,
          telefono: input.telefonoB ?? null,
          whatsapp: input.whatsappB ?? null,
          email: input.emailB ?? null,
          fechaConsagracion: input.fechaConsagracionB ?? null,
        },
        matrimonio: {
          estado: "activo",
          centroTipo: input.centroTipo ?? null,
          centroNombre: input.centroNombre ?? null,
          createdById: actor.id,
        },
      });

      return MatrimonioService.leerUno(id);
    });
  }

  /** Moving the household moves **both** spouses, in one transaction. */
  static async update(
    actor: CurrentUser,
    id: string,
    input: UpdateMatrimonioInput
  ): Promise<MatrimonioDTO> {
    return enNombreDe(actor, async () => {
      const operacion = "MatrimonioService.update";
      const actual = await MatrimonioService.exigirExistente(actor, id, operacion);

      let destino: string | undefined;
      if (input.diocesisLocalidadId !== undefined) {
        // Re-sending the household's own Diócesis still writes it — that is what
        // mends two spouses who drifted apart — but only a move is checked.
        if (
          input.diocesisLocalidadId !==
          actual.esposoA.misionero.diocesisLocalidadId
        ) {
          exigirDiocesis(actor, input.diocesisLocalidadId, operacion);
          const pendientes = await AsignacionRepository.findAbiertasDeMatrimonio(id);
          if (pendientes.length > 0) {
            throw new ConflictoError(
              `Tienen a cargo ${pendientes.map((p) => p.peregrinaIdentificacion).join(", ")}. ` +
                "Registrá la devolución antes de pasarlos a otra Diócesis/Localidad."
            );
          }
          await exigirDiocesisVigente(input.diocesisLocalidadId);
        }
        destino = input.diocesisLocalidadId;
      }

      const territorial =
        destino !== undefined ? { diocesisLocalidadId: destino } : {};

      await MatrimonioRepository.actualizar(id, {
        matrimonio: {
          ...(input.estado !== undefined && { estado: input.estado }),
          ...(input.centroTipo !== undefined && {
            centroTipo: input.centroTipo ?? null,
          }),
          ...(input.centroNombre !== undefined && {
            centroNombre: input.centroNombre ?? null,
          }),
        },
        esposoA: {
          id: actual.esposoA.misionero.id,
          cambios: {
            ...territorial,
            ...(input.nombreA !== undefined && { nombre: input.nombreA }),
            ...(input.apellidoA !== undefined && { apellido: input.apellidoA }),
            ...(input.telefonoA !== undefined && {
              telefono: input.telefonoA ?? null,
            }),
            ...(input.whatsappA !== undefined && {
              whatsapp: input.whatsappA ?? null,
            }),
            ...(input.emailA !== undefined && {
              email: input.emailA ?? null,
            }),
            ...(input.fechaConsagracionA !== undefined && {
              fechaConsagracion: input.fechaConsagracionA ?? null,
            }),
          },
        },
        esposoB: {
          id: actual.esposoB.misionero.id,
          cambios: {
            ...territorial,
            ...(input.nombreB !== undefined && { nombre: input.nombreB }),
            ...(input.apellidoB !== undefined && { apellido: input.apellidoB }),
            ...(input.telefonoB !== undefined && {
              telefono: input.telefonoB ?? null,
            }),
            ...(input.whatsappB !== undefined && {
              whatsapp: input.whatsappB ?? null,
            }),
            ...(input.emailB !== undefined && {
              email: input.emailB ?? null,
            }),
            ...(input.fechaConsagracionB !== undefined && {
              fechaConsagracion: input.fechaConsagracionB ?? null,
            }),
          },
        },
      });

      return MatrimonioService.leerUno(id);
    });
  }

  /**
   * The Matrimonio ended. Soft, so history keeps resolving to the couple;
   * refused while any Asignación of theirs is open, wherever the image is filed.
   */
  static async baja(actor: CurrentUser, id: string): Promise<MatrimonioDTO> {
    return enNombreDe(actor, async () => {
      const actual = await MatrimonioService.exigirExistente(actor, id, "MatrimonioService.baja");

      const pendientes =
        await AsignacionRepository.findAbiertasDeMatrimonio(id);
      if (pendientes.length > 0) {
        throw new ConflictoError(
          MatrimonioService.mensajeDePendientes(actual, pendientes)
        );
      }

      const row = await MatrimonioRepository.darDeBaja(id);
      if (!row) throw new ConflictoError("Ese Matrimonio ya estaba dado de baja.");

      return MatrimonioService.leerUno(id);
    });
  }

  // ── Helpers privados ───────────────────────────────────────────────────────

  /**
   * The couple, given de baja or not. Logs a couple whose spouses are in two
   * Diócesis, since its territory is read off spouse A.
   */
  private static async exigirExistente(
    actor: CurrentUser,
    id: string,
    operacion: string
  ): Promise<MatrimonioConEsposos> {
    const row = await MatrimonioRepository.findById(id, { incluirBajas: true });
    if (!row) throw new NoEncontradoError("No existe ese Matrimonio.");
    exigirDiocesis(actor, row.esposoA.misionero.diocesisLocalidadId, operacion);

    if (
      row.esposoB.misionero.diocesisLocalidadId !==
      row.esposoA.misionero.diocesisLocalidadId
    ) {
      console.warn(
        "[matrimonio-partido]",
        JSON.stringify({
          matrimonioId: row.matrimonio.id,
          diocesisA: row.esposoA.misionero.diocesisLocalidadId,
          diocesisB: row.esposoB.misionero.diocesisLocalidadId,
        })
      );
    }

    return row;
  }

  /** Every Código still in the house, so the refusal has a way out. */
  private static mensajeDePendientes(
    actual: MatrimonioConEsposos,
    pendientes: AsignacionCompleta[]
  ): string {
    const nombre = nombreDeTenedor({
      tipo: "matrimonio",
      matrimonio: {
        misioneroA: actual.esposoA.misionero,
        misioneroB: actual.esposoB.misionero,
      },
    });

    const identificaciones = pendientes
      .map((p) => p.peregrinaIdentificacion)
      .join(", ");
    const cuantas =
      pendientes.length === 1
        ? `la Peregrina ${identificaciones}`
        : `${pendientes.length} Peregrinas a cargo: ${identificaciones}`;
    return (
      `No se puede dar de baja al matrimonio ${nombre}: todavía tiene ${cuantas}. ` +
      "Registrá primero que fue devuelta o que pasó a otro Misionero."
    );
  }

  /** Reads a couple back after a write, by primary key. */
  private static async leerUno(id: string): Promise<MatrimonioDTO> {
    const row = await MatrimonioRepository.findById(id, { incluirBajas: true });
    if (!row) throw new NoEncontradoError("No existe ese Matrimonio.");
    return mapearMatrimonio(row);
  }
}
