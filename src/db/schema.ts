// Drizzle schema entry point for drizzle-kit. Relative paths only: drizzle-kit
// runs in plain Node and cannot resolve @/ aliases. Order follows the import chain.
export * from "../modules/territorio/territorio.schema";
export * from "./schema/users";
export * from "../modules/misionero/misionero.schema";
// Upstream of asignacion and peregrina, which both point at it (ADR 0010).
export * from "../modules/misionero/matrimonio.schema";
export * from "../modules/peregrina/peregrina.schema";
export * from "../modules/asignacion/asignacion.schema";
export * from "../modules/invitacion/invitacion.schema";
export * from "../modules/cambio/cambio.schema";
