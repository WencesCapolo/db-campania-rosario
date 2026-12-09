"use server";

import { getCurrentUser } from "@/lib/get-current-user";
import { paginaSchema, type Pagina } from "@/lib/paginacion";
import { CambioService } from "./cambio.service";
import { filtrosDeCambiosSchema, type CambioDTO } from "./cambio.types";

export async function getCambiosPaginadosAction(
  filtros: unknown,
  pagina: unknown,
): Promise<Pagina<CambioDTO>> {
  const actor = await getCurrentUser();
  return CambioService.listPagina(
    actor,
    filtrosDeCambiosSchema.parse(filtros ?? {}),
    paginaSchema.parse(pagina ?? 1),
  );
}
