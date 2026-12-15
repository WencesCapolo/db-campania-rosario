"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import SelectorDeTerritorio from "@/modules/territorio/SelectorDeTerritorio";
import { createMisioneroAction } from "@/modules/misionero/misionero.router";
import { createMatrimonioAction } from "@/modules/misionero/matrimonio.router";
import { createPeregrinaAction } from "@/modules/peregrina/peregrina.router";
import { asignarAction } from "@/modules/asignacion/asignacion.router";
import Boton from "@/components/Boton";
import Campo from "@/components/Campo";
import { AYUDA_WHATSAPP } from "@/lib/whatsapp";
import Eleccion from "@/components/Eleccion";
import Buscador from "@/components/Buscador";
import { opcionDePeregrina } from "@/modules/peregrina/OpcionDePeregrina";
import Mensaje from "@/components/Mensaje";
import type { CentroTipo } from "@/modules/misionero/misionero.schema";
import {
  CENTRO_LABELS,
  CENTRO_TIPOS,
  createMisioneroSchema,
} from "@/modules/misionero/misionero.types";
import {
  createMatrimonioSchema,
  type Tenedor,
} from "@/modules/misionero/matrimonio.types";
import type { PeregrinaDTO } from "@/modules/peregrina/peregrina.types";
import { MODALIDAD_LABELS } from "@/modules/peregrina/peregrina.types";
import CamposDePeregrinaForm, {
  CampoDeFechaDeConsagracion,
  useCamposDePeregrina,
  type DatosParaAlta,
  type Rotulacion,
} from "@/modules/peregrina/CamposDePeregrina";
import { nombreDeTenedor } from "@/lib/formato";
import {
  useValidacionAlSalir,
  type ValidacionAlSalir,
} from "@/lib/validacion-al-salir";

/**
 * Cargar un Misionero o un Matrimonio, y opcionalmente la imagen que se lleva.
 * Una página y no pasos: es transcripción. Persona, imagen y `asignar` son tres
 * llamadas sin transacción común, así que una falla parcial se dice en voz alta.
 */

const CENTROS = CENTRO_TIPOS.map((t) => ({
  valor: t,
  etiqueta: CENTRO_LABELS[t],
}));

/** Named so "Guardar y agregar otro" can put the caret back in it. */
const ID_NOMBRE = "misionero-nombre";

/** Qué se hace con la imagen al cargar a la persona. */
type Entrega = "ninguna" | "existente" | "nueva";

const ENTREGAS: { valor: Entrega; etiqueta: string }[] = [
  { valor: "ninguna", etiqueta: "Ninguna por ahora" },
  { valor: "existente", etiqueta: "Una imagen ya registrada" },
  { valor: "nueva", etiqueta: "Una imagen nueva, que registro ahora" },
];

const ROTULACIONES = [
  { valor: "nueva", etiqueta: "No, lleva el formato de la Campaña" },
  { valor: "vieja", etiqueta: "Sí, ya tiene una numeración escrita de antes" },
];

/** Una persona sola, o un matrimonio: la primera pregunta de la pantalla. */
const QUIEN = [
  { valor: "persona", etiqueta: "No, es una persona sola" },
  { valor: "matrimonio", etiqueta: "Sí, es un matrimonio" },
];

/**
 * La validación al salir con el nombre del campo como `string`: un formulario,
 * dos esquemas, y `envolver` es el único lugar donde el tipo de la clave se afloja.
 */
interface Validador {
  error: (campo: string) => string | undefined;
  alSalir: (campo: string, valor: unknown) => void;
  alEscribir: (campo: string) => void;
  marcar: (campo: string, mensaje: string) => void;
}

function envolver<T>(v: ValidacionAlSalir<T>): Validador {
  type Clave = keyof T & string;
  return {
    error: (campo) => v.error(campo as Clave),
    alSalir: (campo, valor) => v.alSalir(campo as Clave, valor),
    alEscribir: (campo) => v.alEscribir(campo as Clave),
    marcar: (campo, mensaje) => v.marcar(campo as Clave, mensaje),
  };
}

