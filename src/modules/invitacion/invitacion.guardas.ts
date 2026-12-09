import { UserRepository } from "@/modules/user/user.repository";
import { InvitacionRepository } from "./invitacion.repository";

/**
 * Why each of these normalised emails cannot be invited, by email: it already
 * has a Usuario, or an invitation still pending. An email that is free is not
 * in the map.
 *
 * One rule for the invitation by hand and the one from a planilla (ADR 0018),
 * and one read per table however many emails a planilla brings.
 */
export async function motivosParaNoInvitar(
  emails: string[]
): Promise<Map<string, string>> {
  const motivos = new Map<string, string>();
  for (const email of await InvitacionRepository.findEmailsPendientes(emails)) {
    motivos.set(email, `Ya hay una invitación pendiente para ${email}.`);
  }
  for (const email of await UserRepository.findEmailsConUsuario(emails)) {
    motivos.set(email, `${email} ya tiene un usuario en el sistema.`);
  }
  return motivos;
}
