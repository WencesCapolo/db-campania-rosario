import {
  valorDeTenedor,
  type Tenedor,
  type TenedorDTO,
} from "@/modules/misionero/matrimonio.types";
import { nombreDeTenedorEnLista } from "./formato";
import type { Opcion } from "@/components/Eleccion";
import type { OpcionDeBuscador } from "@/components/Buscador";

/**
 * Un Tenedor en pantalla: su `<option>`, y su página (ADR 0010). Los dos pickers
 * de quién tiene una imagen leen la misma lista colapsada: un Misionero casado
 * nunca se ofrece solo, porque `AsignacionService.asignar` lo rechaza.
 */

/**
 * La página del Tenedor: la de la persona, o la de la pareja. Una lista que
 * linkee a `/misionero/<id de matrimonio>` da un 404 sin decir por qué.
 */
export function hrefDeTenedor(t: Tenedor): string {
  return t.tipo === "persona" ? `/misionero/${t.id}` : `/matrimonio/${t.id}`;
}

/** El `Tenedor` que las cuatro acciones de cargo esperan. */
export function tenedorDeDTO(t: TenedorDTO): Tenedor {
  return t.tipo === "persona"
    ? { tipo: "persona", id: t.persona.id }
    : { tipo: "matrimonio", id: t.matrimonio.id };
}

/**
 * El territorio del Tenedor.
 *
 * Un Matrimonio no tiene territorio propio: es el del cónyuge A, y está bien
 * definido porque el formulario lo carga una sola vez para los dos (ADR 0010).
 */
export function territorioDeTenedor(t: TenedorDTO): string {
  return t.tipo === "persona"
    ? t.persona.diocesisLocalidad.nombre
    : t.matrimonio.misioneroA.diocesisLocalidad.nombre;
}

export function opcionDeTenedor(t: TenedorDTO): Opcion {
  return {
    valor: valorDeTenedor(tenedorDeDTO(t)),
    etiqueta: nombreDeTenedorEnLista(t),
  };
}

/**
 * La misma opción para un `Buscador`, con la Diócesis/Localidad en la segunda
 * línea — dos «Pérez, Ana». La insignia de Matrimonio la pone quien la muestra.
 */
export function opcionDeTenedorParaBuscar(t: TenedorDTO): OpcionDeBuscador {
  return { ...opcionDeTenedor(t), detalle: territorioDeTenedor(t) };
}
