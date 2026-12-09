"use client";

import { useState, useTransition, type ReactNode } from "react";
import Campo from "@/components/Campo";
import type { ActionResult } from "@/lib/action-result";

/**
 * Lo que comparten los diálogos que suben una planilla — la de Misioneros
 * (ADR 0017) y la de Invitaciones (ADR 0018): el avance, el pie con los
 * botones, el campo del archivo y el envío.
 */

/**
 * El paso en que se está: el número y el nombre, no sólo la barra. Sin `de`, el
 * total todavía no se sabe y no se dibuja barra.
 */
export function Avance({ n, de, nombre }: { n: number; de?: number; nombre: string }) {
  return (
    <div className="space-y-2">
      <p className="text-base font-semibold text-tinta">
        Paso {n}
        {de ? ` de ${de}` : ""}: {nombre}
      </p>
      {de && (
        <ol className="flex gap-2" aria-hidden>
          {Array.from({ length: de }, (_, i) => (
            <li
              key={i}
              className={`h-2 flex-1 rounded-full ${i < n ? "bg-azul" : "bg-borde"}`}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

export function Pie({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-3 border-t-2 border-borde pt-4">
      {children}
    </div>
  );
}

/**
 * El archivo elegido y su envío. El archivo queda en el estado y no en el
 * servidor: revisar y cargar suben el mismo, y el servidor lo revisa las dos
 * veces.
 */
export function useSubidaDePlanilla() {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, empezar] = useTransition();

  const elegir = (elegido: File | null) => {
    setArchivo(elegido);
    setError(null);
  };

  const subir = <T,>(
    accion: (datos: FormData) => Promise<ActionResult<T>>,
    alTerminar: (dato: T) => void
  ) => {
    if (!archivo) {
      setError("Elegí la planilla que querés subir.");
      return;
    }
    setError(null);
    const datos = new FormData();
    datos.set("archivo", archivo);

    empezar(async () => {
      const r = await accion(datos);
      if (r.ok) alTerminar(r.data);
      else setError(r.error);
    });
  };

  return { archivo, elegir, error, setError, pendiente, subir };
}

export function CampoDePlanilla({ alElegir }: { alElegir: (archivo: File | null) => void }) {
  return (
    <Campo
      etiqueta="La planilla llena"
      ayuda="Un archivo de Excel (.xlsx), de hasta 500 filas."
      type="file"
      accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      onChange={(e) => alElegir(e.target.files?.[0] ?? null)}
    />
  );
}
