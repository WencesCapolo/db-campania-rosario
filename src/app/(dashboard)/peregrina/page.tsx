import Image from "next/image";
import Link from "next/link";
import { getPeregrinasPaginadasAction } from "@/modules/peregrina/peregrina.router";
import { getDiocesisLocalidadesAction } from "@/modules/territorio/territorio.router";
import {
  MODALIDAD_LABELS,
  TIPO_LABELS,
  comoQueryString,
  filtrosDesdeParams,
  hayFiltros,
} from "@/modules/peregrina/peregrina.types";
import { CLAVE_DE_PAGINA, paginaDesdeParams } from "@/lib/paginacion";
import Paginador from "@/components/Paginador";
import EstadoDePeregrina from "@/modules/peregrina/EstadoDePeregrina";
import { Vacio } from "@/components/EstadosAsincronicos";
import { nombreDeTenedor } from "@/lib/formato";
import FiltrosDeInventario from "@/modules/peregrina/FiltrosDeInventario";
import Volver from "@/components/Volver";
import AltaRapida from "./AltaRapida";
import SeccionDeAlta from "./SeccionDeAlta";
import PlanillaDeExcel from "@/modules/planilla/PlanillaDeExcel";

/**
 * Peregrinas: el alta y la tabla con sus filtros. Los filtros son el mismo
 * predicado que el tablero, así que una cifra lleva exactamente a sus filas. La
 * lectura no va en un try: una negativa es de `error.tsx`, y `Vacio` sólo dice que
 * no hay nada.
 */

const CELDA = "px-4 py-3 align-middle";

export const dynamic = "force-dynamic";

