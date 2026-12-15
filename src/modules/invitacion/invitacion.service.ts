import { exigirDiocesisVigente } from "@/modules/territorio/territorio.guardas";
import { enNombreDe } from "@/db/unidad-de-trabajo";
import { InvitacionRepository } from "./invitacion.repository";
import { motivosParaNoInvitar } from "./invitacion.guardas";
import type { InvitacionRow } from "./invitacion.schema";
import type {
  Identidad,
  InvitacionDTO,
  InvitarInput,
} from "./invitacion.types";
import { UserRepository } from "@/modules/user/user.repository";
import type { CurrentUser } from "@/modules/user/user.types";
import {
  administraRol,
  exigirPuedeInvitar,
  exigirPuedeInvitarAlRol,
} from "@/lib/authorization/capacidades";
import { registrarDenegacion } from "@/lib/authorization/registro";
import {
  ConflictoError,
  NoAutorizadoError,
  NoEncontradoError,
  ValidacionError,
} from "@/lib/errors";

/**
 * Provisioning: a Usuario exists because somebody of higher rank invited them.
 * `aceptarSiHayPendiente` alone takes an identity rather than an Actor — the
 * privilege to create a Usuario lives in the invitation, issued by an Actor.
 */
export class InvitacionService {
  // ── Helpers ─────────────────────────────────────────────────────────────────

  private static toDTO(row: InvitacionRow): InvitacionDTO {
    return {
      id: row.id,
      email: row.email,
      rol: row.rol,
      diocesisLocalidadId: row.diocesisLocalidadId,
      estado: row.estado,
      invitadaPorId: row.invitadaPorId,
      usuarioId: row.usuarioId,
      createdAt: row.createdAt,
      aceptadaAt: row.aceptadaAt,
      revocadaAt: row.revocadaAt,
    };
  }

  // ── Reads ───────────────────────────────────────────────────────────────────

  /** Who has been invited and has not signed in yet. */
  static async listarPendientes(actor: CurrentUser): Promise<InvitacionDTO[]> {
    exigirPuedeInvitar(actor, "InvitacionService.listarPendientes");

    const rows = await InvitacionRepository.findPendientes();
    return rows.map(InvitacionService.toDTO);
  }

  // ── Writes ──────────────────────────────────────────────────────────────────

  /**
   * Invites somebody by email, to a rol this Actor may hand out and, for a
   * loading rol, a Diócesis/Localidad (ADR 0018).
   */
  static async invitar(
    actor: CurrentUser,
    input: InvitarInput
  ): Promise<InvitacionDTO> {
    return enNombreDe(actor, async () => {
      const operacion = "InvitacionService.invitar";
      exigirPuedeInvitar(actor, operacion);

      // Normalised here, not only in the Zod schema: the layer that matches an
      // invitation to an identity by email owns the spelling.
      const email = normalizarEmail(input.email);
      if (!email) throw new ValidacionError("El email es obligatorio.");

      exigirPuedeInvitarAlRol(actor, input.rol, operacion);

      const motivo = (await motivosParaNoInvitar([email])).get(email);
      if (motivo) throw new ConflictoError(motivo);

      const diocesisLocalidadId = input.diocesisLocalidadId ?? null;
      if (diocesisLocalidadId) await exigirDiocesisVigente(diocesisLocalidadId);

      const row = await InvitacionRepository.create({
        email,
        rol: input.rol,
        diocesisLocalidadId,
        invitadaPorId: actor.id,
      });

      return InvitacionService.toDTO(row);
    });
  }

  static async revocar(actor: CurrentUser, id: string): Promise<InvitacionDTO> {
    return enNombreDe(actor, async () => {
      const operacion = "InvitacionService.revocar";
      exigirPuedeInvitar(actor, operacion);

      const actual = await InvitacionRepository.findById(id);
      if (!actual) {
        registrarDenegacion({
          actor,
          operacion,
          motivo: "invitación inexistente",
        });
        throw new NoEncontradoError("No existe esa invitación.");
      }

      if (!administraRol(actor.role, actual.rol)) {
        registrarDenegacion({
          actor,
          operacion,
          motivo: `intento de revocar una invitación al rol ${actual.rol}`,
        });
        throw new NoAutorizadoError(
          "No podés revocar una invitación a un rol que no podés administrar."
        );
      }

      const row = await InvitacionRepository.marcarRevocada(id);
      if (!row) {
        throw new ConflictoError(
          "Esa invitación ya fue aceptada o revocada."
        );
      }

      return InvitacionService.toDTO(row);
    });
  }

  /**
   * Turns a pending invitation into a Usuario at first sign-in; false when
   * nothing is pending for that email. Idempotent: the upsert is keyed on the
   * identity's id and `marcarAceptada` only claims a `pendiente` row. The
   * Usuario is written first because `invitacion.usuario_id` references it.
   */
  static async aceptarSiHayPendiente(
    identidad: Identidad
  ): Promise<boolean> {
    return enNombreDe({ id: identidad.id }, async () => {
      const email = normalizarEmail(identidad.email);
      if (!email) return false;

      const pendiente = await InvitacionRepository.findPendientePorEmail(email);
      if (!pendiente) return false;

      await UserRepository.upsert({
        id: identidad.id,
        role: pendiente.rol,
        diocesisLocalidadId: pendiente.diocesisLocalidadId,
        createdById: pendiente.invitadaPorId,
      });

      await InvitacionRepository.marcarAceptada(pendiente.id, identidad.id);

      return true;
    });
  }
}

/**
 * One spelling of an email: the identity and the invitation are joined on it
 * alone, since the identity does not exist when the invitation is written.
 */
function normalizarEmail(valor: string): string {
  return valor.trim().toLowerCase();
}
