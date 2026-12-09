import type { Role } from "@/db/schema/users";

/**
 * Readable Spanish labels for each role.
 */
export const ROLE_LABELS: Record<Role, string> = {
    admin: "Administrador",
    asesor_nacional: "Asesor Nacional",
    responsable_diocesano: "Responsable Diocesano",
    dirigente_joven: "Dirigente Joven",
};
/**
 * The rols that load records carry one Diócesis/Localidad, and read and write
 * only that one (ADR 0018). The two that configure carry none: they are the
 * country. Here rather than beside the enum so a client form can ask too; the
 * `users_diocesis_segun_rol` check holds the same pairing in the database.
 */
export function llevaDiocesis(rol: Role): boolean {
    return rol === "responsable_diocesano" || rol === "dirigente_joven";
}
