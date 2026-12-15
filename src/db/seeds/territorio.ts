import { sql } from "drizzle-orm";
import { conexion, enNombreDe } from "@/db/unidad-de-trabajo";
import {
  diocesisLocalidad,
  provincia,
} from "@/modules/territorio/territorio.schema";
import {
  DIOCESIS_SEED,
  PROVINCIAS_SEED,
} from "@/modules/territorio/territorio.reference";
import {
  asegurarActorDeSistema,
} from "@/lib/authorization/actor-de-sistema";
import type { CurrentUser } from "@/modules/user/user.types";

/**
 * Seeds the 24 Provincias with the abbreviations Códigos are built from.
 * Idempotent: an existing Provincia keeps its name and Región; only a
 * placeholder abbreviation is corrected. Run with: pnpm db:seed
 */
export function seedTerritorio(actor: CurrentUser): Promise<{
  creadas: number;
  actualizadas: number;
  diocesis: number;
  actorId: string;
}> {
  return enNombreDe(actor, () => sembrar(actor));
}

async function sembrar(actor: CurrentUser) {
  let creadas = 0;
  let actualizadas = 0;

  for (const p of PROVINCIAS_SEED) {
    const [row] = await conexion()
      .insert(provincia)
      .values({ nombre: p.nombre, abreviatura: p.abreviatura })
      .onConflictDoNothing()
      .returning();

    if (row) {
      creadas += 1;
      continue;
    }

    // Already there. Correct only a placeholder abbreviation, and only if the
    // real one is not already taken by another Provincia.
    const [corregida] = await conexion()
      .update(provincia)
      .set({ abreviatura: p.abreviatura, updatedAt: new Date() })
      .where(
        sql`territorio_normalizar(${provincia.nombre}) = territorio_normalizar(${p.nombre})
            and ${provincia.abreviatura} <> ${p.abreviatura}
            and not exists (
              select 1 from ${provincia} otra
               where otra.abreviatura = ${p.abreviatura}
            )`
      )
      .returning();

    if (corregida) actualizadas += 1;
  }

  const diocesis = await seedDiocesis();

  return { creadas, actualizadas, diocesis, actorId: actor.id };
}

/**
 * The Diócesis and Localidades, hung off the Provincias just seeded. Only fills
 * in what is missing, so existing territories keep any Región corrected in the
 * app. Names match through `territorio_normalizar`: "Córdoba" = "Cordoba ".
 */
async function seedDiocesis(): Promise<number> {
  let creadas = 0;

  for (const d of DIOCESIS_SEED) {
    const [prov] = await conexion()
      .select({ id: provincia.id })
      .from(provincia)
      .where(
        sql`territorio_normalizar(${provincia.nombre}) = territorio_normalizar(${d.provincia})`
      )
      .limit(1);

    if (!prov) {
      throw new Error(
        `El seed de Diócesis nombra la Provincia «${d.provincia}», que no está en la base. Revisá PROVINCIAS_SEED.`
      );
    }

    const [row] = await conexion()
      .insert(diocesisLocalidad)
      .values({ nombre: d.nombre, provinciaId: prov.id, region: d.region })
      .onConflictDoNothing()
      .returning();

    if (row) creadas += 1;
  }

  return creadas;
}

// Executed directly: pnpm db:seed
if (process.argv[1]?.endsWith("territorio.ts")) {
  asegurarActorDeSistema()
    .then(seedTerritorio)
    .then(({ creadas, actualizadas, diocesis, actorId }) => {
      console.log(
        `Territorio: ${creadas} Provincias creadas, ${actualizadas} abreviaturas corregidas, ` +
          `${diocesis} Diócesis/Localidades creadas (como «${actorId}»).`
      );
      process.exit(0);
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
