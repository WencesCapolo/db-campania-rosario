import { NoAutorizadoError } from "@/lib/errors";
import { registrarDenegacion } from "./registro";
import { ROLE_HIERARCHY, superaEnRango, type Role } from "@/db/schema/users";
import { llevaDiocesis } from "@/lib/permissions";
import type { CurrentUser } from "@/modules/user/user.types";
import type { Modalidad } from "@/modules/peregrina/peregrina.schema";

/**
 * What a rol may do, and where — ADR 0016 and 0018.
 *
 *   admin, asesor_nacional  → configure: Usuarios, Invitaciones, Territorio;
 *                             read and write the whole country
 *   responsable_diocesano   → load records of every Modalidad, of its Diócesis/Localidad
 *   dirigente_joven         → load records of the JOV Modalidad, of its Diócesis/Localidad
 *                             — no longer handed out (ADR 0022)
 *
 * The Diócesis/Localidad bounds reads and writes. The Modalidad bounds only
 * writes: a Dirigente Joven reads every image of its Diócesis.
 */

const ROLES_QUE_CONFIGURAN: readonly Role[] = ["admin", "asesor_nacional"];

/** Usuarios, Invitaciones and the territory list. Loading records is not this. */
export function configura(rol: Role): boolean {
  return ROLES_QUE_CONFIGURAN.includes(rol);
}

/**
 * Whether a Usuario of rol `actor` may manage one of rol `rol` — invite them,
 * change their rol, give them de baja. The one copy of the rule: the services
 * refuse with it and the Usuarios screen offers controls with it.
 *
 * Strictly lower rank (`superaEnRango`), with one exception settled on
 * 2026-07-25: an admin is a real person and may manage another admin. The two
 * rols that load records share the bottom rank, so they manage nobody.
 */
export function administraRol(actor: Role, rol: Role): boolean {
  return actor === "admin" || superaEnRango(actor, rol);
}

/**
 * Rols that still exist and still work, but are handed out to nobody new.
 *
 * The Campaña decided on 2026-12-12 that the jóvenes of a Diócesis/Localidad
 * share its Responsable's account (ADR 0022), so nobody is invited as a
 * Dirigente Joven. An account that already has the rol keeps it and keeps its
 * JOV-only writes; it can still be given de baja or moved to another rol.
 * Kept in the enum rather than dropped, so the decision can be reopened.
 */
const ROLES_SIN_USO: readonly Role[] = ["dirigente_joven"];

/** Whether a rol may be given to somebody — by invitation or by a change of rol. */
export function seDaElRol(rol: Role): boolean {
  return !ROLES_SIN_USO.includes(rol);
}

/** Refuses to hand out a rol that is no longer in use (ADR 0022). */
export function exigirRolQueSeDa(actor: CurrentUser, rol: Role, operacion: string): void {
  if (seDaElRol(rol)) return;

  registrarDenegacion({ actor, operacion, motivo: `intento de dar el rol sin uso ${rol}` });
  throw new NoAutorizadoError(
    "Ese rol ya no se da: los jóvenes usan la cuenta del Responsable Diocesano de su diócesis."
  );
}

/**
 * The rols this rol may hand out, highest first — empty when it manages nobody.
 * Drops the rols no longer in use, so no form offers what the service refuses.
 */
export function rolesAsignables(actor: Role): Role[] {
  return ROLE_HIERARCHY.filter((rol) => administraRol(actor, rol) && seDaElRol(rol));
}

/** Refuses a rol that does not configure. `mensaje` names what was refused. */
export function exigirConfigura(actor: CurrentUser, operacion: string, mensaje: string): void {
  if (configura(actor.role)) return;

  registrarDenegacion({ actor, operacion, motivo: "el rol no configura" });
  throw new NoAutorizadoError(mensaje);
}

/** Refuses managing a Usuario, or an invitation, of a rol this Actor does not outrank. */
export function exigirAdministraRol(
  actor: CurrentUser,
  rol: Role,
  operacion: string,
  mensaje = "Sólo podés administrar usuarios de un rango menor al tuyo."
): void {
  if (administraRol(actor.role, rol)) return;

  registrarDenegacion({ actor, operacion, motivo: `intento de administrar el rol ${rol}` });
  throw new NoAutorizadoError(mensaje);
}

/** Refuses a rol that manages nobody: it lists no Usuarios and invites nobody. */
export function exigirAdministraAlguien(
  actor: CurrentUser,
  operacion: string,
  mensaje = "Tu rol no administra usuarios."
): void {
  if (rolesAsignables(actor.role).length > 0) return;

  registrarDenegacion({ actor, operacion, motivo: "el rol no administra a nadie" });
  throw new NoAutorizadoError(mensaje);
}

