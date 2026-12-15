import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { UserService } from "@/modules/user/user.service";
import { InvitacionService } from "@/modules/invitacion/invitacion.service";
import type { CurrentUser } from "@/modules/user/user.types";

/**
 * Resolves the Actor for the current request, or redirects to where the person
 * is told why there isn't one. `{ optional: true }` returns null instead.
 *
 *  1. Neon Auth session. None → sign-in.
 *  2. The application-level Usuario, where the rol comes from — never from the
 *     auth provider (ADR 0002).
 *  3. No Usuario? Accept a pending invitation for that email: the only way a
 *     Usuario comes into existence.
 *  4. Still nothing → `/sin-autorizacion`. Never a default rol.
 */
export async function getCurrentUser(): Promise<CurrentUser>;
export async function getCurrentUser(opts: {
  optional: true;
}): Promise<CurrentUser | null>;
export async function getCurrentUser(opts?: {
  optional?: boolean;
}): Promise<CurrentUser | null> {
  // ── 1. Neon Auth session ──────────────────────────────────────────────────
  const { data: session } = await auth.getSession();
  const authUser = session?.user;

  if (!authUser) {
    if (opts?.optional) return null;
    redirect("/auth/sign-in");
  }

  const identidad = {
    id: authUser.id,
    email: authUser.email ?? "",
    displayName: authUser.name ?? null,
  };

  // ── 2. The application-level Usuario ──────────────────────────────────────
  const existente = await UserService.resolverActorSiExiste(identidad);
  if (existente) return existente;

  // ── 3. A pending invitation, accepted on first sign-in ────────────────────
  if (await InvitacionService.aceptarSiHayPendiente(identidad)) {
    const invitado = await UserService.resolverActorSiExiste(identidad);
    if (invitado) return invitado;
  }

  // ── 4. Refused, with the reason ────────────────────────────────────────────
  if (opts?.optional) return null;

  // No row and given de baja send somebody to two different people.
  const motivo =
    (await UserService.motivoDeRefusa(identidad.id)) ?? "sin-usuario";

  console.warn(
    "[autorizacion-denegada]",
    JSON.stringify({
      operacion: "getCurrentUser",
      motivo,
      identidadId: identidad.id,
    })
  );

  redirect(`/sin-autorizacion?motivo=${motivo}`);
}
