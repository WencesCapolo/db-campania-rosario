import Link from "next/link";
import {
  getMisionerosFiltradosAction,
  getMisionerosPaginadosAction,
} from "@/modules/misionero/misionero.router";
import {
  getTenedoresConPeregrinaAction,
  getTenedoresSinPeregrinaAction,
  getTenenciasDeTenedoresAction,
} from "@/modules/asignacion/asignacion.router";
import { getPeregrinasDisponiblesAction } from "@/modules/peregrina/peregrina.router";
import { CENTRO_LABELS } from "@/modules/misionero/misionero.types";
import {
  valorDeTenedor,
  type TenedorDTO,
} from "@/modules/misionero/matrimonio.types";
import type { TenenciaDeTenedorDTO } from "@/modules/asignacion/asignacion.types";
import { BotonEnlace } from "@/components/Boton";
import Insignia from "@/components/Insignia";
import Paginador from "@/components/Paginador";
import Volver from "@/components/Volver";
import { Vacio } from "@/components/EstadosAsincronicos";
import {
  CLAVE_DE_PAGINA,
  armarPagina,
  cantidadDePaginas,
  paginaDesdeParams,
  paginaExistente,
  rango,
  type Pagina,
} from "@/lib/paginacion";
import { nombreDeTenedorEnLista } from "@/lib/formato";
import FiltrosDeMisionero from "./FiltrosDeMisionero";
import CrearMisioneroForm from "./CrearMisioneroForm";
import AltaPlegable from "./AltaPlegable";
import PlanillaDeExcel from "@/modules/planilla/PlanillaDeExcel";

/**
 * Misioneros: el alta plegada en el encabezado y la tabla de Tenedores debajo.
 * Un matrimonio es una fila y lleva a su propia ficha (ADR 0010). La lectura no va
 * en un try: una negativa es de `error.tsx`, y `Vacio` sólo dice que no hay nada.
 */

/** `?imagen=con|sin`; cualquier otro valor es un dedazo y se listan todos. */
type FiltroDeTenencia = "con" | "sin";

const esTenencia = (valor?: string): valor is FiltroDeTenencia =>
  valor === "con" || valor === "sin";

/** El id de la fila, que es el del Tenedor y no el de una persona adentro. */
function idDeFila(fila: TenedorDTO): string {
  return fila.tipo === "persona" ? fila.persona.id : fila.matrimonio.id;
}

/** Lo que la fila muestra además del nombre; el territorio de un matrimonio es el del cónyuge A (ADR 0010). */
function datosDeLaFila(fila: TenedorDTO) {
  if (fila.tipo === "persona") {
    const p = fila.persona;
    return {
      diocesisLocalidad: p.diocesisLocalidad.nombre,
      provincia: p.provincia,
      telefono: p.telefono,
      telefonos: telefonosDe([p]),
      centroTipo: p.centroTipo,
      centroNombre: p.centroNombre,
      deBaja: p.deBaja,
    };
  }

  const m = fila.matrimonio;
  return {
    diocesisLocalidad: m.misioneroA.diocesisLocalidad.nombre,
    provincia: m.misioneroA.provincia,
    telefonos: telefonosDe([m.misioneroA, m.misioneroB]),
    centroTipo: m.centroTipo,
    centroNombre: m.centroNombre,
    deBaja: m.deBaja,
  };
}

/** Los teléfonos de la fila; cuando hay más de uno, cada número dice de quién es. */
function telefonosDe(
  personas: { nombre: string; telefono: string | null }[],
): { deQuien: string; numero: string }[] {
  const conNumero = personas.filter((p) => p.telefono);
  return conNumero.map((p) => ({
    deQuien: conNumero.length > 1 ? p.nombre : "",
    // Filtrado arriba: acá ya no puede ser null.
    numero: p.telefono ?? "",
  }));
}

/**
 * La clave de la fila para el filtro de tenencia. `valorDeTenedor` y no el id
 * pelado: los ids de persona y de matrimonio viven en espacios distintos.
 */
function claveDeFila(fila: TenedorDTO): string {
  return valorDeTenedor({ tipo: fila.tipo, id: idDeFila(fila) });
}

const CELDA = "px-4 py-3 align-middle";

const ENCABEZADO_DE_COLUMNA = `${CELDA} font-semibold text-tinta`;

export const dynamic = "force-dynamic";

