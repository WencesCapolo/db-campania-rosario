import Link from "next/link";
import Mensaje from "@/components/Mensaje";
import { auth } from "@/lib/auth/server";
import { CUENTA_DADA_DE_BAJA, SIN_AUTORIZACION } from "@/lib/errors";
import type { MotivoDeRefusa } from "@/modules/user/user.service";

/**
 * Where an authenticated person lands when they have no Usuario: told, in Spanish,
 * that provisioning is deliberate and who to ask.
 *
 * Outside the (dashboard) group on purpose — that layout calls getCurrentUser(),
 * and a page about not having an Actor cannot require one. So the session is read
 * straight from the provider, and the page carries its own `<main>`.
 *
 * `aviso` rather than `alerta`: an account that does not exist yet is the system
 * working.
 *
 * The session's address is shown because it is what makes ADR 0011's two accepted
 * failures diagnosable: the wrong Gmail on a shared phone, and a typo in the
 * invited address.
 */

const MENSAJES: Record<MotivoDeRefusa, string> = {
  "sin-usuario": SIN_AUTORIZACION,
  "dado-de-baja": CUENTA_DADA_DE_BAJA,
};

export const dynamic = "force-dynamic";

export default async function SinAutorizacionPage({
  searchParams,
}: {
  searchParams: Promise<{ motivo?: string }>;
}) {
  const { motivo } = await searchParams;
  const mensaje =
    motivo === "sin-usuario" || motivo === "dado-de-baja"
      ? MENSAJES[motivo]
      : SIN_AUTORIZACION;

  const { data: sesion } = await auth.getSession();
  const direccion = sesion?.user?.email ?? null;

  return (
    <main className="mx-auto w-full max-w-xl space-y-6 px-5 py-6">
      <h1 className="text-3xl font-bold text-tinta">Todavía no tenés acceso</h1>

      <Mensaje tono="aviso">
        <p>{mensaje}</p>
      </Mensaje>

      {direccion && (
        <div className="space-y-2 rounded-control border-2 border-borde bg-fondo p-4">
          <p className="text-base text-tinta-suave">Entraste con</p>
          {/* La dirección, entera y sin cortar. `break-all` porque un correo
              largo en un teléfono de 390 px se sale de la tarjeta, y la mitad de
              una dirección no sirve para darse cuenta de nada. */}
          <p className="text-base font-bold break-all text-tinta">
            {direccion}
          </p>
          <p className="text-base leading-relaxed text-tinta-suave">
            Si no es la dirección que te invitaron, cerrá la sesión y volvé a
            entrar con esa. La invitación queda esperando: no se pierde.
          </p>
        </div>
      )}

      <p className="text-base leading-relaxed text-tinta-suave">
        Esto no es un error del sistema: los accesos se dan de uno en uno, a
        propósito, para que la información de la Campaña quede con quien tiene
        que estar.
      </p>

      <p>
        <Link
          href="/auth/sign-out"
          className="inline-flex min-h-12 items-center text-base font-semibold text-accion underline"
        >
          Cerrar sesión
        </Link>
      </p>
    </main>
  );
}
