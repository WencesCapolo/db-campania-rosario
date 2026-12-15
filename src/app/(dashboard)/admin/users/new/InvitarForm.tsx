"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { invitarAction } from "@/modules/invitacion/invitacion.router";
import { camposDeInvitacionSchema } from "@/modules/invitacion/invitacion.types";
import { useValidacionAlSalir } from "@/lib/validacion-al-salir";
import Boton from "@/components/Boton";
import Campo from "@/components/Campo";
import Eleccion from "@/components/Eleccion";
import Mensaje from "@/components/Mensaje";
import { ROLE_LABELS, llevaDiocesis } from "@/lib/permissions";
import SelectorDeTerritorio from "@/modules/territorio/SelectorDeTerritorio";
import type { Role } from "@/modules/user/user.schema";

/**
 * Invitar a alguien — user stories 7 through 11.
 *
 * The rol list is the one the Actor may actually hand out, resolved on the
 * server, so the form cannot offer an escalation the service would refuse. The
 * rol that loads records is asked for its Diócesis/Localidad (ADR 0018); the
 * other two cover the country and are not. Dirigente Joven is not offered: the
 * jóvenes share the account of their Diócesis/Localidad (ADR 0022).
 *
 * On the primitives, and one thing that was wrong is fixed rather than restyled:
 * the failure and the confirmation were both `text-neutral-900` paragraphs, so
 * "ese email ya tiene acceso" and "listo, ya puede entrar" were the same
 * sentence in the same colour in the same place. Only the ARIA role told them
 * apart, which helped precisely the users who were not looking at it.
 */
export default function InvitarForm({
  rolesDisponibles,
}: {
  rolesDisponibles: Role[];
}) {
  const router = useRouter();
  const [enviando, iniciar] = useTransition();

  const [email, setEmail] = useState("");
  const [rol, setRol] = useState<Role>(
    rolesDisponibles[rolesDisponibles.length - 1] ?? "responsable_diocesano",
  );
  const [diocesisLocalidadId, setDiocesisLocalidadId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [invitado, setInvitado] = useState<string | null>(null);

  // An email typed wrong is the failure this form is most likely to produce, and
  // "Escribí un email válido" after pressing Invitar is a round trip for a missing
  // dot. Checked as the field is left, against the schema the router parses.
  const validacion = useValidacionAlSalir(camposDeInvitacionSchema);

  function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setError(null);
    setInvitado(null);

    iniciar(async () => {
      const resultado = await invitarAction({
        email,
        rol,
        ...(llevaDiocesis(rol) && diocesisLocalidadId && { diocesisLocalidadId }),
      });

      if (!resultado.ok) {
        setError(resultado.error);
        return;
      }

      setInvitado(resultado.data.email);
      validacion.limpiar();
      setEmail("");
      router.refresh();
    });
  }

  return (
    <form onSubmit={enviar} className="max-w-xl space-y-6">
      {invitado && (
        <Mensaje tono="exito">
          <p>
            Listo: <strong>{invitado}</strong> ya puede entrar. Va a quedar en
            «Invitados que todavía no entraron» hasta que lo haga.
          </p>
        </Mensaje>
      )}

      {error && (
        <Mensaje tono="alerta">
          <p>{error}</p>
        </Mensaje>
      )}

      <Campo
        etiqueta="Correo"
        ayuda={
          llevaDiocesis(rol)
            ? "El Gmail de la diócesis: lo usan el Responsable y los jóvenes. Conviene uno creado para esto, no el personal de nadie."
            : "Ahí va a llegarle el enlace para entrar. No hay contraseñas: nadie se registra por su cuenta."
        }
        type="email"
        autoComplete="email"
        required
        value={email}
        error={validacion.error("email")}
        onChange={(e) => {
          setEmail(e.target.value);
          validacion.alEscribir("email");
        }}
        onBlur={(e) => validacion.alSalir("email", e.target.value)}
      />

      <Eleccion
        etiqueta="Rol"
        value={rol}
        opciones={rolesDisponibles.map((r) => ({
          valor: r,
          etiqueta: ROLE_LABELS[r],
        }))}
        alElegir={(valor) => setRol(valor as Role)}
      />

      {llevaDiocesis(rol) && (
        <SelectorDeTerritorio value={diocesisLocalidadId} onChange={setDiocesisLocalidadId} />
      )}

      <Boton type="submit" anchoCompleto disabled={enviando}>
        {enviando ? "Invitando…" : "Invitar"}
      </Boton>
    </form>
  );
}
