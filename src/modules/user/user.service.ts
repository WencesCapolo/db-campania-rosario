import { exigirDiocesisVigente } from "@/modules/territorio/territorio.guardas";
import { llevaDiocesis } from "@/lib/permissions";
import { enNombreDe } from "@/db/unidad-de-trabajo";
import { UserRepository, type UsuarioConIdentidad } from "./user.repository";
import type { Role } from "./user.schema";
import type {
  ActualizarUsuarioInput,
  CurrentUser,
  IdentidadHuerfanaDTO,
  UserDTO,
} from "./user.types";
import {
  administraRol,
  exigirRolQueSeDa,
  configura,
  rolesAsignables,
} from "@/lib/authorization/capacidades";
import { registrarDenegacion } from "@/lib/authorization/registro";
import {
  ConflictoError,
  NoAutorizadoError,
  NoEncontradoError,
  ValidacionError,
} from "@/lib/errors";

/** Why an authenticated identity has no Actor. Rendered by /sin-autorizacion. */
export type MotivoDeRefusa = "sin-usuario" | "dado-de-baja";

/**
 * Who exists, and what rol they hold. This service never creates a Usuario:
 * that only happens through an invitación (ADR 0003).
 */
export class UserService {
  // ── Helpers ─────────────────────────────────────────────────────────────────

  private static exigirPuedeAdministrar(
    actor: CurrentUser,
    rol: Role,
    operacion: string
  ): void {
    if (administraRol(actor.role, rol)) return;

    registrarDenegacion({
      actor,
      operacion,
      motivo: `intento de administrar el rol ${rol}`,
    });
    throw new NoAutorizadoError(
      "Sólo podés administrar usuarios de un rango menor al tuyo."
    );
  }

  /** Listing and managing Usuarios is for anyone who outranks somebody. */
  private static exigirPuedeAdministrarAlguien(
    actor: CurrentUser,
    operacion: string
  ): void {
    if (rolesAsignables(actor.role).length > 0) return;

    registrarDenegacion({
      actor,
      operacion,
      motivo: "el rol no administra usuarios",
    });
    throw new NoAutorizadoError("Tu rol no administra usuarios.");
  }

  private static toDTO(row: UsuarioConIdentidad): UserDTO {
    return {
      id: row.usuario.id,
      role: row.usuario.role,
      email: row.identidad?.email ?? "",
      displayName: row.identidad?.name ?? null,
      diocesisLocalidad: row.diocesis,
      deBaja: row.usuario.bajaAt !== null,
      sinIdentidad: row.identidad === null,
      createdById: row.usuario.createdById ?? null,
      createdAt: row.usuario.createdAt,
    };
  }

  // ── Resolución del Actor ────────────────────────────────────────────────────

  /**
   * The Actor of an authenticated identity, or null when it has no row or a row
   * given de baja. Null never means "create one" (ADR 0003).
   */
  static async resolverActorSiExiste(identidad: {
    id: string;
    email: string;
    displayName?: string | null;
  }): Promise<CurrentUser | null> {
    const row = await UserRepository.findById(identidad.id);
    if (!row) return null;
    if (row.bajaAt !== null) return null;

    return {
      id: row.id,
      role: row.role,
      diocesisLocalidadId: row.diocesisLocalidadId,
      email: identidad.email,
      displayName: identidad.displayName ?? null,
    };
  }

  /**
   * Why this identity has no Actor, or null because it does.
   *
   * Two refusals, kept apart because they send somebody to two different
   * people: a stranger needs an invitation, and a Usuario given de baja needs an
   * Asesor Nacional. "No anduvo" would send both to the wrong place.
   *
   * A code rather than a message, because the sign-in screen renders it and UI
   * copy gets reworded while a contract should not.
   */
  static async motivoDeRefusa(
    identidadId: string
  ): Promise<MotivoDeRefusa | null> {
    const row = await UserRepository.findById(identidadId);

    if (!row) return "sin-usuario";
    if (row.bajaAt !== null) return "dado-de-baja";
    return null;
  }

  // ── Reads ───────────────────────────────────────────────────────────────────

  /** The Usuarios of the country, for an Actor who administers somebody. */
  static async listarUsuarios(
    actor: CurrentUser,
    opts: { incluirBajas?: boolean } = {}
  ): Promise<UserDTO[]> {
    const operacion = "UserService.listarUsuarios";
    UserService.exigirPuedeAdministrarAlguien(actor, operacion);

    const rows = await UserRepository.findAllConIdentidad(opts);
    return rows.map(UserService.toDTO);
  }

