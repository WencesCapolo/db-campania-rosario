import { describe, it, expect, vi } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";
import InvitarConPlanilla from "./InvitarConPlanilla";
import { violacionesDeAxe } from "@/test/accesibilidad";
import type { RevisionDeInvitacionesDTO } from "@/modules/planilla/planilla.types";

/**
 * Invitar con una planilla — ADR 0018. Que sea todo o nada es del servicio; acá,
 * que la revisión diga a quién se invita, que confirmar mande el mismo archivo
 * y refresque la lista, y que no haya violaciones de axe.
 */

const revisarInvitacionesAction = vi.fn();
const importarInvitacionesAction = vi.fn();
const refresh = vi.fn();

vi.mock("@/modules/planilla/planilla.router", () => ({
  revisarInvitacionesAction: (...args: unknown[]) => revisarInvitacionesAction(...args),
  importarInvitacionesAction: (...args: unknown[]) => importarInvitacionesAction(...args),
}));

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRouter: () => ({ refresh }),
}));

const lista: RevisionDeInvitacionesDTO = {
  errores: [],
  lista: true,
  filas: [
    {
      numero: 2,
      email: "ana@gmail.com",
      rol: "responsable_diocesano",
      diocesis: "Rosario (Santa Fe)",
      errores: [],
      avisos: [],
    },
    { numero: 3, email: "juan@gmail.com", rol: "admin", diocesis: null, errores: [], avisos: [] },
  ],
};

describe("invitar con una planilla", () => {
  it("revisa, invita con el mismo archivo y refresca la lista, sin violaciones de axe", async () => {
    revisarInvitacionesAction.mockResolvedValue({ ok: true, data: lista });
    importarInvitacionesAction.mockResolvedValue({ ok: true, data: 2 });

    const pantalla = await render(<InvitarConPlanilla />);
    await pantalla.getByRole("button", { name: /Invitar con una planilla/ }).click();
    expect(await violacionesDeAxe(pantalla.container)).toEqual([]);

    await pantalla.getByRole("button", { name: /Ya llené la planilla/ }).click();
    await userEvent.upload(
      pantalla.getByLabelText("La planilla llena"),
      new File(["contenido"], "invitaciones.xlsx")
    );
    await pantalla.getByRole("button", { name: "Revisar la planilla" }).click();

    await expect.element(pantalla.getByText("Se van a crear 2 invitaciones.")).toBeVisible();
    pantalla.container.ownerDocument.querySelector("details")!.open = true;
    await expect
      .element(pantalla.getByText("Responsable Diocesano · Rosario (Santa Fe)"))
      .toBeVisible();
    expect(await violacionesDeAxe(pantalla.container)).toEqual([]);

    await pantalla.getByRole("button", { name: "Crear 2 invitaciones" }).click();
    await expect.element(pantalla.getByText("Se crearon 2 invitaciones.")).toBeVisible();
    const enviado = importarInvitacionesAction.mock.calls[0]?.[0] as FormData;
    expect((enviado.get("archivo") as File).name).toBe("invitaciones.xlsx");

    await pantalla.getByRole("button", { name: "Listo, ver la lista" }).click();
    expect(refresh).toHaveBeenCalledOnce();
  });
});