/** Un Nombre y un Apellido, que se repiten cuando hay dos personas. */
function ParDeNombres({
  idNombre,
  deQuien,
  campoNombre,
  campoApellido,
  nombre,
  apellido,
  onNombre,
  onApellido,
  validador,
}: {
  idNombre?: string;
  /**
   * De cuál de los dos. Va en la etiqueta y no sólo en la leyenda: la leyenda no
   * forma parte del nombre accesible, y un lector de pantalla diría «Nombre» dos veces.
   */
  deQuien?: string;
  campoNombre: string;
  campoApellido: string;
  nombre: string;
  apellido: string;
  onNombre: (valor: string) => void;
  onApellido: (valor: string) => void;
  validador: Validador;
}) {
  const de = deQuien ? ` (${deQuien})` : "";

  return (
    <>
      <Campo
        id={idNombre}
        etiqueta={`Nombre${de}`}
        required
        autoComplete="given-name"
        value={nombre}
        error={validador.error(campoNombre)}
        onChange={(e) => {
          onNombre(e.target.value);
          validador.alEscribir(campoNombre);
        }}
        onBlur={(e) => validador.alSalir(campoNombre, e.target.value)}
      />

      <Campo
        etiqueta={`Apellido${de}`}
        required
        autoComplete="family-name"
        value={apellido}
        error={validador.error(campoApellido)}
        onChange={(e) => {
          onApellido(e.target.value);
          validador.alEscribir(campoApellido);
        }}
        onBlur={(e) => validador.alSalir(campoApellido, e.target.value)}
      />
    </>
  );
}

/** El teléfono es de cada persona, no de la casa: el segundo es a quien se llama cuando el primero no atiende. */
function CampoDeTelefono({
  nombre = "Teléfono",
  campo,
  deQuien,
  ayuda,
  valor,
  onValor,
  validador,
}: {
  nombre?: "Teléfono" | "WhatsApp";
  campo: string;
  /** De cuál de los dos, por la misma razón que en `ParDeNombres`. */
  deQuien?: string;
  ayuda: string;
  valor: string;
  onValor: (valor: string) => void;
  validador: Validador;
}) {
  return (
    <Campo
      etiqueta={deQuien ? `${nombre} (${deQuien})` : nombre}
      ayuda={ayuda}
      type="tel"
      inputMode="tel"
      autoComplete={nombre === "Teléfono" ? "tel" : undefined}
      value={valor}
      error={validador.error(campo)}
      onChange={(e) => {
        onValor(e.target.value);
        validador.alEscribir(campo);
      }}
      onBlur={(e) => validador.alSalir(campo, e.target.value)}
    />
  );
}

/** El email de una persona, opcional; en un matrimonio, uno por cada uno. */
function CampoDeEmail({
  campo,
  deQuien,
  valor,
  onValor,
  validador,
}: {
  campo: string;
  /** De cuál de los dos, por la misma razón que en `ParDeNombres`. */
  deQuien?: string;
  valor: string;
  onValor: (valor: string) => void;
  validador: Validador;
}) {
  return (
    <Campo
      etiqueta={`Email${deQuien ? ` (${deQuien})` : ""}`}
      ayuda="Opcional."
      type="email"
      inputMode="email"
      autoComplete="email"
      value={valor}
      error={validador.error(campo)}
      onChange={(e) => {
        onValor(e.target.value);
        validador.alEscribir(campo);
      }}
      onBlur={(e) => {
        const texto = e.target.value.trim();
        if (texto) validador.alSalir(campo, texto);
      }}
    />
  );
}