  /**
   * Identities with no Usuario: a half-finished provisioning, or somebody who
   * signed in and was refused. Only for a rol that configura.
   */
  static async listarIdentidadesSinUsuario(
    actor: CurrentUser
  ): Promise<IdentidadHuerfanaDTO[]> {
    const operacion = "UserService.listarIdentidadesSinUsuario";

    if (!configura(actor.role)) {
      registrarDenegacion({
        actor,
        operacion,
        motivo: "sólo un rol que configura puede ver identidades sin usuario",
      });
      throw new NoAutorizadoError(
        "Sólo un Asesor Nacional puede ver las identidades sin usuario."
      );
    }

    const rows = await UserRepository.findIdentidadesSinUsuario();
    return rows.map((r) => ({
      id: r.id,
      email: r.email,
      displayName: r.name,
      createdAt: r.createdAt,
    }));
  }

  // ── Writes ──────────────────────────────────────────────────────────────────

  /**
   * Changes a Usuario's rol. The Actor must outrank the Usuario both as they are
   * and as they are about to become, or they could promote somebody past themselves.
   */
  static async actualizar(
    actor: CurrentUser,
    targetId: string,
    input: ActualizarUsuarioInput
  ): Promise<UserDTO> {
    return enNombreDe(actor, async () => {
      const operacion = "UserService.actualizar";
      UserService.exigirPuedeAdministrarAlguien(actor, operacion);

      // The last admin demoting themselves would leave nobody who can undo it.
      if (targetId === actor.id) {
        throw new ValidacionError("No podés cambiar tu propio rol.");
      }

      const actual = await UserService.exigirExistente(actor, targetId, operacion);

      UserService.exigirPuedeAdministrar(actor, actual.role, operacion);
      UserService.exigirPuedeAdministrar(actor, input.rol, operacion);
      // Keeping a rol no longer in use is allowed (a new Diócesis/Localidad for
      // an existing Dirigente Joven); moving somebody into it is not (ADR 0022).
      if (input.rol !== actual.role) exigirRolQueSeDa(actor, input.rol, operacion);

      const diocesisLocalidadId = input.diocesisLocalidadId ?? null;
      if (diocesisLocalidadId) await exigirDiocesisVigente(diocesisLocalidadId);

      const row = await UserRepository.update(targetId, {
        role: input.rol,
        diocesisLocalidadId,
      });
      if (!row) throw new NoEncontradoError("No existe ese usuario.");

      return UserService.leerUno(targetId);
    });
  }

  /**
   * Access stops at the next request; the row is never destroyed, so
   * `createdById` keeps resolving.
   */
  static async darDeBaja(
    actor: CurrentUser,
    targetId: string
  ): Promise<UserDTO> {
    return enNombreDe(actor, async () => {
      const operacion = "UserService.darDeBaja";
      UserService.exigirPuedeAdministrarAlguien(actor, operacion);

      if (targetId === actor.id) {
        throw new ValidacionError("No podés darte de baja a vos mismo.");
      }

      // Includes bajas, so somebody already dado de baja is reported as such
      // rather than as missing.
      const actual = await UserService.exigirExistente(
        actor,
        targetId,
        operacion,
        { incluirBajas: true }
      );
      UserService.exigirPuedeAdministrar(actor, actual.role, operacion);

      const row = await UserRepository.darDeBaja(targetId);
      if (!row) throw new ConflictoError("Ese usuario ya estaba dado de baja.");

      return UserService.leerUno(targetId, { incluirBajas: true });
    });
  }

  static async reactivar(
    actor: CurrentUser,
    targetId: string
  ): Promise<UserDTO> {
    return enNombreDe(actor, async () => {
      const operacion = "UserService.reactivar";
      UserService.exigirPuedeAdministrarAlguien(actor, operacion);

      const actual = await UserService.exigirExistente(actor, targetId, operacion, {
        incluirBajas: true,
      });
      UserService.exigirPuedeAdministrar(actor, actual.role, operacion);
      // A loading rol's account comes back only with a Diócesis/Localidad.
      if (llevaDiocesis(actual.role) && actual.diocesisLocalidadId === null) {
        throw new ValidacionError(
          "Antes de reactivarlo, asignale una Diócesis/Localidad cambiándole el rol."
        );
      }

      const row = await UserRepository.reactivar(targetId);
      if (!row) throw new ConflictoError("Ese usuario no estaba dado de baja.");

      return UserService.leerUno(targetId);
    });
  }

  // ── Helpers privados ─────────────────────────────────────────────

  /** The target row, or a logged refusal that says it does not exist. */
  private static async exigirExistente(
    actor: CurrentUser,
    targetId: string,
    operacion: string,
    opts: { incluirBajas?: boolean } = {}
  ) {
    const encontrado = await UserRepository.findConIdentidadById(
      targetId,
      opts
    );

    if (!encontrado) {
      registrarDenegacion({
        actor,
        operacion,
        motivo: "usuario inexistente",
      });
      throw new NoEncontradoError("No existe ese usuario.");
    }

    return encontrado.usuario;
  }

  private static async leerUno(
    id: string,
    opts: { incluirBajas?: boolean } = {}
  ): Promise<UserDTO> {
    const row = await UserRepository.findConIdentidadById(id, opts);
    if (!row) throw new NoEncontradoError("No existe ese usuario.");
    return UserService.toDTO(row);
  }
}
