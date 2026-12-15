import Volver from "@/components/Volver";
import { Vacio } from "@/components/EstadosAsincronicos";

/** Una ficha que no existe: borrada, dada de baja o un enlace viejo. */
export default function NoEncontrada() {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-5 py-6">
      <Volver href="/dashboard">Volver a Inicio</Volver>
      <Vacio
        titulo="No existe"
        mensaje="Lo que buscabas no está: pudo haberse borrado, o el enlace es viejo. Buscalo desde el listado."
      />
    </main>
  );
}
