import { oNoEncontrado } from "@/lib/no-encontrado";
import { getPeregrinaByIdAction } from "@/modules/peregrina/peregrina.router";
import { getCurrentUser } from "@/lib/get-current-user";
import { cargaLaModalidad } from "@/lib/authorization/capacidades";
import { getHistorialDePeregrinaAction } from "@/modules/asignacion/asignacion.router";
import { getMisionerosFiltradosAction } from "@/modules/misionero/misionero.router";
import EstadoDePeregrina from "@/modules/peregrina/EstadoDePeregrina";
import Tarjeta from "@/components/Tarjeta";
import Insignia from "@/components/Insignia";
import Mensaje from "@/components/Mensaje";
import Volver from "@/components/Volver";
import { BotonEnlace } from "@/components/Boton";
import { Vacio } from "@/components/EstadosAsincronicos";
import { dias, fecha, nombreDeTenedor, registro } from "@/lib/formato";
import RegistrarDevolucion from "./RegistrarDevolucion";
import CorregirAsignacion from "./CorregirAsignacion";

/**
 * La cadena de custodia de una Peregrina, la más vieja primero. Ninguna lectura va
 * en un try: una negativa es del error boundary, y una Peregrina que no existe no
 * se muestra «sin historial». Corregir vive acá, al lado de `corregidaAt`.
 * `registro` no lleva nombre porque la cuenta es compartida (ADR 0022).
 */

export const dynamic = "force-dynamic";

export default async function HistorialPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  // The Tenedor list is read here, alongside the history, because every period
  // carries a correction dialog and each of those needs the same picker. One read
  // for the page rather than one per period.
  //
  // El roster colapsado, no la lista de personas: un período pudo ser de un
  // Matrimonio, y un cónyuge casado no es corregible por separado (ADR 0010).
  const [actor, peregrina, historial, tenedores] = await oNoEncontrado(
    Promise.all([
      getCurrentUser(),
      getPeregrinaByIdAction(id),
      getHistorialDePeregrinaAction(id),
      getMisionerosFiltradosAction({}),
    ]),
  );

  const abierta = historial.find((a) => a.abierta) ?? null;
  // El historial lo lee cualquiera; devolver y corregir, sólo quien carga la
  // Modalidad de la imagen (ADR 0016).
  const carga = cargaLaModalidad(actor.role, peregrina.modalidad);

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-5 py-6">
      <div className="space-y-2">
        <Volver href={`/peregrina/${peregrina.id}`}>
          Volver a {peregrina.identificacion}
        </Volver>

        <h1 className="font-mono text-3xl font-bold text-tinta">
          {peregrina.identificacion}
        </h1>

        <div className="flex flex-wrap items-center gap-3">
          <EstadoDePeregrina estado={peregrina.estado} />
        </div>

        <p className="text-base text-tinta-suave">
          {peregrina.diocesisLocalidad.nombre}, {peregrina.provincia}
        </p>
      </div>

      <Tarjeta titulo="¿Quién la tiene ahora?">
        {abierta ? (
          <div className="space-y-4">
            <p className="text-base leading-relaxed">
              La tiene <strong>{nombreDeTenedor(abierta.tenedor)}</strong>
              {abierta.tenedor.deBaja ? " (dado de baja)" : ""}, desde el{" "}
              {fecha(abierta.abiertaAt)} — {dias(abierta.diasEnCargo)}.
            </p>

            {abierta.tenedor.tipo === "matrimonio" && (
              <Insignia tono="neutro">Matrimonio</Insignia>
            )}

            {peregrina.estado === "extraviada" && (
              // Marking a Peregrina Extraviada leaves this period open on
              // purpose: the last holder is the only lead anybody has, and
              // closing it would delete the answer to the question this screen
              // exists to answer.
              <Mensaje tono="alerta">
                <p>
                  La imagen está registrada como extraviada. Éste es el último
                  Misionero que la tuvo, y es por donde conviene empezar a
                  buscarla.
                </p>
              </Mensaje>
            )}

            {carga && (
              <RegistrarDevolucion
                peregrinaId={peregrina.id}
                identificacion={peregrina.identificacion}
                tenedor={nombreDeTenedor(abierta.tenedor)}
              />
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-base leading-relaxed text-tinta-suave">
              No está a cargo de nadie.
            </p>
            {carga && (
              <BotonEnlace href="/asignacion/new">
                Entregarla a un Misionero
              </BotonEnlace>
            )}
          </div>
        )}
      </Tarjeta>

      <Tarjeta titulo="Historial completo">
        {historial.length === 0 ? (
          <Vacio
            titulo="Nunca estuvo a cargo de nadie"
            mensaje="Esta imagen todavía no se entregó. Cuando se entregue, cada período va a quedar acá."
          />
        ) : (
          <ol className="space-y-5">
            {historial.map((a) => (
              <li
                key={a.id}
                className="space-y-1 border-b-2 border-borde pb-5 last:border-b-0 last:pb-0"
              >
                <p className="text-base font-bold text-tinta">
                  {nombreDeTenedor(a.tenedor)}
                  {a.tenedor.deBaja ? " (dado de baja)" : ""}
                </p>

                {/* Un período de una pareja se lee como la pareja, siempre y
                    también después de la baja: eso es lo que era entonces. */}
                {a.tenedor.tipo === "matrimonio" && (
                  <Insignia tono="neutro">Matrimonio</Insignia>
                )}

                <p className="text-base leading-relaxed text-tinta">
                  {fecha(a.abiertaAt)} a{" "}
                  {a.cerradaAt ? fecha(a.cerradaAt) : "hoy, sigue a cargo"} (
                  {dias(a.diasEnCargo)})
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

                {/* A login, never a person. */}
                <p className="text-base text-tinta-suave">{registro(a)}</p>

                {a.corregidaAt && (
                  // The correction is itself visible: a record that was edited and does not say so is a record nobody can
                  // trust twice.
                  <p className="text-base text-tinta-suave">
                    Corregida el {fecha(a.corregidaAt)}.
                  </p>
                )}

                {carga && (
                  <div className="pt-2">
                    <CorregirAsignacion asignacion={a} tenedores={tenedores} />
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </Tarjeta>
    </main>
  );
}
