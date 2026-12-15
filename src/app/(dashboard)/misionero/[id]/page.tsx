import { oNoEncontrado } from "@/lib/no-encontrado";
import Link from "next/link";
import {
  getMatrimonioActivoDeMisioneroAction,
  getMisioneroByIdAction,
} from "@/modules/misionero/misionero.router";
import { CENTRO_LABELS } from "@/modules/misionero/misionero.types";
import { getHistorialDeMisioneroAction } from "@/modules/asignacion/asignacion.router";
import { getPeregrinasParaEntregarAction } from "@/modules/peregrina/peregrina.router";
import EntregarImagen from "@/modules/asignacion/EntregarImagen";
import Tarjeta from "@/components/Tarjeta";
import Insignia from "@/components/Insignia";
import { BotonEnlace } from "@/components/Boton";
import { Vacio } from "@/components/EstadosAsincronicos";
import { dias, fecha, nombreCompleto, registro } from "@/lib/formato";
import DatosDeContacto from "@/modules/misionero/DatosDeContacto";
import BajaDeMisionero from "./BajaDeMisionero";
import { EditarMisionero } from "./EditarMisioneroForm";

/**
 * Un Misionero: lo que tiene ahora, y debajo lo que tuvo. Uno dado de baja se sigue
 * mostrando, porque la historia tiene que seguir resolviendo. Las lecturas no van
 * en un try: una negativa es del error boundary de (dashboard).
 */

export const dynamic = "force-dynamic";

export default async function MisioneroPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [misionero, historial, matrimonioId] = await oNoEncontrado(
    Promise.all([
      getMisioneroByIdAction(id),
      getHistorialDeMisioneroAction(id),
      getMatrimonioActivoDeMisioneroAction(id),
    ]),
  );

  const abiertas = historial.filter((a) => a.abierta);
  const cerradas = historial.filter((a) => !a.abierta).reverse();

  // Las imágenes para el diálogo de entrega, sólo cuando se lo ofrece. Una
  // persona casada no recibe una sola: la recibe la casa, desde la ficha del
  // matrimonio (ADR 0010).
  const puedeRecibir =
    abiertas.length === 0 && !misionero.deBaja && matrimonioId === null;
  const peregrinas = puedeRecibir ? await getPeregrinasParaEntregarAction() : [];

  const resumenes = Object.entries(misionero.resumenesAnuales).sort(
    ([a], [b]) => Number(b) - Number(a),
  );

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-5 py-6">
      <header className="space-y-3">
        <h1 className="text-3xl font-bold text-tinta">
          {nombreCompleto(misionero)}
        </h1>

        {misionero.deBaja && (
          <Insignia tono="neutro">Dado de baja de la Campaña</Insignia>
        )}

        <p className="text-base text-tinta-suave">
          {misionero.diocesisLocalidad.nombre}, {misionero.provincia}
          {misionero.centroNombre && (
            <>
              {" · "}
              {misionero.centroTipo
                ? `${CENTRO_LABELS[misionero.centroTipo]}: `
                : ""}
              {misionero.centroNombre}
            </>
          )}
        </p>

        <DatosDeContacto misionero={misionero} />

        <div className="flex flex-col gap-3 sm:flex-row">
          <EditarMisionero misionero={misionero} casado={matrimonioId !== null} />
          {/* Una persona casada tiene la imagen a nombre de la pareja, y el
              territorio y el Centro son de la casa: todo eso vive allá. */}
          {matrimonioId && (
            <BotonEnlace tono="secundario" href={`/matrimonio/${matrimonioId}`}>
              Ver el matrimonio
            </BotonEnlace>
          )}
        </div>
      </header>

      <Tarjeta titulo="¿Qué tiene ahora?">
        {abiertas.length === 0 ? (
          <div className="space-y-4">
            <p className="text-base leading-relaxed text-tinta-suave">
              No tiene ninguna imagen a cargo.
            </p>
            {puedeRecibir && (
              <EntregarImagen
                tenedor={{ tipo: "persona", id: misionero.id }}
                nombre={nombreCompleto(misionero)}
                diocesisLocalidadId={misionero.diocesisLocalidad.id}
                peregrinas={peregrinas}
              />
            )}
            {matrimonioId && !misionero.deBaja && (
              <p className="text-base leading-relaxed text-tinta-suave">
                Es parte de un matrimonio: la imagen se les entrega a los dos,
                desde la ficha del matrimonio.
              </p>
            )}
          </div>
        ) : (
          <ul className="space-y-3">
            {abiertas.map((a) => (
              <li key={a.id}>
                <BotonEnlace
                  tono="secundario"
                  anchoCompleto
                  href={`/peregrina/${a.peregrina.id}`}
                >
                  <span className="font-mono">
                    {a.peregrina.identificacion}
                  </span>
                  <span className="font-normal">
                    desde el {fecha(a.abiertaAt)} · {dias(a.diasEnCargo)}
                  </span>
                </BotonEnlace>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>

      <Tarjeta titulo="Imágenes que tuvo antes">
        {cerradas.length === 0 ? (
          <Vacio
            titulo="Todavía no devolvió ninguna"
            mensaje="Cuando una imagen que tuvo vuelva o pase a otra persona, ese período va a quedar acá."
          />
        ) : (
          <ol className="space-y-4">
            {cerradas.map((a) => (
              <li key={a.id} className="space-y-1">
                <p className="text-base leading-relaxed">
                  <Link
                    href={`/peregrina/${a.peregrina.id}`}
                    className="font-mono font-bold text-accion underline"
                  >
                    {a.peregrina.identificacion}
                  </Link>{" "}
                  — {fecha(a.abiertaAt)} a{" "}
                  {/* `cerradas` is filtered on `abierta`, but the DTO's
                      `cerradaAt` is independently nullable, so this reads it
                      rather than asserting the two agree. */}
                  {a.cerradaAt ? fecha(a.cerradaAt) : "una fecha sin registrar"}{" "}
                  ({dias(a.diasEnCargo)})
                </p>

                {a.notaApertura && (
                  <p className="text-base text-tinta-suave">
                    Al entregar: {a.notaApertura}
                  </p>
                )}
                {a.notaCierre && (
                  <p className="text-base text-tinta-suave">
                    Al devolver: {a.notaCierre}
                  </p>
                )}

                {/* A login, never a person: a Buzón is shared by everybody
                    who does one function, so this cannot say who registered
                    it. */}
                <p className="text-base text-tinta-suave">{registro(a)}</p>
              </li>
            ))}
          </ol>
        )}
      </Tarjeta>

      {resumenes.length > 0 && (
        <Tarjeta titulo="Resúmenes anuales">
          <dl className="space-y-3">
            {resumenes.map(([anio, texto]) => (
              <div key={anio}>
                <dt className="text-base font-bold text-tinta">{anio}</dt>
                <dd className="text-base leading-relaxed text-tinta">
                  {texto}
                </dd>
              </div>
            ))}
          </dl>
        </Tarjeta>
      )}

      <Tarjeta titulo="Administrar">
        <BajaDeMisionero
          id={misionero.id}
          nombre={nombreCompleto(misionero)}
          deBaja={misionero.deBaja}
        />
      </Tarjeta>
    </main>
  );
}
