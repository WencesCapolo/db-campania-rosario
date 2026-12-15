import { getCurrentUser } from "@/lib/get-current-user";
import { ROLE_LABELS } from "@/lib/permissions";
import {
  configura,
  filtroPropio,
  modalidadPropia,
} from "@/lib/authorization/capacidades";
import { ModalidadPropiaProvider } from "@/modules/peregrina/ModalidadPropia";
import { Barra } from "./barra";

export const dynamic = "force-dynamic";

/**
 * The shell for the (dashboard) group: no sidebar, because Inicio is already the
 * hub. `getCurrentUser()` redirects to sign-in with no session, and to
 * /sin-autorizacion with a session but no Usuario.
 */

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();

  // Usuarios y Territorio son configuración, y la configuran admin y Asesor
  // Nacional. Quien carga registros no ve los destinos (ADR 0016).
  const puedeAdministrar = configura(user.role);

  return (
    /* Columna de altura completa: Inicio se centra en lo que sobra sin restar a
       mano la altura de la barra, que cambia en un teléfono. */
    <div className="flex min-h-screen flex-col">
      <Barra
        nombre={user.displayName ?? user.email.split("@")[0]}
        rol={ROLE_LABELS[user.role]}
        puedeAdministrar={puedeAdministrar}
        filtroPropio={filtroPropio(user.role)}
      />

      <ModalidadPropiaProvider modalidad={modalidadPropia(user.role)}>
        <div className="flex flex-1 flex-col">{children}</div>
      </ModalidadPropiaProvider>
    </div>
  );
}
