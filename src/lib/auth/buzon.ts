/**
 * El Buzón en la dirección: `?buzon=`. Un Enlace de invitación es la pantalla de
 * entrar con el Buzón ya escrito: sin token, no da acceso y no vence. Quien
 * escribe el parámetro y quien lo lee viven juntos para coincidir en nombre y
 * codificación.
 */

/** El nombre del parámetro, escrito una sola vez. */
export const PARAMETRO_BUZON = "buzon";

/**
 * La ruta de la pantalla de entrar: la misma que el `basePath` de
 * `NeonAuthUIProvider`, o cada enlace que dibuja el paquete da 404.
 */
export const RUTA_DE_ENTRAR = "/auth/sign-in";

/**
 * El Enlace de invitación: absoluto cuando se sabe el origen, porque se manda por
 * WhatsApp; relativo en el primer render del servidor, que no lo sabe. `URL`
 * codifica el `+` y el `#` que un correo puede llevar.
 */
export function enlaceDeInvitacion(
  origen: string | null,
  buzon: string,
): string {
  // La base descartable existe sólo para que `URL` haga la codificación; cuando no
  // hay origen se le quita entera y queda la ruta con su parámetro.
  const base = origen ?? "https://origen.invalido";
  const url = new URL(RUTA_DE_ENTRAR, base);
  url.searchParams.set(PARAMETRO_BUZON, buzon);
  return origen ? url.toString() : `${url.pathname}${url.search}`;
}

/**
 * A dónde vuelve la persona tras abrir el enlace, absoluto: una ruta relativa la
 * resolvería el servidor de auth, en el dominio de Neon.
 */
export function destinoAbsoluto(origen: string, ruta: string): string {
  return new URL(ruta, origen).toString();
}

/**
 * El Buzón que trae la dirección, o cadena vacía (es el valor inicial de un campo
 * controlado). No valida: de eso se ocupan el Zod del campo y `aceptarSiHayPendiente`.
 */
export function leerBuzon(
  parametros: URLSearchParams | { get(clave: string): string | null } | null,
): string {
  return parametros?.get(PARAMETRO_BUZON)?.trim().toLowerCase() ?? "";
}
