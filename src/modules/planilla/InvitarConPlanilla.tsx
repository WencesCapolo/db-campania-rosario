"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Boton, { BotonDescarga } from "@/components/Boton";
import Dialogo from "@/components/Dialogo";
import Mensaje from "@/components/Mensaje";
import { ROLE_LABELS } from "@/lib/permissions";
import {
  importarInvitacionesAction,
  revisarInvitacionesAction,
} from "@/modules/planilla/planilla.router";
import type { RevisionDeInvitacionesDTO } from "@/modules/planilla/planilla.types";
import { Revision, cantidad } from "./RevisionDePlanilla";
import { Avance, CampoDePlanilla, Pie, useSubidaDePlanilla } from "./PasosDePlanilla";

/**
 * Invitar con una planilla — ADR 0018. Los pasos de importar Misioneros
 * (`PlanillaDeExcel`): bajar la plantilla, subirla para revisar, confirmar. La
 * revisión no escribe; confirmar sube el mismo archivo y el servidor lo revisa
 * otra vez antes de invitar a todos o a nadie.
 *
 * Cerrar el diálogo lo deja como nuevo.
 */

const RUTA_DE_PLANTILLA_DE_INVITACIONES = "/admin/users/plantilla";

export default function InvitarConPlanilla() {
  const [vez, setVez] = useState(0);

  return (
    <Dialogo
      titulo="Invitar con una planilla"
      amplio
      conCerrar
      cerrarConElFondo={false}
      alCerrar={() => setVez((v) => v + 1)}
      disparador={({ abrir }) => (
        <Boton tono="secundario" onClick={abrir}>
          <span aria-hidden>▦</span> Invitar con una planilla
        </Boton>
      )}
    >
      {({ cerrar }) => <Pasos key={vez} cerrar={cerrar} />}
    </Dialogo>
  );
}

type Paso =
  | { n: "plantilla" }
  | { n: "subir" }
  | { n: "revisada"; revision: RevisionDeInvitacionesDTO }
  | { n: "cargada"; invitaciones: number };

const NUMERO: Record<Exclude<Paso["n"], "cargada">, { n: number; de: number; nombre: string }> = {
  plantilla: { n: 1, de: 3, nombre: "Bajar la plantilla" },
  subir: { n: 2, de: 3, nombre: "Subirla para revisar" },
  revisada: { n: 3, de: 3, nombre: "Confirmar" },
};

const invitaciones = (n: number) => cantidad(n, "invitación", "invitaciones");

function Pasos({ cerrar }: { cerrar: () => void }) {
  const router = useRouter();
  const [paso, setPaso] = useState<Paso>({ n: "plantilla" });
  const { archivo, elegir, error, setError, pendiente, subir } = useSubidaDePlanilla();

  const ir = (p: Paso) => {
    setError(null);
    setPaso(p);
  };

  if (paso.n === "cargada") {
    return (
      <div className="mt-4 space-y-4">
        <Mensaje tono="exito">
          <p className="font-semibold">Se crearon {invitaciones(paso.invitaciones)}.</p>
          <p>
            Están en la lista como invitados. Copiá el Enlace de invitación de
            cada uno y mandáselo, como con una invitación hecha a mano.
          </p>
        </Mensaje>
        <Boton
          onClick={() => {
            cerrar();
            router.refresh();
          }}
        >
          Listo, ver la lista
        </Boton>
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-6">
      <Avance {...NUMERO[paso.n]} />

      {paso.n === "plantilla" && (
        <div className="space-y-4">
          <p className="text-base leading-relaxed text-tinta-suave">
            Una fila por persona: su correo, su Rol y, si es Responsable
            Diocesano o Dirigente Joven, su Diócesis/Localidad. Si una fila
            tiene un error no se invita a nadie.
          </p>
          <BotonDescarga href={RUTA_DE_PLANTILLA_DE_INVITACIONES}>
            Descargar la plantilla
          </BotonDescarga>
          <Pie>
            <Boton onClick={() => ir({ n: "subir" })}>Ya llené la planilla →</Boton>
          </Pie>
        </div>
      )}

      {paso.n === "subir" && (
        <div className="space-y-4">
          <p className="text-base leading-relaxed text-tinta-suave">
            Todavía no se invita a nadie: el sistema dice qué filas están bien y
            qué corregir en las demás.
          </p>
          <CampoDePlanilla alElegir={elegir} />
          {error && <Mensaje tono="alerta">{error}</Mensaje>}
          <Pie>
            <Boton tono="secundario" onClick={() => ir({ n: "plantilla" })}>
              ← Volver
            </Boton>
            <Boton
              disabled={pendiente}
              onClick={() =>
                subir(revisarInvitacionesAction, (revision) => setPaso({ n: "revisada", revision }))
              }
            >
              {pendiente ? "Revisando…" : "Revisar la planilla"}
            </Boton>
          </Pie>
        </div>
      )}

      {paso.n === "revisada" && (
        <div className="space-y-4">
          <p className="text-base text-tinta-suave">
            Archivo: <span className="font-semibold text-tinta">{archivo?.name}</span>
          </p>
          <Revision
            revision={paso.revision}
            resumen={`Se van a crear ${invitaciones(paso.revision.filas.length)}.`}
            describir={(f) => ({
              titulo: f.email || "(sin correo)",
              detalle:
                f.rol &&
                [ROLE_LABELS[f.rol], f.diocesis].filter(Boolean).join(" · "),
            })}
          />
          {error && <Mensaje tono="alerta">{error}</Mensaje>}
          <Pie>
            <Boton
              tono="secundario"
              onClick={() => {
                elegir(null);
                ir({ n: "subir" });
              }}
            >
              ← Subir otro archivo
            </Boton>
            {paso.revision.lista && (
              <Boton
                disabled={pendiente}
                onClick={() =>
                  subir(importarInvitacionesAction, (n) =>
                    setPaso({ n: "cargada", invitaciones: n })
                  )
                }
              >
                {pendiente
                  ? "Invitando…"
                  : `Crear ${invitaciones(paso.revision.filas.length)}`}
              </Boton>
            )}
          </Pie>
        </div>
      )}
    </div>
  );
}
