"use client";

import { createContext, useContext } from "react";
import type { Modalidad } from "./peregrina.schema";

/**
 * La Modalidad a la que está atado el rol de quien entró, o null si carga todas
 * (ADR 0016). Sólo forma: quien decide es `exigirModalidad`, en el servicio.
 */
const Contexto = createContext<Modalidad | null>(null);

export function ModalidadPropiaProvider({
  modalidad,
  children,
}: {
  modalidad: Modalidad | null;
  children: React.ReactNode;
}) {
  return <Contexto.Provider value={modalidad}>{children}</Contexto.Provider>;
}

export function useModalidadPropia(): Modalidad | null {
  return useContext(Contexto);
}