export default async function MisioneroPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; imagen?: string; pagina?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const tenencia = esTenencia(params.imagen) ? params.imagen : null;
  const paginaPedida = paginaDesdeParams(params);
  const filtros = q ? { q } : {};

  /*
   * With the tenencia filter the page is the intersection of two reads, fetched in
   * full and sliced here: the tenencia read ignores the image's territory, so it is
   * not a filter on the misionero query. The real fix is a join in
   * `AsignacionRepository`; the import chain keeps it out of `MisioneroRepository`.
   */
  const encontrados = tenencia
    ? await getMisionerosFiltradosAction(filtros)
    : null;

  const porTenencia = tenencia
    ? tenencia === "sin"
      ? await getTenedoresSinPeregrinaAction()
      : await getTenedoresConPeregrinaAction()
    : null;

  const clavesConTenencia = porTenencia
    ? new Set(
        porTenencia.map((t) => valorDeTenedor({ tipo: t.tipo, id: t.id })),
      )
    : null;

  const pagina =
    encontrados && clavesConTenencia
      ? enMemoria(
          encontrados.filter((t) => clavesConTenencia.has(claveDeFila(t))),
          paginaPedida,
        )
      : await getMisionerosPaginadosAction(filtros, paginaPedida);

  const filas = pagina.filas;
  const filtrado = Boolean(q || tenencia);

  // Las imágenes libres, para el alta de arriba.
  const disponibles = await getPeregrinasDisponiblesAction();

  // Una consulta para las filas de esta página, no una por fila.
  const tenencias = filas.length
    ? await getTenenciasDeTenedoresAction(
        filas.map((f) => ({ tipo: f.tipo, id: idDeFila(f) })),
      )
    : [];
  const tenenciaDe = new Map(
    tenencias.map((t) => [valorDeTenedor(t.tenedor), t]),
  );

  const hrefDePagina = (n: number) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (tenencia) query.set("imagen", tenencia);
    query.set(CLAVE_DE_PAGINA, String(n));
    return `/misionero?${query.toString()}`;
  };

  const consultaDePlanilla = new URLSearchParams();
  if (q) consultaDePlanilla.set("q", q);
  if (tenencia) consultaDePlanilla.set("imagen", tenencia);

  return (
    <div className="flex-1 bg-lienzo px-5 py-6">
      <main className="mx-auto w-full max-w-4xl space-y-6">
        <Volver href="/dashboard">Volver a Inicio</Volver>

        <div className="overflow-hidden rounded-marco border-2 border-borde-suave bg-papel">
          <AltaPlegable
            planilla={
              // ADR 0017: la lista que baja lleva los filtros de esta pantalla.
              <PlanillaDeExcel
                pantalla="misionero"
                consultaDeFiltros={consultaDePlanilla.toString()}
                total={pagina.total}
                filtrado={filtrado}
              />
            }
            bajada="Una persona de la Campaña, o un matrimonio: no entra al sistema ni tiene contraseña, es quien puede tener una imagen a cargo. Se carga acá mismo y aparece en la tabla de abajo."
            encabezado={
              <div>
                <p className="text-xs font-semibold tracking-[0.22em] text-oro-tinta uppercase sm:text-sm">
                  Campaña del Rosario
                </p>

                <h1 className="mt-3 font-stretch-condensed text-4xl leading-tight font-bold text-azul sm:text-5xl">
                  Misioneros
                </h1>

                {/* Decoración: #ac954f da 2.9:1 y no lleva nada encima. */}
                <hr className="mx-auto mt-6 w-16 border-t-4 border-oro sm:mx-0" />
              </div>
            }
          >
            <CrearMisioneroForm enListado disponibles={disponibles} />
          </AltaPlegable>
        </div>

        <div className="overflow-hidden rounded-marco border-2 border-borde-suave bg-papel">
          <div className="border-b-2 border-borde-suave bg-lienzo px-5 py-4 sm:px-6">
            <h2 className="font-stretch-condensed text-2xl leading-tight font-bold text-azul">
              Las personas
            </h2>
            <p className="mt-1 text-base text-tinta-suave" aria-live="polite">
              {/* «Personas y matrimonios»: un matrimonio es una fila, y el
                  número tiene que cerrar con las filas de abajo. */}
              {pagina.total === 1
                ? "1 persona o matrimonio"
                : `${pagina.total} personas y matrimonios`}
              {filtrado ? " con esos filtros" : " en total"}
            </p>
          </div>

          <div className="border-b-2 border-borde-suave px-5 py-4 sm:px-6">
            <FiltrosDeMisionero q={q} tenencia={tenencia} />
          </div>

          {filas.length === 0 ? (
            <div className="px-5 py-6 sm:px-6">
              {filtrado ? (
                <Vacio
                  titulo="Nadie coincide"
                  mensaje="Probá con parte del apellido, o limpiá los filtros para ver a todos."
                />
              ) : (
                <Vacio
                  titulo="Todavía no hay Misioneros cargados"
                  mensaje="Cargá la primera persona con el formulario de arriba: después vas a poder entregarle una imagen."
                />
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-base">
                <thead>
                  <tr className="border-b-2 border-borde-suave">
                    <th scope="col" className={ENCABEZADO_DE_COLUMNA}>
                      Nombre
                    </th>
                    <th scope="col" className={ENCABEZADO_DE_COLUMNA}>
                      ¿Tiene imagen?
                    </th>
                    <th scope="col" className={ENCABEZADO_DE_COLUMNA}>
                      Diócesis/Localidad
                    </th>
                    <th scope="col" className={ENCABEZADO_DE_COLUMNA}>
                      Teléfono
                    </th>
                    <th scope="col" className={ENCABEZADO_DE_COLUMNA}>
                      Centro
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {filas.map((fila) => {
                    const id = idDeFila(fila);
                    const casa = datosDeLaFila(fila);

                    return (
                      <tr
                        key={id}
                        className="border-b border-borde-suave last:border-b-0 hover:bg-lienzo"
                      >
                        <th scope="row" className={`${CELDA} font-normal`}>
                          <Link
                            href={
                              fila.tipo === "persona"
                                ? `/misionero/${id}`
                                : `/matrimonio/${id}`
                            }
                            className="text-lg font-bold text-azul"
                          >
                            {nombreDeTenedorEnLista(fila)}
                          </Link>

                          {fila.tipo === "matrimonio" && (
                            <span className="mt-2 block">
                              <Insignia>Matrimonio</Insignia>
                            </span>
                          )}

                          {casa.deBaja && (
                            <span className="mt-1 block text-sm text-tinta-suave">
                              {fila.tipo === "matrimonio"
                                ? "matrimonio dado de baja"
                                : "dado de baja"}
                            </span>
                          )}
                        </th>

                        <td className={CELDA}>
                          <Tenencia
                            tenencia={tenenciaDe.get(claveDeFila(fila))}
                          />
                        </td>

                        <td className={`${CELDA} text-tinta`}>
                          {casa.diocesisLocalidad}
                          <span className="block text-sm text-tinta-suave">
                            {casa.provincia}
                          </span>
                        </td>

                        <td className={`${CELDA} whitespace-nowrap text-tinta`}>
                          {casa.telefonos.length === 0 ? (
                            <span className="text-tinta-suave">
                              Sin teléfono
                            </span>
                          ) : (
                            /* Un link `tel:` porque esta columna existe para
                               llamar: en un teléfono llamar es tocarlo, y en una
                               computadora sigue siendo texto que se puede copiar.
                               Un matrimonio puede tener dos, y entonces cada uno
                               dice de quién es. */
                            <span className="flex flex-col gap-1">
                              {casa.telefonos.map((t) => (
                                <span key={t.numero}>
                                  <a
                                    href={`tel:${t.numero}`}
                                    className="text-accion"
                                  >
                                    {t.numero}
                                  </a>
                                  {t.deQuien && (
                                    <span className="block text-sm text-tinta-suave">
                                      {t.deQuien}
                                    </span>
                                  )}
                                </span>
                              ))}
                            </span>
                          )}
                        </td>

                        <td className={`${CELDA} text-tinta`}>
                          {casa.centroTipo || casa.centroNombre ? (
                            <>
                              {casa.centroTipo &&
                                CENTRO_LABELS[casa.centroTipo]}
                              {casa.centroNombre && (
                                <span className="block text-sm text-tinta-suave">
                                  {casa.centroNombre}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-tinta-suave">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <Paginador
          pagina={pagina.pagina}
          paginas={pagina.paginas}
          total={pagina.total}
          porPagina={pagina.porPagina}
          unidad="personas y matrimonios"
          href={hrefDePagina}
        />

        <BotonEnlace href="/asignacion/new" tono="secundario">
          Entregar una imagen
        </BotonEnlace>
      </main>
    </div>
  );
}

/**
 * Qué imágenes tiene esta persona, aunque alguna se haya movido a otra Diócesis:
 * sigue en esa casa, y eso dice que la persona no está libre.
 */
function Tenencia({ tenencia }: { tenencia?: TenenciaDeTenedorDTO }) {
  const propias = tenencia?.peregrinas ?? [];

  if (propias.length === 0) {
    return <span className="text-tinta-suave">Ninguna</span>;
  }

  return (
    <span className="flex flex-col gap-1">
      {propias.map((p) => (
        <Link
          key={p.id}
          href={`/peregrina/${p.id}`}
          className="font-mono font-bold whitespace-nowrap text-azul"
        >
          {p.identificacion}
        </Link>
      ))}
    </span>
  );
}

/** A page cut out of the tenencia intersection, shaped like the service's. */
function enMemoria(
  filas: TenedorDTO[],
  paginaPedida: number,
): Pagina<TenedorDTO> {
  const actual = paginaExistente(paginaPedida, cantidadDePaginas(filas.length));
  const { limit, offset } = rango(actual);
  return armarPagina(filas.slice(offset, offset + limit), filas.length, actual);
}