export function exigirPuedeInvitar(actor: CurrentUser, operacion: string): void {
  exigirAdministraAlguien(
    actor,
    operacion,
    "Tu rol no puede invitar usuarios. Pedíselo a un Asesor Nacional."
  );
}

/** Refuses an invitation to a rol this Actor may not hand out. */
export function exigirPuedeInvitarAlRol(actor: CurrentUser, rol: Role, operacion: string): void {
  exigirAdministraRol(
    actor,
    rol,
    operacion,
    "No podés invitar a alguien con ese rol: sólo podés invitar por debajo del tuyo."
  );
  exigirRolQueSeDa(actor, rol, operacion);
}

/** The one Modalidad a rol is bound to, or null when it loads all of them. */
export function modalidadPropia(rol: Role): Modalidad | null {
  return rol === "dirigente_joven" ? "JOV" : null;
}

/**
 * The query string an Actor's lists open with: their own Modalidad, or nothing.
 * A starting point and not a bound — clearing it shows everything, because
 * reads are not restricted.
 */
export function filtroPropio(rol: Role): string {
  const propia = modalidadPropia(rol);
  return propia ? `?modalidad=${propia}` : "";
}

export function cargaLaModalidad(rol: Role, modalidad: Modalidad): boolean {
  const propia = modalidadPropia(rol);
  return propia === null || propia === modalidad;
}

/**
 * Refuses a write on a Peregrina outside the Actor's Modalidad.
 *
 * Called with every Modalidad the write touches — on an edit, the one the image
 * has *and* the one it is being given, or a Dirigente Joven could move a JOV
 * image to FAM and lose it, or pull a FAM image into JOV.
 */
export function exigirModalidad(
  actor: CurrentUser,
  modalidad: Modalidad,
  operacion: string
): void {
  if (cargaLaModalidad(actor.role, modalidad)) return;

  registrarDenegacion({
    actor,
    operacion,
    motivo: `Peregrina de la Modalidad ${modalidad}, fuera de la del rol`,
  });
  throw new NoAutorizadoError(
    "Tu usuario carga sólo Peregrinas de la Modalidad Jóvenes."
  );
}

/**
 * The Diócesis/Localidad an Actor reads and writes, or null for the country —
 * ADR 0018. Fails closed: a rol that carries one and has none is refused, though
 * the `users_diocesis_segun_rol` check makes that unreachable.
 */
export function diocesisPropia(actor: CurrentUser): string | null {
  if (!llevaDiocesis(actor.role)) return null;
  if (actor.diocesisLocalidadId) return actor.diocesisLocalidadId;

  registrarDenegacion({ actor, operacion: "diocesisPropia", motivo: "rol de carga sin Diócesis/Localidad" });
  throw new NoAutorizadoError("Tu usuario no tiene una Diócesis/Localidad asignada.");
}

export function enSuDiocesis(actor: CurrentUser, diocesisLocalidadId: string): boolean {
  const propia = diocesisPropia(actor);
  return propia === null || propia === diocesisLocalidadId;
}

/**
 * Refuses a read or a write of a record in another Diócesis/Localidad. Called
 * with every one a write touches — on a move, where the record is and where it
 * is going — as `exigirModalidad` is.
 */
export function exigirDiocesis(
  actor: CurrentUser,
  diocesisLocalidadId: string,
  operacion: string
): void {
  if (enSuDiocesis(actor, diocesisLocalidadId)) return;

  registrarDenegacion({ actor, operacion, motivo: "registro de otra Diócesis/Localidad" });
  throw new NoAutorizadoError(
    "Eso es de otra Diócesis/Localidad. Tu usuario lee y carga sólo la suya."
  );
}

/**
 * A list's filters bounded to the Actor's Diócesis/Localidad. Filters come from
 * an address anybody can edit, so asking for another one is refused rather than
 * quietly replaced: a figure labelled with somebody else's Diócesis would be a
 * wrong answer where a refusal is a right one.
 */
export function acotarALaDiocesis<F extends { diocesisLocalidadId?: string }>(
  actor: CurrentUser,
  filtros: F,
  operacion: string
): F {
  const propia = diocesisPropia(actor);
  if (propia === null) return filtros;
  if (filtros.diocesisLocalidadId) exigirDiocesis(actor, filtros.diocesisLocalidadId, operacion);
  return { ...filtros, diocesisLocalidadId: propia };
}
