import { z } from "zod";
import { enNombreDe } from "@/db/unidad-de-trabajo";
import { nombreDeTenedor } from "@/lib/formato";
import { MisioneroService } from "@/modules/misionero/misionero.service";
import { MatrimonioService } from "@/modules/misionero/matrimonio.service";
import { createMisioneroSchema } from "@/modules/misionero/misionero.types";
import { createMatrimonioSchema, type Tenedor } from "@/modules/misionero/matrimonio.types";
import { PeregrinaService } from "@/modules/peregrina/peregrina.service";
import { createPeregrinaSchema } from "@/modules/peregrina/peregrina.types";
import type { CurrentUser } from "@/modules/user/user.types";
import { AsignacionService } from "./asignacion.service";
import type { AsignacionDTO } from "./asignacion.types";

/**
 * Registrar un Misionero o un Matrimonio y, en el mismo paso, la imagen que se
 * lleva: una que ya existe o una nueva, registrada en su Diócesis/Localidad.
 *
 * Un caso de uso que cruza tres módulos, así que compone sus servicios en vez
 * de repetir sus reglas: cada uno corre sus propias guardas, y el `enNombreDe`
 * de afuera los une en una transacción — si la entrega se rechaza, nadie queda
 * cargado a medias.
 */
export const altaConEntregaSchema = z.object({
  quien: z.discriminatedUnion("tipo", [
    z.object({ tipo: z.literal("persona"), datos: createMisioneroSchema }),
    z.object({ tipo: z.literal("matrimonio"), datos: createMatrimonioSchema }),
  ]),
  imagen: z.discriminatedUnion("tipo", [
    z.object({ tipo: z.literal("ninguna") }),
    z.object({
      tipo: z.literal("existente"),
      peregrinaId: z
        .string()
        .min(1, "Elegí la imagen peregrina asignada, o poné «Ninguna por ahora»."),
    }),
    z.object({
      tipo: z.literal("nueva"),
      datos: createPeregrinaSchema.omit({ diocesisLocalidadId: true }),
    }),
  ]),
});

export type AltaConEntregaInput = z.infer<typeof altaConEntregaSchema>;

export interface AltaConEntrega {
  tenedor: Tenedor;
  nombre: string;
  asignacion: AsignacionDTO | null;
}

export async function altaConEntrega(
  actor: CurrentUser,
  input: AltaConEntregaInput
): Promise<AltaConEntrega> {
  return enNombreDe(actor, async () => {
    const { quien, imagen } = input;

    let tenedor: Tenedor;
    let nombre: string;
    if (quien.tipo === "persona") {
      const persona = await MisioneroService.create(actor, quien.datos);
      tenedor = { tipo: "persona", id: persona.id };
      nombre = nombreDeTenedor({ tipo: "persona", persona });
    } else {
      const matrimonio = await MatrimonioService.create(actor, quien.datos);
      tenedor = { tipo: "matrimonio", id: matrimonio.id };
      nombre = nombreDeTenedor({ tipo: "matrimonio", matrimonio });
    }

    if (imagen.tipo === "ninguna") return { tenedor, nombre, asignacion: null };

    const peregrinaId =
      imagen.tipo === "existente"
        ? imagen.peregrinaId
        : (
            await PeregrinaService.create(actor, {
              ...imagen.datos,
              diocesisLocalidadId: quien.datos.diocesisLocalidadId,
            })
          ).id;

    const asignacion = await AsignacionService.asignar(actor, {
      peregrinaId,
      tenedor,
      nota: null,
    });

    return { tenedor, nombre, asignacion };
  });
}
