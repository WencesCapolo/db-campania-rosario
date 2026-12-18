"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import SelectorDeTerritorio from "@/modules/territorio/SelectorDeTerritorio";
import { altaConEntregaAction } from "@/modules/asignacion/asignacion.router";
import Boton from "@/components/Boton";
import Campo from "@/components/Campo";
import Eleccion from "@/components/Eleccion";
import Buscador from "@/components/Buscador";
import { opcionDePeregrina } from "@/modules/peregrina/OpcionDePeregrina";
import Mensaje from "@/components/Mensaje";
import type { CentroTipo } from "@/modules/misionero/misionero.schema";
import {
  OPCIONES_DE_CENTRO,
  createMisioneroSchema,
} from "@/modules/misionero/misionero.types";
import { createMatrimonioSchema } from "@/modules/misionero/matrimonio.types";
import CamposDePersona, {
  CampoDeFechaDePersona,
  PERSONA_VACIA,
  envolver,
  personaParaElRouter,
  type Persona,
} from "@/modules/misionero/CamposDePersona";
import type { PeregrinaDTO } from "@/modules/peregrina/peregrina.types";
import { MODALIDAD_LABELS } from "@/modules/peregrina/peregrina.types";
import CamposDePeregrinaForm, {
  useCamposDePeregrina,
  type Rotulacion,
  OPCIONES_DE_ROTULACION,
} from "@/modules/peregrina/CamposDePeregrina";
import { useValidacionAlSalir } from "@/lib/validacion-al-salir";

/**
 * Registrar un Misionero o un Matrimonio, y opcionalmente la imagen que se lleva.
 * Una página y no pasos: es transcripción. Todo va en una sola transacción
 * (`altaConEntregaAction`): si la entrega se rechaza, nadie queda cargado.
 */

/** Named so "Guardar y agregar otro" can put the caret back in it. */
const ID_NOMBRE = "misionero-nombre";

/** Qué se hace con la imagen al cargar a la persona. */
type Entrega = "ninguna" | "existente" | "nueva";

const ENTREGAS: { valor: Entrega; etiqueta: string }[] = [
  { valor: "ninguna", etiqueta: "Ninguna por ahora" },
  { valor: "existente", etiqueta: "Una imagen ya registrada" },
  { valor: "nueva", etiqueta: "Una imagen nueva, que registro ahora" },
];

/** Una persona sola, o un matrimonio: la primera pregunta de la pantalla. */
const QUIEN = [
  { valor: "persona", etiqueta: "No, es una persona sola" },
  { valor: "matrimonio", etiqueta: "Sí, es un matrimonio" },
];

