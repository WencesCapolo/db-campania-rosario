"use client";

import { useState, useTransition } from "react";
import SelectorDeTerritorio from "@/modules/territorio/SelectorDeTerritorio";
import { updateMatrimonioAction } from "@/modules/misionero/matrimonio.router";
import Boton from "@/components/Boton";
import Campo from "@/components/Campo";
import Eleccion from "@/components/Eleccion";
import Mensaje from "@/components/Mensaje";
import type { CentroTipo } from "@/modules/misionero/misionero.schema";
import {
  OPCIONES_DE_CENTRO,
} from "@/modules/misionero/misionero.types";
import {
  updateMatrimonioSchema,
  type MatrimonioDTO,
} from "@/modules/misionero/matrimonio.types";
import CamposDePersona, {
  envolver,
  personaDesde,
  personaParaElRouter,
} from "@/modules/misionero/CamposDePersona";
import { useValidacionAlSalir } from "@/lib/validacion-al-salir";
import DialogoDeEdicion from "@/components/DialogoDeEdicion";
import { nombreDeTenedor } from "@/lib/formato";

/**
 * Corregir los datos de un Matrimonio: los de cada uno y los de la casa.
 *
 * Un solo diálogo y un solo guardado, porque `MatrimonioService.update` mueve
 * a los dos en la misma transacción: el territorio cambia para la pareja o para
 * nadie (ADR 0010). Se manda todo — una caja vaciada borra el dato — porque lo
 * que se ve es lo que tiene que quedar.
 */

/**
 * El botón y el diálogo, del lado del cliente. La ficha es un componente de
 * servidor y no le puede pasar una función a `DialogoDeEdicion` — Next no
 * serializa funciones hacia el cliente, y la ficha entera fallaba. La ficha pasa
 * sólo datos, y el armado del diálogo vive acá.
 */
export function EditarMatrimonio({ matrimonio }: { matrimonio: MatrimonioDTO }) {
  return (
    <DialogoDeEdicion
      titulo={`Editar a ${nombreDeTenedor({ tipo: "matrimonio", matrimonio })}`}
    >
      {(acciones) => <EditarMatrimonioForm matrimonio={matrimonio} {...acciones} />}
    </DialogoDeEdicion>
  );
}

export default function EditarMatrimonioForm({
  matrimonio,
  alGuardar,
  alCancelar,
}: {
  matrimonio: MatrimonioDTO;
  alGuardar: () => void;
  alCancelar: () => void;
}) {
  const [pendiente, empezar] = useTransition();
  const validacion = useValidacionAlSalir(updateMatrimonioSchema);

  const [a, setA] = useState(personaDesde(matrimonio.misioneroA));
  const [b, setB] = useState(personaDesde(matrimonio.misioneroB));
  // Un Matrimonio no tiene territorio propio: es el del cónyuge A.
  const [diocesisLocalidadId, setDiocesisLocalidadId] = useState<string | null>(
    matrimonio.misioneroA.diocesisLocalidad.id,
  );
  const [centroTipo, setCentroTipo] = useState<CentroTipo | "">(
    matrimonio.centroTipo ?? "",
  );
  const [centroNombre, setCentroNombre] = useState(
    matrimonio.centroNombre ?? "",
  );
  const [error, setError] = useState<string | null>(null);

  function guardar() {
    setError(null);

    empezar(async () => {
      const resultado = await updateMatrimonioAction(matrimonio.id, {
        ...personaParaElRouter(a, "A"),
        ...personaParaElRouter(b, "B"),
        diocesisLocalidadId: diocesisLocalidadId ?? "",
        centroTipo: centroTipo || null,
        centroNombre: centroNombre.trim() || null,
      });

      if (!resultado.ok) {
        setError(resultado.error);
        return;
      }

      alGuardar();
    });
  }

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        guardar();
      }}
    >
      {error && (
        <Mensaje tono="alerta">
          <p>{error}</p>
        </Mensaje>
      )}

      {(
        [
          ["A", "la primera persona", a, setA],
          ["B", "la segunda persona", b, setB],
        ] as const
      ).map(([sufijo, deQuien, persona, setPersona]) => (
        <fieldset
          key={sufijo}
          className="space-y-5 rounded-tarjeta border-2 border-borde p-5"
        >
          <legend className="px-2 text-base font-bold text-tinta">
            {deQuien.charAt(0).toUpperCase() + deQuien.slice(1)}
          </legend>
          <CamposDePersona
            sufijo={sufijo}
            deQuien={deQuien}
            persona={persona}
            onCambio={setPersona}
            validador={envolver(validacion)}
          />
        </fieldset>
      ))}

      <SelectorDeTerritorio
        value={diocesisLocalidadId}
        onChange={setDiocesisLocalidadId}
      />

      <fieldset className="space-y-5 rounded-tarjeta border-2 border-borde p-5">
        <legend className="px-2 text-base font-bold text-tinta">
          Centro (opcional)
        </legend>

        <Eleccion
          etiqueta="Tipo de centro"
          vacia="Sin especificar"
          value={centroTipo}
          opciones={OPCIONES_DE_CENTRO}
          alElegir={(valor) => setCentroTipo(valor as CentroTipo | "")}
        />

        <Campo
          etiqueta="Nombre del centro"
          value={centroNombre}
          error={validacion.error("centroNombre")}
          onChange={(e) => {
            setCentroNombre(e.target.value);
            validacion.alEscribir("centroNombre");
          }}
          onBlur={(e) =>
            validacion.alSalir("centroNombre", e.target.value.trim() || null)
          }
        />
      </fieldset>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Boton type="submit" disabled={pendiente}>
          {pendiente ? "Guardando…" : "Guardar los cambios"}
        </Boton>
        <Boton tono="secundario" disabled={pendiente} onClick={alCancelar}>
          No, volver
        </Boton>
      </div>
    </form>
  );
}
