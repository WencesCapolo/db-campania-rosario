import { getCurrentUser } from "@/lib/get-current-user";
import { PlanillaDeInvitacionesService } from "@/modules/planilla/planilla.invitaciones.service";
import { respuestaDePlanilla } from "@/modules/planilla/planilla.descarga";

/** La plantilla para invitar en tanda, con los roles que reparte quien la pide — ADR 0018. */
export async function GET(): Promise<Response> {
  const actor = await getCurrentUser();
  return respuestaDePlanilla(
    await PlanillaDeInvitacionesService.plantilla(actor),
    "plantilla-invitaciones"
  );
}
