import { enNombreDe } from "@/db/unidad-de-trabajo";
import { UserRepository } from "@/modules/user/user.repository";
import type { CurrentUser } from "@/modules/user/user.types";

/**
 * The system Actor — user story 18.
 *
 * Seeds, migrations and scheduled work have no Usuario behind them, and ADR 0001
 * asks that this be visible at the call site rather than implied by a missing
 * argument. So they pass this, and `seedTerritorio(ACTOR_DE_SISTEMA)` reads as
 * what it is: a deliberate bypass, greppable, one identifier.
 *
 * It is not a back door. There is no session that resolves to this id — the
 * whole flow starts from a Neon Auth identity, and no identity carries this id.
 * It lives in `src/` rather than in the test folder because production code
 * (`pnpm db:seed`) needs it.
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
 * Creates the `users` row behind the system Actor if it is not there yet.
 *
 * Needed because every entity carries `createdById` as a foreign key, so a seed
 * that writes records needs its Actor to exist as a row. Idempotent.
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
