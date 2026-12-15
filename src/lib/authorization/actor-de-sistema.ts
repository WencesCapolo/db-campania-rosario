import { enNombreDe } from "@/db/unidad-de-trabajo";
import { UserRepository } from "@/modules/user/user.repository";
import type { CurrentUser } from "@/modules/user/user.types";

/**
 * The Actor for seeds, migrations and scheduled work, which have no Usuario
 * behind them (ADR 0001). Not a back door: no Neon Auth identity carries this id.
 */
export const ID_ACTOR_DE_SISTEMA = "sistema";

export const ACTOR_DE_SISTEMA: CurrentUser = {
  id: ID_ACTOR_DE_SISTEMA,
  role: "admin",
  diocesisLocalidadId: null,
  email: "sistema@campania.local",
  displayName: "Sistema",
};

/**
 * Creates the `users` row behind the system Actor if missing, since every entity
 * carries `createdById` as a foreign key. Idempotent.
 */
export async function asegurarActorDeSistema(): Promise<CurrentUser> {
  await enNombreDe(ACTOR_DE_SISTEMA, () =>
    UserRepository.upsert({
      id: ID_ACTOR_DE_SISTEMA,
      role: "admin",
      createdById: null,
    })
  );
  return ACTOR_DE_SISTEMA;
}
