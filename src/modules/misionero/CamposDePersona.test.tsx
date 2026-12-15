"use client";

import { describe, it, expect } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";
import { useState } from "react";
import { useValidacionAlSalir } from "@/lib/validacion-al-salir";
import { createMatrimonioSchema } from "./matrimonio.types";
import CamposDePersona, { PERSONA_VACIA, envolver, personaParaElRouter } from "./CamposDePersona";

/**
 * Los campos de una persona contra el esquema real del Matrimonio, con sufijo:
 * el sufijo es lo que se arma en tiempo de ejecución, y un error en él no avisa
 * nada en ningún campo.
 */
function SegundaPersona() {
  const [persona, setPersona] = useState(PERSONA_VACIA);
  const validacion = useValidacionAlSalir(createMatrimonioSchema);

  return (
    <form>
      <CamposDePersona
        sufijo="B"
        deQuien="la segunda persona"
        persona={persona}
        onCambio={setPersona}
        validador={envolver(validacion)}
      />
      <output>{JSON.stringify(personaParaElRouter(persona, "B"))}</output>
    </form>
  );
}

describe("los campos de una persona", () => {
  it("avisan al salir con el mensaje del esquema, en el campo con su sufijo", async () => {
    const pantalla = await render(<SegundaPersona />);

    const email = pantalla.getByRole("textbox", { name: /Email \(la segunda persona\)/ });
    await userEvent.type(email, "no-es-un-email");
    await userEvent.tab();

    await expect.element(pantalla.getByText("Escribí un email válido.")).toBeVisible();
  });

  it("un dato opcional vacío no se acusa, y va al router como null", async () => {
    const pantalla = await render(<SegundaPersona />);

    await userEvent.click(pantalla.getByRole("textbox", { name: /Teléfono \(la segunda persona\)/ }));
    await userEvent.tab();
    await userEvent.type(pantalla.getByRole("textbox", { name: /^Nombre \(la segunda persona\)/ }), "Juan");

    expect(pantalla.container.querySelector("[aria-invalid='true']")).toBeNull();
    const enviado = JSON.parse(pantalla.container.querySelector("output")!.textContent!);
    expect(enviado).toMatchObject({ nombreB: "Juan", telefonoB: null, emailB: null });
  });
});
