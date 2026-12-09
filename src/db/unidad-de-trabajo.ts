import { AsyncLocalStorage } from "node:async_hooks";
import { sql } from "drizzle-orm";
import { db, type Transaccion } from "@/db";

const enCurso = new AsyncLocalStorage<Transaccion>();

/**
 * What a repository runs its SQL on: the unit of work in progress, so a read
 * inside a write sees what that write already did, or the pool outside one.
 */
export function conexion(): typeof db | Transaccion {
  return enCurso.getStore() ?? db;
}

/**
 * Runs a write as one transaction signed by its Usuario — ADR 0020. Every
 * audited table has a trigger that copies the signature into `cambio`, so a
 * write that skips this lands there without a Usuario. A nested call joins the
 * one already open.
 */
export async function enNombreDe<T>(
  actor: { id: string },
  trabajo: () => Promise<T>,
): Promise<T> {
  if (enCurso.getStore()) return trabajo();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.usuario_id', ${actor.id}, true)`);
    return enCurso.run(tx, trabajo);
  });
}
