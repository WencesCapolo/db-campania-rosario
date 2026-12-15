/**
 * The refusal for a baja while images are still in charge: names every Código
 * still out, so the message is a next step.
 */
export function mensajeDeBajaConPendientes(
  sujeto: string,
  pendientes: { peregrinaIdentificacion: string }[]
): string {
  const identificaciones = pendientes.map((p) => p.peregrinaIdentificacion).join(", ");
  const cuantas =
    pendientes.length === 1
      ? `la Peregrina ${identificaciones}`
      : `${pendientes.length} Peregrinas a cargo: ${identificaciones}`;
  return (
    `No se puede dar de baja ${sujeto}: todavía tiene ${cuantas}. ` +
    "Registrá primero que fue devuelta o que pasó a otro Misionero."
  );
}