export default async function PeregrinaListaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filtros = filtrosDesdeParams(params);
  const paginaPedida = paginaDesdeParams(params);

  // El selector de territorio de los filtros es para todos: cada rol ve el país.
  const territorios = (await getDiocesisLocalidadesAction()).map((d) => ({
    id: d.id,
    nombre: d.nombre,
  }));

  const pagina = await getPeregrinasPaginadasAction(filtros, paginaPedida);
  const peregrinas = pagina.filas;
  const filtrado = hayFiltros(filtros);

  // Se arma acá y no en el paginador, que si no tendría que conocer cada filtro.
  const hrefDePagina = (n: number) => {
    const query = new URLSearchParams(comoQueryString(filtros));
    query.set(CLAVE_DE_PAGINA, String(n));
    return `/peregrina?${query.toString()}`;
  };

  return (
    <div className="flex-1 bg-lienzo px-5 py-6">
      <main className="mx-auto w-full max-w-4xl space-y-6">
        <Volver href="/dashboard">Volver a Inicio</Volver>

        <div className="overflow-hidden rounded-marco border-2 border-borde-suave bg-papel">
          <header className="flex flex-col items-center gap-6 border-b-2 border-borde-suave bg-lienzo px-5 pt-8 pb-6 text-center sm:flex-row sm:justify-between sm:px-6 sm:text-left">
            <div>
              <p className="text-xs font-semibold tracking-[0.22em] text-oro-tinta uppercase sm:text-sm">
                Campaña del Rosario
              </p>

              <h1 className="mt-3 font-stretch-condensed text-4xl leading-tight font-bold text-azul sm:text-5xl">
                Imágenes Peregrina
              </h1>

              {/* Decoración: #ac954f da 2.9:1 y no lleva nada encima. */}
              <hr className="mx-auto mt-6 w-16 border-t-4 border-oro sm:mx-0" />
            </div>

            {/* La Peregrina en su capilla: identidad y no dato, así que va
                oculta al lector de pantalla. */}
            <div className="flex shrink-0 flex-col items-center gap-4 sm:items-end">
              <Image
                src="/peregrina.webp"
                alt=""
                width={640}
                height={640}
                priority
                aria-hidden
                className="h-28 w-28 shrink-0 sm:h-32 sm:w-32"
              />
              {/* ADR 0017: la lista que baja lleva los filtros de esta pantalla. */}
              <PlanillaDeExcel
                pantalla="peregrina"
                consultaDeFiltros={comoQueryString(filtros)}
                total={pagina.total}
                filtrado={filtrado}
              />
            </div>
          </header>

          {/* Dos altas plegables, una por rotulación (ADR 0012). */}
          <SeccionDeAlta
            titulo="Registrar una imagen nueva"
            bajada="Con el formato de la Campaña: escribí su número, o el sistema le da el siguiente."
          >
            <AltaRapida rotulacion="nueva" />
          </SeccionDeAlta>
          <SeccionDeAlta
            titulo="Registrar una imagen vieja"
            bajada="Ya tiene una numeración escrita de antes del formato de la Campaña."
          >
            <AltaRapida rotulacion="vieja" />
          </SeccionDeAlta>
          {/* Va relleno y último, como iba en Inicio: es lo único de acá que
              cambia quién tiene una imagen. */}
          <Link
            href="/asignacion/new"
            className="flex min-h-24 items-center gap-5 bg-azul px-5 py-5 no-underline hover:bg-azul-noche sm:px-6"
          >
            <span className="flex flex-1 flex-col gap-1">
              <span className="font-stretch-condensed text-2xl leading-tight font-bold text-white">
                Registrar cambio del portador de una imagen
              </span>
              <span className="text-base leading-snug text-white">
                Una imagen pasó a otras manos.
              </span>
            </span>
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-6 w-6 shrink-0 text-white"
            >
              <path d="m9 5 7 7-7 7" />
            </svg>
          </Link>
        </div>

        <div className="overflow-hidden rounded-marco border-2 border-borde-suave bg-papel">
          <div className="border-b-2 border-borde-suave bg-lienzo px-5 py-4 sm:px-6">
            <h2 className="font-stretch-condensed text-2xl leading-tight font-bold text-azul">
              Las imágenes
            </h2>
            <p className="mt-1 text-base text-tinta-suave" aria-live="polite">
              {/* El total del agregado, no las filas de esta página. */}
              {pagina.total === 1 ? "1 imagen" : `${pagina.total} imágenes`}
              {filtrado ? " con esos filtros" : " en total"}
            </p>

            <div className="mt-4">
              <FiltrosDeInventario
                filtros={filtros}
                destino="/peregrina"
                territorios={territorios}
                enLaTabla
              />
            </div>
          </div>

          {peregrinas.length === 0 ? (
            <div className="px-5 py-6 sm:px-6">
              {filtrado ? (
                <Vacio
                  titulo="Ninguna imagen coincide"
                  mensaje="Probá con menos filtros, o revisá el Código: se escribe como «CBA JOV 00001»."
                />
              ) : (
                <Vacio
                  titulo="Todavía no hay imágenes cargadas"
                  mensaje="Cargá la primera con el formulario de arriba: el Código se genera solo, para que puedas anotarlo en la imagen."
                />
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-base">
                <thead>
                  <tr className="border-b-2 border-borde-suave">
                    <th
                      scope="col"
                      className={`${CELDA} font-semibold text-tinta`}
                    >
                      Código
                    </th>
                    <th
                      scope="col"
                      className={`${CELDA} font-semibold text-tinta`}
                    >
                      Estado
                    </th>
                    <th
                      scope="col"
                      className={`${CELDA} font-semibold text-tinta`}
                    >
                      ¿Quién la tiene?
                    </th>
                    <th
                      scope="col"
                      className={`${CELDA} font-semibold text-tinta`}
                    >
                      Modalidad
                    </th>
                    <th
                      scope="col"
                      className={`${CELDA} font-semibold text-tinta`}
                    >
                      Diócesis/Localidad
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {peregrinas.map((p) => (
                    <tr
                      key={p.id}
                      className="border-b border-borde-suave last:border-b-0 hover:bg-lienzo"
                    >
                      <th scope="row" className={`${CELDA} font-normal`}>
                        <Link
                          href={`/peregrina/${p.id}`}
                          className="font-mono text-lg font-bold whitespace-nowrap text-azul"
                        >
                          {p.identificacion}
                        </Link>
                      </th>

                      <td className={CELDA}>
                        <EstadoDePeregrina estado={p.estado} />
                      </td>

                      <td className={`${CELDA} text-tinta`}>
                        {/* Un matrimonio es un Tenedor (ADR 0010); la palabra va
                            debajo porque la «y» sola se pasa por alto. */}
                        {p.tenenciaActual ? (
                          <>
                            {nombreDeTenedor(p.tenenciaActual)}
                            {p.tenenciaActual.tipo === "matrimonio" && (
                              <span className="mt-1 block text-sm text-tinta-suave">
                                Matrimonio
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-tinta-suave">Nadie</span>
                        )}
                      </td>

                      <td className={`${CELDA} whitespace-nowrap text-tinta`}>
                        {MODALIDAD_LABELS[p.modalidad]}
                        <span className="block text-sm text-tinta-suave">
                          {TIPO_LABELS[p.tipo]}
                        </span>
                      </td>

                      <td className={`${CELDA} text-tinta`}>
                        {p.diocesisLocalidad.nombre}
                      </td>
                    </tr>
                  ))}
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
          unidad="imágenes"
          href={hrefDePagina}
        />
      </main>
    </div>
  );
}
