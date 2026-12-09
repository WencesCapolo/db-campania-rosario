import { conexion } from "@/db/unidad-de-trabajo";
import { users } from "@/db/schema/users";
import { identidades, identidadIdComoTexto } from "@/db/schema/neon-auth";
import { diocesisLocalidad } from "@/modules/territorio/territorio.schema";
import { and, asc, eq, inArray, isNull, isNotNull, sql } from "drizzle-orm";
import type { User, NewUser } from "./user.schema";

/**
 * A Usuario as the management screen needs it: the application row and the
 * identity Neon Auth holds for it.
 *
 * `identidad` is null when the application row has no matching identity — an
 * orphan, which ADR 0002 says the screen must surface rather than hide.
 */
export interface UsuarioConIdentidad {
  usuario: User;
  identidad: { email: string | null; name: string | null } | null;
  diocesis: { id: string; nombre: string } | null;
}

/** Emails are compared case-insensitively; Neon Auth does not normalise them. */
const emailNormalizado = sql<string>`lower(trim(${identidades.email}))`;

function conIdentidad() {
  return conexion()
    .select({
      usuario: users,
      identidad: { email: identidades.email, name: identidades.name },
      diocesis: { id: diocesisLocalidad.id, nombre: diocesisLocalidad.nombre },
    })
    .from(users)
    .leftJoin(identidades, eq(identidadIdComoTexto, users.id))
    .leftJoin(diocesisLocalidad, eq(diocesisLocalidad.id, users.diocesisLocalidadId));
}

/**
 * UserRepository
 *
 * Responsibility: raw database access for the `users` table, plus the read-only
 * join onto Neon Auth's synced identities. No business logic, no permission
 * checks. Excludes rows given de baja unless asked otherwise.
 */
export class UserRepository {
  static async findById(id: string): Promise<User | undefined> {
    const [row] = await conexion()
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    return row;
  }

  static async getById(id: string): Promise<User> {
    const row = await UserRepository.findById(id);
    if (!row) throw new Error(`User not found: ${id}`);
    return row;
  }

  /**
   * Which of these normalised emails already have an application row, found
   * through the identity table.
   *
   * There is no email column on `users` — the email lives in `neon_auth`, which
   * Neon owns (ADR 0002), and duplicating it here would give us two answers to
   * the same question. Used to refuse inviting somebody who already has access.
   */
  static async findEmailsConUsuario(emails: string[]): Promise<string[]> {
    if (emails.length === 0) return [];
    const rows = await conexion()
      .select({ email: emailNormalizado })
      .from(users)
      .innerJoin(identidades, eq(identidadIdComoTexto, users.id))
      .where(inArray(emailNormalizado, emails));
    return rows.map((r) => r.email);
  }

  /** One Usuario with their identity, excluding a baja unless asked for. */
  static async findConIdentidadById(
    id: string,
    opts: { incluirBajas?: boolean } = {}
  ): Promise<UsuarioConIdentidad | undefined> {
    const [row] = await conIdentidad()
      .where(
        and(
          eq(users.id, id),
          opts.incluirBajas ? undefined : isNull(users.bajaAt)
        )
      )
      .limit(1);
    return row;
  }

  static async findAllConIdentidad(
    opts: { incluirBajas?: boolean } = {}
  ): Promise<UsuarioConIdentidad[]> {
    return conIdentidad()
      .where(opts.incluirBajas ? undefined : isNull(users.bajaAt))
      .orderBy(asc(users.role), asc(users.createdAt));
  }

  /**
   * Identities Neon Auth knows about that have no application row — user story
   * 17. A half-finished provisioning, or somebody who signed in and was refused.
   *
   * There used to be an `is null deleted_at` here, guarding against identities
   * Neon had marked deleted. Better Auth has no such column: deleting an
   * identity removes the row, so a deleted one cannot appear in this result and
   * needs no filtering out.
   */
  static async findIdentidadesSinUsuario(): Promise<
    { id: string; email: string | null; name: string | null; createdAt: Date | null }[]
  > {
    return conexion()
      .select({
        id: identidadIdComoTexto,
        email: identidades.email,
        name: identidades.name,
        createdAt: identidades.createdAt,
      })
      .from(identidades)
      .leftJoin(users, eq(users.id, identidadIdComoTexto))
      .where(isNull(users.id))
      .orderBy(asc(identidades.createdAt));
  }

  /**
   * Upsert — called when an invitation is accepted at first sign-in.
   * If the row already exists we leave it exactly as it is, rol included.
   */
  static async upsert(data: NewUser): Promise<User> {
    const [row] = await conexion()
      .insert(users)
      .values(data)
      .onConflictDoNothing({ target: users.id })
      .returning();
    // If onConflictDoNothing fired, row is undefined — fetch the existing one
    return row ?? UserRepository.getById(data.id);
  }

  static async update(
    id: string,
    data: Partial<Pick<User, "role" | "diocesisLocalidadId" | "bajaAt">>
  ): Promise<User | undefined> {
    const [row] = await conexion()
      .update(users)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    return row;
  }

  /**
   * Soft delete. There is no hard delete: every Peregrina and Misionero carries
   * `createdById` as a foreign key, and an Asignación history that stops
   * resolving to a name is worse than a row nobody uses.
   */
  static async darDeBaja(id: string): Promise<User | undefined> {
    const [row] = await conexion()
      .update(users)
      .set({ bajaAt: new Date(), updatedAt: new Date() })
      .where(and(eq(users.id, id), isNull(users.bajaAt)))
      .returning();
    return row;
  }

  static async reactivar(id: string): Promise<User | undefined> {
    const [row] = await conexion()
      .update(users)
      .set({ bajaAt: null, updatedAt: new Date() })
      .where(and(eq(users.id, id), isNotNull(users.bajaAt)))
      .returning();
    return row;
  }
}
