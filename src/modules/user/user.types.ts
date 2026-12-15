import { z } from "zod";
import { roleEnum } from "@/db/schema/users";
import { llevaDiocesis } from "@/lib/permissions";
import type { Role } from "./user.schema";

export type { ActionResult } from "@/lib/action-result";

// ── CurrentUser ───────────────────────────────────────────────────────────────
// The Actor (ADR 0001).

export interface CurrentUser {
  id: string;
  role: Role;
  /** Set exactly for the rols that load records — ADR 0018. */
  diocesisLocalidadId: string | null;
  email: string;
  displayName?: string | null;
}

// ── DTOs ──────────────────────────────────────────────────────────────────────

export interface UserDTO {
  id: string;
  role: Role;
  /** From `neon_auth."user"`. Empty when the identity is gone — see below. */
  email: string;
  displayName: string | null;
  diocesisLocalidad: { id: string; nombre: string } | null;
  deBaja: boolean;
  /**
   * An application row with no identity: there is no foreign key into
   * `neon_auth` (ADR 0002), so a deletion in the Neon console leaves this behind.
   */
  sinIdentidad: boolean;
  createdById: string | null;
  createdAt: Date;
}

/** An identity the provider knows about that has no Usuario. */
export interface IdentidadHuerfanaDTO {
  id: string;
  email: string | null;
  displayName: string | null;
  createdAt: Date | null;
}

// ── Inputs ────────────────────────────────────────────────────────────────────
// No "create Usuario" input: Usuarios are created by accepting an invitation.

/**
 * A rol and its Diócesis/Localidad, chosen together (ADR 0018): required for a
 * loading rol, dropped for a configuring one.
 */
export function conDiocesisSegunRol<
  S extends z.ZodType<{ rol: Role; diocesisLocalidadId?: string }>,
>(esquema: S) {
  return esquema
    .refine((v) => !llevaDiocesis(v.rol) || v.diocesisLocalidadId !== undefined, {
      message: "Elegí la Diócesis/Localidad.",
      path: ["diocesisLocalidadId"],
    })
    .transform((v) => ({
      ...v,
      diocesisLocalidadId: llevaDiocesis(v.rol) ? v.diocesisLocalidadId : undefined,
    }));
}

export const rolSchema = z.enum(roleEnum.enumValues, { message: "Elegí un rol válido." });

export const actualizarUsuarioSchema = conDiocesisSegunRol(
  z.object({
    rol: rolSchema,
    diocesisLocalidadId: z.string().min(1).optional(),
  })
);

export type ActualizarUsuarioInput = z.input<typeof actualizarUsuarioSchema>;