export default function CrearMisioneroForm({
  enListado = false,
  disponibles = [],
}: {
  /** Arriba de la tabla de `/misionero`: un botón, y refresca el listado. */
  enListado?: boolean;
  /** Las imágenes que nadie tiene. Del servidor y no de un efecto: una lista que aparece tarde es una que alguien no ve. */
  disponibles?: PeregrinaDTO[];
}) {
  const router = useRouter();
  const [pendiente, empezar] = useTransition();

  /** La primera pregunta: una persona sola, o un matrimonio. */
  const [esMatrimonio, setEsMatrimonio] = useState(false);

  /** La persona, o la primera de las dos; y la segunda, cuando es un matrimonio. */
  const [a, setA] = useState<Persona>(PERSONA_VACIA);
  const [b, setB] = useState<Persona>(PERSONA_VACIA);
  const [diocesisLocalidadId, setDiocesisLocalidadId] = useState<string | null>(
    null,
  );
  const [centroTipo, setCentroTipo] = useState<CentroTipo | "">("");
  const [centroNombre, setCentroNombre] = useState("");

  const [entrega, setEntrega] = useState<Entrega>("ninguna");
  const [peregrinaId, setPeregrinaId] = useState("");
  const [rotulacion, setRotulacion] = useState<Rotulacion>("nueva");
  const imagenNueva = useCamposDePeregrina();

  const [error, setError] = useState<string | null>(null);
  /** Quién quedó cargado, y si eran dos: el mensaje se conjuga en plural. */
  const [guardado, setGuardado] = useState<{
    nombre: string;
    matrimonio: boolean;
  } | null>(null);
  /** El Código de la imagen que quedó a su cargo, cuando quedó alguna. */
  const [identificacionEntregada, setIdentificacionEntregada] = useState<
    string | null
  >(null);
  const formulario = useRef<HTMLFormElement>(null);

  /** Una imagen se entrega sólo a alguien de su Diócesis/Localidad (ADR 0018). */
  const disponiblesDeLaDiocesis = disponibles.filter(
    (p) => p.diocesisLocalidad.id === diocesisLocalidadId,
  );

  // Dos hooks porque son dos esquemas, y los dos se llaman siempre: cambiar de
  // rama no puede cambiar cuántos hooks corre el componente.
  const validacionPersona = useValidacionAlSalir(createMisioneroSchema);
  const validacionMatrimonio = useValidacionAlSalir(createMatrimonioSchema);

  const validador = esMatrimonio
    ? envolver(validacionMatrimonio)
    : envolver(validacionPersona);


  function guardar(seguirCargando: boolean) {
    setError(null);
    setGuardado(null);
    setIdentificacionEntregada(null);

    // La imagen nueva se valida en pantalla, campo por campo, antes de enviar.
    const datosDeImagen =
      entrega === "nueva" ? imagenNueva.paraAlta(rotulacion) : null;
    if (entrega === "nueva" && !datosDeImagen) return;

    // Lo que las dos ramas comparten, escrito una vez: el territorio y el Centro
    // son de la casa. El teléfono no — es de cada persona, y en un matrimonio son
    // dos.
    const casa = {
      diocesisLocalidadId: diocesisLocalidadId ?? "",
      centroTipo: centroTipo || null,
      centroNombre: centroNombre.trim() || null,
    };

    empezar(async () => {
      const resultado = await altaConEntregaAction({
        quien: esMatrimonio
          ? {
              tipo: "matrimonio",
              datos: {
                ...casa,
                ...personaParaElRouter(a, "A"),
                ...personaParaElRouter(b, "B"),
              },
            }
          : { tipo: "persona", datos: { ...casa, ...personaParaElRouter(a) } },
        imagen:
          entrega === "nueva"
            ? { tipo: "nueva", datos: datosDeImagen }
            : entrega === "existente"
              ? { tipo: "existente", peregrinaId }
              : { tipo: "ninguna" },
      });

      if (!resultado.ok) {
        setError(resultado.error);
        return;
      }

      const { tenedor, nombre: persona, asignacion } = resultado.data;
      const entregado = asignacion?.peregrina.identificacion ?? null;

      if (!seguirCargando) {
        // A la ficha del Tenedor, que en un matrimonio es la del matrimonio y no
        // la de uno de los dos.
        router.push(
          tenedor.tipo === "matrimonio"
            ? `/matrimonio/${tenedor.id}`
            : `/misionero/${tenedor.id}`,
        );
        return;
      }

      // Territory and centro stay: a batch is usually one parish.
      setGuardado({
        nombre: persona,
        matrimonio: tenedor.tipo === "matrimonio",
      });
      setIdentificacionEntregada(entregado);
      // The messages belonged to the person just saved; the next one starts clean.
      validacionPersona.limpiar();
      validacionMatrimonio.limpiar();
      setA(PERSONA_VACIA);
      setB(PERSONA_VACIA);
      // La imagen es de esta persona y no del lote: la siguiente arranca sin
      // ninguna, para que nadie entregue dos veces la misma por inercia.
      setEntrega("ninguna");
      setPeregrinaId("");
      imagenNueva.siguienteDelLote();
      formulario.current
        ?.querySelector<HTMLInputElement>(`#${ID_NOMBRE}`)
        ?.focus();

      // En el listado la confirmación de verdad es la fila: `refresh()` vuelve a
      // leer la tabla del servidor y la persona recién cargada aparece abajo.
      if (enListado) router.refresh();
    });
  }

  return (
    <form
      ref={formulario}
      className="max-w-xl space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        guardar(enListado);
      }}
    >
      {guardado && (
        <Mensaje tono="exito">
          <p>
            <strong>{guardado.nombre}</strong>{" "}
            {guardado.matrimonio ? "quedaron cargados" : "quedó cargado"}
            {identificacionEntregada ? (
              <>
                , con la imagen{" "}
                <strong className="font-mono">{identificacionEntregada}</strong>{" "}
                a su cargo
              </>
            ) : null}
            . Podés seguir con la siguiente persona.
          </p>
        </Mensaje>
      )}

      {error && (
        <Mensaje tono="alerta">
          <p>{error}</p>
        </Mensaje>
      )}

      {/* La primera pregunta de la pantalla, porque cambia el resto del
          formulario y nadie quiere descubrirla después de tipear el apellido. */}
      <Eleccion
        etiqueta="¿Es un matrimonio?"
        ayuda="Un matrimonio tiene una sola imagen a cargo entre los dos, y aparece como una sola fila en la lista."
        value={esMatrimonio ? "matrimonio" : "persona"}
        opciones={QUIEN}
        alElegir={(valor) => setEsMatrimonio(valor === "matrimonio")}
      />

      {esMatrimonio ? (
        <>
          <fieldset className="space-y-5 rounded-tarjeta border-2 border-borde p-5">
            <legend className="px-2 text-base font-bold text-tinta">
              La primera persona
            </legend>

            <p className="text-base leading-relaxed text-tinta-suave">
              El matrimonio se ordena en la lista por este apellido y este
              nombre, así que poné primero a quien lo quieras buscar. Buscar por
              el apellido del otro también lo encuentra.
            </p>

            <CamposDePersona
              idNombre={ID_NOMBRE}
              sufijo="A"
              deQuien="la primera persona"
              ayudaTelefono="Opcional. Sirve para poder ubicarlos cuando haya que buscar una imagen."
              persona={a}
              onCambio={setA}
              validador={validador}
            />
          </fieldset>

          <fieldset className="space-y-5 rounded-tarjeta border-2 border-borde p-5">
            <legend className="px-2 text-base font-bold text-tinta">
              La segunda persona
            </legend>

            <CamposDePersona
              sufijo="B"
              deQuien="la segunda persona"
              ayudaTelefono="Opcional, y conviene ponerlo: es a quién llamar cuando la primera persona no atiende."
              persona={b}
              onCambio={setB}
              validador={validador}
            />
          </fieldset>
        </>
      ) : (
        <CamposDePersona
          idNombre={ID_NOMBRE}
          ayudaTelefono="Opcional. Sirve para poder ubicarla cuando haya que buscar una imagen."
          conFecha={false}
          persona={a}
          onCambio={setA}
          validador={validador}
        />
      )}

      <SelectorDeTerritorio
        value={diocesisLocalidadId}
        onChange={(id) => {
          setDiocesisLocalidadId(id);
          // Una imagen elegida en otra Diócesis/Localidad ya no se le puede entregar.
          setPeregrinaId("");
        }}
      />

      <fieldset className="space-y-5 rounded-tarjeta border-2 border-borde p-5">
        <legend className="px-2 text-base font-bold text-tinta">
          {esMatrimonio
            ? "Centro (opcional)"
            : "Centro y consagración (opcional)"}
        </legend>

        <p className="text-base leading-relaxed text-tinta-suave">
          {esMatrimonio
            ? "El Santuario, Ermita o Parroquia donde pertenece el matrimonio, uno solo para los dos. Si no lo sabés ahora, dejalo vacío: se puede completar después."
            : "El Santuario, Ermita o Parroquia donde pertenece el misionero, y la fecha en que se consagró. Si no lo sabés ahora, dejalo vacío: se puede completar después."}
        </p>

        <Eleccion
          etiqueta="Tipo de centro"
          vacia="Sin especificar"
          value={centroTipo}
          opciones={OPCIONES_DE_CENTRO}
          alElegir={(valor) => setCentroTipo(valor as CentroTipo | "")}
        />

        <Campo
          etiqueta="Nombre del centro"
          value={centroNombre}
          error={validador.error("centroNombre")}
          onChange={(e) => {
            setCentroNombre(e.target.value);
            validador.alEscribir("centroNombre");
          }}
          onBlur={(e) => validador.alSalir("centroNombre", e.target.value)}
        />

        {/* En un matrimonio la fecha va arriba, al lado de cada persona. */}
        {!esMatrimonio && (
          <CampoDeFechaDePersona persona={a} onCambio={setA} validador={validador} />
        )}
      </fieldset>

      <fieldset className="space-y-5 rounded-tarjeta border-2 border-borde p-5">
        <legend className="px-2 text-base font-bold text-tinta">
          Imagen Peregrina asignada (opcional)
        </legend>

        <p className="text-base leading-relaxed text-tinta-suave">
          {esMatrimonio
            ? "Si ya se llevaron una Peregrina, se puede dejar registrado acá mismo, y queda a cargo del matrimonio y no de uno de los dos. Si no, dejalo en «Ninguna por ahora»: después se entrega desde «Registrar cambio del portador de una imagen»."
            : "Si ya se llevó una Peregrina, se puede dejar registrado acá mismo. Si no, dejalo en «Ninguna por ahora»: después se entrega desde «Registrar cambio del portador de una imagen»."}
        </p>

        <Eleccion
          etiqueta="¿Se lleva alguna imagen?"
          value={entrega}
          opciones={ENTREGAS}
          alElegir={(valor) => setEntrega(valor as Entrega)}
        />

        {entrega === "existente" &&
          (!diocesisLocalidadId ? (
            <Mensaje tono="aviso">
              <p>
                Elegí primero la Diócesis/Localidad: una imagen se entrega sólo
                a alguien de la suya.
              </p>
            </Mensaje>
          ) : disponiblesDeLaDiocesis.length === 0 ? (
            <Mensaje tono="aviso">
              <p>
                No hay imágenes libres en esta Diócesis/Localidad. Registrá una
                nueva acá arriba, o entregale una que esté en otra casa desde
                «Registrar cambio del portador de una imagen», que cierra el período de quien la tiene.
              </p>
            </Mensaje>
          ) : (
            <Buscador
              etiqueta="Cuál"
              ayuda="Sólo las de esta Diócesis/Localidad que no tiene nadie ahora mismo. Escribí parte del Código o de la numeración anterior."
              placeholder="JOV 00012"
              mono
              value={peregrinaId}
              opciones={disponiblesDeLaDiocesis.map((p) =>
                opcionDePeregrina(p, MODALIDAD_LABELS[p.modalidad]),
              )}
              alElegir={setPeregrinaId}
              sinCoincidencias={(b) =>
                `Ninguna imagen libre coincide con «${b}». Revisá lo que escribiste, o registrala como nueva.`
              }
            />
          ))}

        {entrega === "nueva" && (
          <>
            <Eleccion
              etiqueta="¿La imagen ya tiene una numeración escrita?"
              ayuda="Las imágenes que se rotularon antes del formato de la Campaña."
              value={rotulacion}
              opciones={OPCIONES_DE_ROTULACION}
              alElegir={(valor) => {
                setRotulacion(valor as Rotulacion);
                imagenNueva.validacion.limpiar();
              }}
            />

            <CamposDePeregrinaForm
              campos={imagenNueva}
              rotulacion={rotulacion}
            />

            <p className="text-base leading-relaxed text-tinta-suave">
              La imagen se registra en la misma Diócesis/Localidad que elegiste
              arriba. Cuando se guarde, su Código va a estar acá para escribirlo
              en la imagen.
            </p>
          </>
        )}
      </fieldset>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Boton type="submit" disabled={pendiente}>
          {pendiente
            ? "Guardando…"
            : enListado
              ? esMatrimonio
                ? "Cargar el matrimonio"
                : "Cargar la persona"
              : "Guardar"}
        </Boton>

        {/* Un botón y no dos en el listado: guardar ahí ya es «y agregar otro»,
            porque la fila queda a la vista abajo. */}
        {!enListado && (
          <Boton
            tono="secundario"
            disabled={pendiente}
            onClick={() => guardar(true)}
          >
            Guardar y agregar otro
          </Boton>
        )}
      </div>
    </form>
  );
}
