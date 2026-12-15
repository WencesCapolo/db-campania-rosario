"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import SelectorDeTerritorio from "@/modules/territorio/SelectorDeTerritorio";
import { createPeregrinaAction } from "@/modules/peregrina/peregrina.router";
import Boton from "@/components/Boton";
import Eleccion from "@/components/Eleccion";
import Mensaje from "@/components/Mensaje";
import type { PeregrinaDTO } from "@/modules/peregrina/peregrina.types";
import CamposDePeregrinaForm, {
  useCamposDePeregrina,
  type Rotulacion,
} from "@/modules/peregrina/CamposDePeregrina";

/**
 * Registrar una Peregrina. Del Código sólo se pide el número, y es opcional
 * (ADR 0013); una imagen rotulada antes del formato lleva su numeración anterior
 * (ADR 0012). El Código se muestra después, para escribirlo en la imagen.
 */

const ROTULACIONES = [
  { valor: "nueva", etiqueta: "No, lleva el formato de la Campaña" },
  { valor: "vieja", etiqueta: "Sí, ya tiene una numeración escrita de antes" },
] as const;

export default function CreatePeregrinaForm() {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();

  const [rotulacion, setRotulacion] = useState<Rotulacion>("nueva");
  const campos = useCamposDePeregrina();
  const [diocesisLocalidadId, setDiocesisLocalidadId] = useState<string | null>(
    null,
  );

  const [error, setError] = useState<string | null>(null);
  const [ultimaGuardada, setUltimaGuardada] = useState<PeregrinaDTO | null>(
    null,
  );

  function guardar(seguirCargando: boolean) {
    setError(null);
    setUltimaGuardada(null);

    const datos = campos.paraAlta(rotulacion);
    if (!datos) return;

    if (!diocesisLocalidadId) {
      setError("Elegí una Diócesis/Localidad.");
      return;
    }

    startTransition(async () => {
      const result = await createPeregrinaAction({
        ...datos,
        diocesisLocalidadId,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      if (seguirCargando) {
        // Keep tipo, modalidad and territory: the next image is almost always
        // from the same batch. The número, the numeración and the fecha are the
        // ones typed again.
        setUltimaGuardada(result.data);
        campos.siguienteDelLote();
        return;
      }

      router.push("/peregrina");
    });
  }

  return (
    <form
      className="max-w-xl space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        guardar(false);
      }}
    >
      {ultimaGuardada && (
        <Mensaje tono="exito">
          {ultimaGuardada.codigo ? (
            <p>
              Guardada. Su Código es{" "}
              <strong className="font-mono">{ultimaGuardada.codigo}</strong>.
              Escribilo en la imagen.
            </p>
          ) : (
            <p>
              Guardada con su numeración anterior,{" "}
              <strong className="font-mono">
                {ultimaGuardada.identificacion}
              </strong>
              .
            </p>
          )}
        </Mensaje>
      )}

      {error && (
        <Mensaje tono="alerta">
          <p>{error}</p>
        </Mensaje>
      )}

      <Eleccion
        etiqueta="¿La imagen ya tiene una numeración escrita?"
        ayuda="Las imágenes que se rotularon antes del formato de la Campaña."
        value={rotulacion}
        opciones={[...ROTULACIONES]}
        alElegir={(valor) => {
          setRotulacion(valor as Rotulacion);
          campos.validacion.limpiar();
        }}
      />

      <CamposDePeregrinaForm campos={campos} rotulacion={rotulacion} />

      <SelectorDeTerritorio
        value={diocesisLocalidadId}
        onChange={setDiocesisLocalidadId}
      />

      <div className="flex flex-col gap-3 sm:flex-row">
        <Boton type="submit" disabled={pendiente}>
          {pendiente ? "Guardando…" : "Guardar"}
        </Boton>
        <Boton
          tono="secundario"
          disabled={pendiente}
          onClick={() => guardar(true)}
        >
          Guardar y agregar otra
        </Boton>
      </div>
    </form>
  );
}
