import Insignia from "@/components/Insignia";
import Mensaje from "@/components/Mensaje";
import type {
  FilaRevisadaDTO,
  RevisionDTO,
  TotalesDeCargaDTO,
} from "@/modules/planilla/planilla.types";

/**
 * Lo que la revisión de una planilla dice, fila por fila — ADR 0017 y 0021.
 *
 * Primero lo que hay que corregir, después lo que conviene mirar, y al final,
 * plegado, lo que se carga y lo que se saltea porque ya estaba: con quinientas
 * filas, las buenas empujarían las que hay que corregir fuera de la pantalla.
 */
export function Revision({ revision }: { revision: RevisionDTO }) {
  if (revision.errores.length > 0) {
    return (
      <Mensaje tono="alerta">
        {revision.errores.map((e) => (
          <p key={e}>{e}</p>
        ))}
      </Mensaje>
    );
  }

  const conErrores = revision.filas.filter((f) => f.errores.length > 0);
  const sinErrores = revision.filas.filter((f) => f.errores.length === 0);
  const conAvisos = sinErrores.filter((f) => f.avisos.length > 0);
  const nuevas = sinErrores.filter((f) => !f.yaCargada && f.avisos.length === 0);
  const yaCargadas = sinErrores.filter((f) => f.yaCargada && f.avisos.length === 0);
  const { totales } = revision;

  return (
    <div className="space-y-4">
      {!revision.lista ? (
        <Mensaje tono="alerta">
          <p className="font-semibold">
            {conErrores.length === 1
              ? "Hay 1 fila con errores."
              : `Hay ${conErrores.length} filas con errores.`}
          </p>
          <p>
            No se carga nada hasta que estén todas bien. Corregí la planilla y
            volvé a subirla.
          </p>
        </Mensaje>
      ) : hayQueCargar(totales) ? (
        <Mensaje tono="exito">
          <p className="font-semibold">{resumen(totales, "Se van a cargar")}</p>
          {totales.yaCargadas > 0 && <p>{salteadas(totales.yaCargadas)}</p>}
          {conAvisos.length > 0 && <p>Mirá los avisos de abajo antes de confirmar.</p>}
        </Mensaje>
      ) : (
        <Mensaje tono="neutro">
          <p className="font-semibold">Todo lo de la planilla ya estaba cargado.</p>
          <p>No hay nada para cargar.</p>
        </Mensaje>
      )}

      {conErrores.length > 0 && <ListaDeFilas titulo="Para corregir" filas={conErrores} />}
      {conAvisos.length > 0 && <ListaDeFilas titulo="Para mirar" filas={conAvisos} />}
      {nuevas.length > 0 && (
        <FilasPlegadas
          titulo={cantidad(nuevas.length, "fila nueva", "filas nuevas")}
          filas={nuevas}
        />
      )}
      {yaCargadas.length > 0 && (
        <FilasPlegadas
          titulo={`${cantidad(yaCargadas.length, "fila ya estaba cargada", "filas ya estaban cargadas")} (se saltean)`}
          filas={yaCargadas}
        />
      )}
    </div>
  );
}

function ListaDeFilas({ titulo, filas }: { titulo: string; filas: FilaRevisadaDTO[] }) {
  return (
    <div className="space-y-2">
      <h3 className="text-lg font-bold text-tinta">{titulo}</h3>
      <ul className="divide-y divide-borde rounded-control border-2 border-borde">
        {filas.map((f) => (
          <FilaRevisada key={f.numero} fila={f} />
        ))}
      </ul>
    </div>
  );
}

function FilasPlegadas({ titulo, filas }: { titulo: string; filas: FilaRevisadaDTO[] }) {
  return (
    <details className="rounded-control border-2 border-borde">
      <summary className="flex min-h-12 cursor-pointer items-center px-4 py-2 text-base font-semibold text-tinta">
        {titulo}
      </summary>
      <ul className="divide-y divide-borde border-t-2 border-borde">
        {filas.map((f) => (
          <FilaRevisada key={f.numero} fila={f} />
        ))}
      </ul>
    </details>
  );
}

function FilaRevisada({ fila }: { fila: FilaRevisadaDTO }) {
  return (
    <li className="space-y-1 px-4 py-3 text-base">
      <p className="wrap-anywhere text-tinta">
        <span className="font-semibold">Fila {fila.numero}</span>
        {" · "}
        {fila.misionero ?? "Sólo una imagen"}
      </p>
      {fila.imagen && (
        <p className="text-tinta-suave">
          Imagen: <span className="font-mono">{fila.imagen}</span>
        </p>
      )}
      {fila.yaCargada && <Insignia>Ya cargada, se saltea</Insignia>}
      {fila.errores.map((e) => (
        <p key={e} className="flex items-start gap-2 font-semibold text-peligro">
          <span aria-hidden>✕</span>
          {e}
        </p>
      ))}
      {fila.avisos.map((a) => (
        <p key={a} className="flex items-start gap-2 text-aviso-tinta">
          <span aria-hidden>▲</span>
          {a}
        </p>
      ))}
    </li>
  );
}

export function cantidad(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

export function hayQueCargar(t: TotalesDeCargaDTO): boolean {
  return t.misioneros + t.imagenesNuevas + t.entregas > 0;
}

export function salteadas(n: number): string {
  return n === 1
    ? "1 fila ya estaba cargada y se saltea."
    : `${n} filas ya estaban cargadas y se saltean.`;
}

export function resumen(t: TotalesDeCargaDTO, verbo: string): string {
  const partes: string[] = [];
  if (t.misioneros > 0) partes.push(cantidad(t.misioneros, "Misionero", "Misioneros"));
  if (t.imagenesNuevas > 0) {
    partes.push(cantidad(t.imagenesNuevas, "imagen nueva", "imágenes nuevas"));
  }
  if (t.entregas > 0) partes.push(cantidad(t.entregas, "entrega", "entregas"));
  const lista =
    partes.length === 1
      ? partes[0]
      : `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}`;
  return `${verbo} ${lista}.`;
}