/** La Fecha de consagración, que es de cada persona y no de la casa. */
function CampoDeFecha({
  campo,
  deQuien,
  valor,
  onValor,
  validador,
}: {
  campo: string;
  /** De cuál de los dos, por la misma razón que en `ParDeNombres`. */
  deQuien?: string;
  valor: string;
  onValor: (valor: string) => void;
  validador: Validador;
}) {
  return (
    <CampoDeFechaDeConsagracion
      etiqueta={`Fecha de consagración${deQuien ? ` (${deQuien})` : ""}`}
      valor={valor}
      error={validador.error(campo)}
      onValor={(v) => {
        onValor(v);
        validador.alEscribir(campo);
      }}
      onSalir={(v) => {
        // Vacío es «no se sabe», y está bien.
        if (v) validador.alSalir(campo, v);
      }}
    />
  );
}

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

  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [nombreB, setNombreB] = useState("");
  const [apellidoB, setApellidoB] = useState("");
  const [fechaConsagracionB, setFechaConsagracionB] = useState("");
  /** El de la persona, o el de la primera de las dos: nunca uno de la casa. */
  const [telefono, setTelefono] = useState("");
  const [telefonoB, setTelefonoB] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [whatsappB, setWhatsappB] = useState("");
  const [email, setEmail] = useState("");
  const [emailB, setEmailB] = useState("");
  const [diocesisLocalidadId, setDiocesisLocalidadId] = useState<string | null>(
    null,
  );
  const [centroTipo, setCentroTipo] = useState<CentroTipo | "">("");
  const [centroNombre, setCentroNombre] = useState("");
  const [fechaConsagracion, setFechaConsagracion] = useState("");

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

  // Dos hooks porque son dos esquemas, y los dos se llaman siempre: cambiar de
  // rama no puede cambiar cuántos hooks corre el componente.
  const validacionPersona = useValidacionAlSalir(createMisioneroSchema);
  const validacionMatrimonio = useValidacionAlSalir(createMatrimonioSchema);

  const validador = esMatrimonio
    ? envolver(validacionMatrimonio)
    : envolver(validacionPersona);

  // El primer par de nombres es el cónyuge A cuando hay dos, y la persona cuando
  // hay una. Es el mismo control y cambia contra qué campo del esquema valida.
  const campoNombre = esMatrimonio ? "nombreA" : "nombre";
  const campoApellido = esMatrimonio ? "apellidoA" : "apellido";
  const campoTelefono = esMatrimonio ? "telefonoA" : "telefono";
  const campoWhatsApp = esMatrimonio ? "whatsappA" : "whatsapp";
  const campoEmail = esMatrimonio ? "emailA" : "email";
  const campoFecha = esMatrimonio ? "fechaConsagracionA" : "fechaConsagracion";

  /** La imagen, cuando la persona ya existe: un error acá es «quedó a medias», no «falló el alta». */
  async function entregarImagen(
    tenedor: Tenedor,
    datosDeImagen: DatosParaAlta | null,
  ): Promise<{ identificacion: string } | { error: string }> {
    let id = peregrinaId;
    let identificacion =
      disponibles.find((p) => p.id === peregrinaId)?.identificacion ?? "";

    if (entrega === "nueva" && datosDeImagen) {
      // El territorio de la imagen es el de la persona que se la lleva: es donde
      // vive, y es la única respuesta que este formulario tiene.
      const creada = await createPeregrinaAction({
        ...datosDeImagen,
        diocesisLocalidadId,
      });
      if (!creada.ok) return { error: creada.error };
      id = creada.data.id;
      identificacion = creada.data.identificacion;
    }

    // Al matrimonio, no a uno de los dos: es un Tenedor y no dos (ADR 0010).
    const asignada = await asignarAction({
      peregrinaId: id,
      tenedor,
      nota: null,
    });
    if (!asignada.ok) return { error: asignada.error };

    return { identificacion };
  }

  function guardar(seguirCargando: boolean) {
    setError(null);
    setGuardado(null);
    setIdentificacionEntregada(null);

    if (!diocesisLocalidadId) {
      setError("Elegí una Diócesis/Localidad.");
      return;
    }

    if (entrega === "existente" && !peregrinaId) {
      setError(
        "Elegí la imagen peregrina asignada, o poné «Ninguna por ahora».",
      );
      return;
    }

    // La imagen nueva se valida antes de cargar a nadie: si falta su número o
    // su numeración, mejor decirlo ahora que dejar a la persona cargada sola.
    const datosDeImagen =
      entrega === "nueva" ? imagenNueva.paraAlta(rotulacion) : null;
    if (entrega === "nueva" && !datosDeImagen) return;

    // Lo que las dos ramas comparten, escrito una vez: el territorio y el Centro
    // son de la casa. El teléfono no — es de cada persona, y en un matrimonio son
    // dos.
    const casa = {
      diocesisLocalidadId,
      centroTipo: centroTipo || null,
      centroNombre: centroNombre.trim() || null,
    };

    empezar(async () => {
      // El alta del matrimonio es una transacción del lado del servidor —los dos
      // Misioneros y el matrimonio, o ninguno— y por eso es una sola llamada.
      const resultado = esMatrimonio
        ? await createMatrimonioAction({
            ...casa,
            nombreA: nombre,
            apellidoA: apellido,
            telefonoA: telefono.trim() || null,
            whatsappA: whatsapp.trim() || null,
            emailA: email.trim() || null,
            fechaConsagracionA: fechaConsagracion || null,
            nombreB,
            apellidoB,
            telefonoB: telefonoB.trim() || null,
            whatsappB: whatsappB.trim() || null,
            emailB: emailB.trim() || null,
            fechaConsagracionB: fechaConsagracionB || null,
          })
        : await createMisioneroAction({
            ...casa,
            nombre,
            apellido,
            telefono: telefono.trim() || null,
            whatsapp: whatsapp.trim() || null,
            email: email.trim() || null,
            fechaConsagracion: fechaConsagracion || null,
          });

      if (!resultado.ok) {
        setError(resultado.error);
        return;
      }

      // Un nombre y un Tenedor, cualquiera haya sido la rama: de acá para abajo la
      // pantalla no vuelve a preguntar de qué clase es.
      const dato = resultado.data;
      const tenedor: Tenedor =
        "misioneroA" in dato
          ? { tipo: "matrimonio", id: dato.id }
          : { tipo: "persona", id: dato.id };
      const persona =
        "misioneroA" in dato
          ? nombreDeTenedor({ tipo: "matrimonio", matrimonio: dato })
          : nombreDeTenedor({ tipo: "persona", persona: dato });
      const quedoCargado =
        tenedor.tipo === "matrimonio" ? "quedaron cargados" : "quedó cargado";

      let entregado: string | null = null;
      if (entrega !== "ninguna") {
        const imagen = await entregarImagen(tenedor, datosDeImagen);

        if ("error" in imagen) {
          // La persona quedó cargada y la imagen no. Decirlo y quedarse acá: si
          // esto navegara a la ficha, el siguiente intento sería cargarla de nuevo.
          setError(
            `${persona} ${quedoCargado}, pero la imagen no quedó a su cargo: ${imagen.error} Podés entregársela desde «Entregar una imagen».`,
          );
          if (enListado) router.refresh();
          return;
        }

        entregado = imagen.identificacion;
      }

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
      setNombre("");
      setApellido("");
      setNombreB("");
      setApellidoB("");
      setFechaConsagracionB("");
      setTelefono("");
      setTelefonoB("");
      setWhatsapp("");
      setWhatsappB("");
      setEmail("");
      setEmailB("");
      setFechaConsagracion("");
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

            <ParDeNombres
              idNombre={ID_NOMBRE}
              deQuien="la primera persona"
              campoNombre={campoNombre}
              campoApellido={campoApellido}
              nombre={nombre}
              apellido={apellido}
              onNombre={setNombre}
              onApellido={setApellido}
              validador={validador}
            />

            <CampoDeTelefono
              campo={campoTelefono}
              deQuien="la primera persona"
              ayuda="Opcional. Sirve para poder ubicarlos cuando haya que buscar una imagen."
              valor={telefono}
              onValor={setTelefono}
              validador={validador}
            />

            <CampoDeTelefono
              nombre="WhatsApp"
              ayuda={AYUDA_WHATSAPP}
              campo={campoWhatsApp}
              deQuien="la primera persona"
              valor={whatsapp}
              onValor={setWhatsapp}
              validador={validador}
            />

            <CampoDeEmail
              campo={campoEmail}
              deQuien="la primera persona"
              valor={email}
              onValor={setEmail}
              validador={validador}
            />

            <CampoDeFecha
              campo={campoFecha}
              deQuien="la primera persona"
              valor={fechaConsagracion}
              onValor={setFechaConsagracion}
              validador={validador}
            />
          </fieldset>

          <fieldset className="space-y-5 rounded-tarjeta border-2 border-borde p-5">
            <legend className="px-2 text-base font-bold text-tinta">
              La segunda persona
            </legend>

            <ParDeNombres
              deQuien="la segunda persona"
              campoNombre="nombreB"
              campoApellido="apellidoB"
              nombre={nombreB}
              apellido={apellidoB}
              onNombre={setNombreB}
              onApellido={setApellidoB}
              validador={validador}
            />

            <CampoDeTelefono
              campo="telefonoB"
              deQuien="la segunda persona"
              ayuda="Opcional, y conviene ponerlo: es a quién llamar cuando la primera persona no atiende."
              valor={telefonoB}
              onValor={setTelefonoB}
              validador={validador}
            />

            <CampoDeTelefono
              nombre="WhatsApp"
              ayuda={AYUDA_WHATSAPP}
              campo="whatsappB"
              deQuien="la segunda persona"
              valor={whatsappB}
              onValor={setWhatsappB}
              validador={validador}
            />

            <CampoDeEmail
              campo="emailB"
              deQuien="la segunda persona"
              valor={emailB}
              onValor={setEmailB}
              validador={validador}
            />

            <CampoDeFecha
              campo="fechaConsagracionB"
              deQuien="la segunda persona"
              valor={fechaConsagracionB}
              onValor={setFechaConsagracionB}
              validador={validador}
            />
          </fieldset>
        </>
      ) : (
        <>
          <ParDeNombres
            idNombre={ID_NOMBRE}
            campoNombre={campoNombre}
            campoApellido={campoApellido}
            nombre={nombre}
            apellido={apellido}
            onNombre={setNombre}
            onApellido={setApellido}
            validador={validador}
          />

          <Campo
            etiqueta="Teléfono"
            ayuda="Opcional. Sirve para poder ubicarla cuando haya que buscar una imagen."
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={telefono}
            error={validador.error("telefono")}
            onChange={(e) => {
              setTelefono(e.target.value);
              validador.alEscribir("telefono");
            }}
            onBlur={(e) => validador.alSalir("telefono", e.target.value)}
          />

          <CampoDeTelefono
            nombre="WhatsApp"
            ayuda={AYUDA_WHATSAPP}
            campo={campoWhatsApp}
            valor={whatsapp}
            onValor={setWhatsapp}
            validador={validador}
          />

          <CampoDeEmail
            campo={campoEmail}
            valor={email}
            onValor={setEmail}
            validador={validador}
          />
        </>
      )}

      <SelectorDeTerritorio
        value={diocesisLocalidadId}
        onChange={setDiocesisLocalidadId}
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
          opciones={CENTROS}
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
          <CampoDeFecha
            campo={campoFecha}
            valor={fechaConsagracion}
            onValor={setFechaConsagracion}
            validador={validador}
          />
        )}
      </fieldset>

      <fieldset className="space-y-5 rounded-tarjeta border-2 border-borde p-5">
        <legend className="px-2 text-base font-bold text-tinta">
          Imagen Peregrina asignada (opcional)
        </legend>

        <p className="text-base leading-relaxed text-tinta-suave">
          {esMatrimonio
            ? "Si ya se llevaron una Peregrina, se puede dejar registrado acá mismo, y queda a cargo del matrimonio y no de uno de los dos. Si no, dejalo en «Ninguna por ahora»: después se entrega desde «Entregar una imagen»."
            : "Si ya se llevó una Peregrina, se puede dejar registrado acá mismo. Si no, dejalo en «Ninguna por ahora»: después se entrega desde «Entregar una imagen»."}
        </p>

        <Eleccion
          etiqueta="¿Se lleva alguna imagen?"
          value={entrega}
          opciones={ENTREGAS}
          alElegir={(valor) => setEntrega(valor as Entrega)}
        />

        {entrega === "existente" &&
          (disponibles.length === 0 ? (
            <Mensaje tono="aviso">
              <p>
                No hay imágenes libres. Registrá una nueva acá
                arriba, o entregale una que esté en otra casa desde «Entregar
                una imagen», que cierra el período de quien la tiene.
              </p>
            </Mensaje>
          ) : (
            <Buscador
              etiqueta="Cuál"
              ayuda="Sólo las que no tiene nadie ahora mismo. Escribí parte del Código o de la numeración anterior."
              placeholder="JOV 00012"
              mono
              value={peregrinaId}
              opciones={disponibles.map((p) =>
                opcionDePeregrina(
                  p,
                  `${MODALIDAD_LABELS[p.modalidad]}, ${p.diocesisLocalidad.nombre}`,
                ),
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
              opciones={ROTULACIONES}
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
