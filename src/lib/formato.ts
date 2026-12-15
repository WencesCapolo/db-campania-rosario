import type { AsignacionDTO } from "@/modules/asignacion/asignacion.types";

/** How dates, durations and attribution are worded, in one place. */

/**
 * Every day this app shows or reads is a day in Argentina, wherever the code
 * runs: 21:00 on the 26th there is already the 27th in UTC.
 */
export const ZONA_HORARIA = "America/Argentina/Buenos_Aires";

/**
 * Argentina has kept UTC−3 all year since 2009. A fixed offset is what turns a
 * typed day back into an instant without asking the machine where it is.
 */
const DESFASE_ARGENTINA = "-03:00";

export function fecha(d: Date): string {
  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "long",
    timeZone: ZONA_HORARIA,
  }).format(d);
}

export function fechaYHora(d: Date): string {
  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: ZONA_HORARIA,
  }).format(d);
}

/**
 * The day an instant falls on in Argentina, as `AAAA-MM-DD` — what an
 * `<input type="date">` expects, and what names a file or a cell.
 *
 * Never `toISOString()`, which answers in UTC: somebody would open a correction
 * dialog to fix a nota and save the date as a day later than it was.
 */
export function diaEnArgentina(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA_HORARIA }).format(d);
}

/**
 * Back again: midnight in Argentina, which is what somebody typing a date into a
 * form means by it — not midnight in London, and not midnight wherever the
 * server is. The two are a fixed point of each other.
 */
export function deCampoDeFecha(valor: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return null;
  const d = new Date(`${valor}T00:00:00${DESFASE_ARGENTINA}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function dias(n: number): string {
  if (n === 0) return "hoy mismo";
  return n === 1 ? "1 día" : `${n} días`;
}

export function nombreCompleto(p: { nombre: string; apellido: string }): string {
  return `${p.nombre} ${p.apellido}`;
}

/** Apellido first, because a list is scanned by surname and not read as prose. */
export function nombreEnLista(p: Persona): string {
  return `${p.apellido}, ${p.nombre}`;
}

type Persona = { nombre: string; apellido: string };

/**
 * A Tenedor's name: one Misionero, or a Matrimonio as one name (ADR 0010). A
 * shared surname collapses — `Pérez, Ana y Juan` — which is cosmetic only: the
 * sort key is spouse A's surname either way.
 */
export type TenedorConNombre =
  | { tipo: "persona"; persona: Persona }
  | { tipo: "matrimonio"; matrimonio: { misioneroA: Persona; misioneroB: Persona } };

export function nombreDeTenedor(t: TenedorConNombre): string {
  if (t.tipo === "persona") return nombreCompleto(t.persona);
  const { misioneroA: a, misioneroB: b } = t.matrimonio;
  return a.apellido === b.apellido
    ? `${a.nombre} y ${b.nombre} ${a.apellido}`
    : `${nombreCompleto(a)} y ${nombreCompleto(b)}`;
}

export function nombreDeTenedorEnLista(t: TenedorConNombre): string {
  if (t.tipo === "persona") return nombreEnLista(t.persona);
  const { misioneroA: a, misioneroB: b } = t.matrimonio;
  return a.apellido === b.apellido
    ? `${a.apellido}, ${a.nombre} y ${b.nombre}`
    : `${nombreEnLista(a)} y ${nombreEnLista(b)}`;
}

/** An account, never a person (ADR 0022): there is no name in RegistroDTO to render. */
export function registro(a: AsignacionDTO): string {
  if (!a.cerradaPor) return "Entrega registrada en la plataforma.";
  return "Entrega y devolución registradas en la plataforma.";
}
