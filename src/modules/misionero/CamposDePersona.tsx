"use client";

import Campo from "@/components/Campo";
import { AYUDA_WHATSAPP } from "@/lib/whatsapp";
import type { ValidacionAlSalir } from "@/lib/validacion-al-salir";
import { CampoDeFechaDeConsagracion } from "@/modules/peregrina/CamposDePeregrina";
import type { MisioneroDTO } from "./misionero.types";

/**
 * Los datos de una persona, como los tiene un formulario: todo texto, vacío
 * cuando no se sabe. Los mismos para un Misionero y para cada esposo de un
 * Matrimonio, en el alta y al editar.
 */
export interface Persona {
  nombre: string;
  apellido: string;
  telefono: string;
  whatsapp: string;
  email: string;
  fechaConsagracion: string;
}

export const PERSONA_VACIA: Persona = {
  nombre: "",
  apellido: "",
  telefono: "",
  whatsapp: "",
  email: "",
  fechaConsagracion: "",
};

export function personaDesde(m: MisioneroDTO): Persona {
  return {
    nombre: m.nombre,
    apellido: m.apellido,
    telefono: m.telefono ?? "",
    whatsapp: m.whatsapp ?? "",
    email: m.email ?? "",
    fechaConsagracion: m.fechaConsagracion ?? "",
  };
}

/**
 * Lo que va al router, con el sufijo del esquema: "" para un Misionero, "A" o
 * "B" para cada esposo. Un dato opcional vacío va como null, que lo borra.
 */
export function personaParaElRouter(p: Persona, sufijo: "" | "A" | "B" = "") {
  return {
    [`nombre${sufijo}`]: p.nombre,
    [`apellido${sufijo}`]: p.apellido,
    [`telefono${sufijo}`]: p.telefono.trim() || null,
    [`whatsapp${sufijo}`]: p.whatsapp.trim() || null,
    [`email${sufijo}`]: p.email.trim() || null,
    [`fechaConsagracion${sufijo}`]: p.fechaConsagracion || null,
  };
}

/** La validación al salir con el nombre del campo como `string`: el sufijo lo arma en tiempo de ejecución. */
export interface Validador {
  error: (campo: string) => string | undefined;
  alSalir: (campo: string, valor: unknown) => void;
  alEscribir: (campo: string) => void;
}

export function envolver<T>(v: ValidacionAlSalir<T>): Validador {
  type Clave = keyof T & string;
  return {
    error: (campo) => v.error(campo as Clave),
    alSalir: (campo, valor) => v.alSalir(campo as Clave, valor),
    alEscribir: (campo) => v.alEscribir(campo as Clave),
  };
}

type Texto = Exclude<keyof Persona, "fechaConsagracion">;

/**
 * Nombre, Apellido, Teléfono, WhatsApp, Email y, si se pide, la Fecha de
 * consagración de una persona. Sin marco: quien la usa decide si va en un
 * `fieldset` con leyenda.
 */
export default function CamposDePersona({
  persona,
  onCambio,
  validador,
  sufijo = "",
  deQuien,
  idNombre,
  ayudaTelefono = "Opcional.",
  conFecha = true,
}: {
  persona: Persona;
  onCambio: (p: Persona) => void;
  validador: Validador;
  sufijo?: "" | "A" | "B";
  /**
   * De cuál de los dos. Va en la etiqueta y no sólo en la leyenda: la leyenda no
   * forma parte del nombre accesible, y un lector de pantalla diría «Nombre» dos veces.
   */
  deQuien?: string;
  /** Para devolverle el foco al nombre después de «Guardar y agregar otro». */
  idNombre?: string;
  ayudaTelefono?: string;
  conFecha?: boolean;
}) {
  const de = deQuien ? ` (${deQuien})` : "";

  const caja = (clave: Texto, obligatorio = false) => {
    const campo = `${clave}${sufijo}`;
    return {
      value: persona[clave],
      error: validador.error(campo),
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        onCambio({ ...persona, [clave]: e.target.value });
        validador.alEscribir(campo);
      },
      onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
        const texto = e.target.value.trim();
        // Vacío en un dato opcional es «no se sabe», y llega como null.
        validador.alSalir(campo, texto === "" && !obligatorio ? null : texto);
      },
    };
  };

  return (
    <>
      <Campo
        id={idNombre}
        etiqueta={`Nombre${de}`}
        required
        autoComplete="given-name"
        {...caja("nombre", true)}
      />
      <Campo
        etiqueta={`Apellido${de}`}
        required
        autoComplete="family-name"
        {...caja("apellido", true)}
      />
      <Campo
        etiqueta={`Teléfono${de}`}
        ayuda={ayudaTelefono}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        {...caja("telefono")}
      />
      <Campo
        etiqueta={`WhatsApp${de}`}
        ayuda={AYUDA_WHATSAPP}
        type="tel"
        inputMode="tel"
        {...caja("whatsapp")}
      />
      <Campo
        etiqueta={`Email${de}`}
        ayuda="Opcional."
        type="email"
        inputMode="email"
        autoComplete="email"
        {...caja("email")}
      />
      {conFecha && (
        <CampoDeFechaDePersona
          persona={persona}
          onCambio={onCambio}
          validador={validador}
          sufijo={sufijo}
          deQuien={deQuien}
        />
      )}
    </>
  );
}

/** La Fecha de consagración de una persona; suelta, para cuando va fuera de su bloque. */
export function CampoDeFechaDePersona({
  persona,
  onCambio,
  validador,
  sufijo = "",
  deQuien,
}: {
  persona: Persona;
  onCambio: (p: Persona) => void;
  validador: Validador;
  sufijo?: "" | "A" | "B";
  deQuien?: string;
}) {
  const campo = `fechaConsagracion${sufijo}`;
  return (
    <CampoDeFechaDeConsagracion
      etiqueta={`Fecha de consagración${deQuien ? ` (${deQuien})` : ""}`}
      valor={persona.fechaConsagracion}
      error={validador.error(campo)}
      onValor={(v) => {
        onCambio({ ...persona, fechaConsagracion: v });
        validador.alEscribir(campo);
      }}
      onSalir={(v) => {
        // Vacío es «no se sabe», y está bien.
        if (v) validador.alSalir(campo, v);
      }}
    />
  );
}
