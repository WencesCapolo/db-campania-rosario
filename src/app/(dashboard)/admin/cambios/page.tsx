import Link from "next/link";
import { getCambiosPaginadosAction } from "@/modules/cambio/cambio.router";
import {
  OPERACION_LABELS,
  TABLA_LABELS,
  TABLAS_AUDITADAS,
  filtrosDeCambiosSchema,
  type CambioDTO,
  type TablaAuditada,
} from "@/modules/cambio/cambio.types";
import type { OperacionDeCambio } from "@/modules/cambio/cambio.schema";
import { CLAVE_DE_PAGINA, paginaDesdeParams } from "@/lib/paginacion";
import { fechaYHora } from "@/lib/formato";
import Insignia, { type TonoDeInsignia } from "@/components/Insignia";
import Paginador from "@/components/Paginador";
import { Vacio } from "@/components/EstadosAsincronicos";

/**
 * El registro de cambios — ADR 0020. Lo que cada escritura dejó, del más nuevo
 * al más viejo, para encontrar un error y copiar a mano lo que había antes.
 * La negativa a quien no configura la da el servicio y la muestra `error.tsx`.
 */

const TONO_POR_OPERACION: Record<OperacionDeCambio, TonoDeInsignia> = {
  alta: "exito",
  edicion: "neutro",
  borrado: "alerta",
};

const CHIP =
  "inline-flex min-h-12 items-center gap-2 rounded-control border-2 border-borde-fuerte px-4 text-base font-semibold no-underline";

export const dynamic = "force-dynamic";

export default async function CambiosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const tablaPedida = Array.isArray(params.tabla) ? params.tabla[0] : params.tabla;
  const filtros = filtrosDeCambiosSchema.parse({ tabla: tablaPedida });
  const pagina = await getCambiosPaginadosAction(filtros, paginaDesdeParams(params));

  const href = (tabla: TablaAuditada | undefined, n = 1) => {
    const query = new URLSearchParams();
    if (tabla) query.set("tabla", tabla);
    if (n > 1) query.set(CLAVE_DE_PAGINA, String(n));
    const texto = query.toString();
    return texto ? `/admin/cambios?${texto}` : "/admin/cambios";
  };

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-5 py-6">
      <header>
        <h1 className="text-3xl font-bold text-tinta">Registro de cambios</h1>
        <p className="mt-1 text-base text-tinta-suave">
          Cada alta, edición y borrado, con la cuenta que lo hizo y qué había antes. La cuenta de una diócesis la comparten su Responsable y sus jóvenes.
        </p>
      </header>

      <nav aria-label="Mostrar" className="flex flex-wrap gap-2">
        {[undefined, ...TABLAS_AUDITADAS].map((tabla) => {
          const elegida = tabla === filtros.tabla;
          return (
            <Link
              key={tabla ?? "todo"}
              href={href(tabla)}
              aria-current={elegida ? "true" : undefined}
              className={`${CHIP} ${elegida ? "bg-tinta text-papel" : "bg-papel text-tinta hover:bg-fondo"}`}
            >
              {elegida && <span aria-hidden>✓</span>}
              {tabla ? TABLA_LABELS[tabla] : "Todo"}
            </Link>
          );
        })}
      </nav>

      {pagina.filas.length === 0 ? (
        <Vacio
          titulo="No hay cambios"
          mensaje={
            filtros.tabla
              ? "Nada registrado para esto todavía. Probá con «Todo»."
              : "Todavía no se registró ningún cambio."
          }
        />
      ) : (
        <ol className="space-y-4">
          {pagina.filas.map((c) => (
            <Cambio key={c.id} cambio={c} />
          ))}
        </ol>
      )}

      <Paginador
        pagina={pagina.pagina}
        paginas={pagina.paginas}
        total={pagina.total}
        porPagina={pagina.porPagina}
        unidad="cambios"
        href={(n) => href(filtros.tabla, n)}
      />
    </main>
  );
}

function Cambio({ cambio: c }: { cambio: CambioDTO }) {
  const entidad = TABLA_LABELS[c.tabla as TablaAuditada] ?? c.tabla;
  const datos = c.despues ?? c.antes;

  return (
    <li className="space-y-3 rounded-tarjeta border-2 border-borde bg-papel px-5 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <Insignia tono={TONO_POR_OPERACION[c.operacion]}>
          {OPERACION_LABELS[c.operacion]}
        </Insignia>
        <span className="text-lg font-bold text-tinta">{entidad}</span>
        <span className="text-base text-tinta-suave">{fechaYHora(c.en)}</span>
      </div>

      <p className="text-base text-tinta">
        {c.usuario ?? "Fuera de la plataforma, directo en la base"}
      </p>

      {c.campos.length > 0 && (
        <dl className="space-y-1 text-base">
          {c.campos.map((campo) => (
            <div key={campo.campo} className="break-words">
              <dt className="inline font-semibold text-tinta">{campo.campo}: </dt>
              <dd className="inline text-tinta">
                {valor(campo.antes)} → {valor(campo.despues)}
              </dd>
            </div>
          ))}
        </dl>
      )}

      <details>
        <summary className="inline-flex min-h-12 cursor-pointer items-center font-semibold text-accion">
          {c.operacion === "borrado" ? "Ver lo que se borró" : "Ver la fila completa"}
        </summary>
        <pre className="mt-2 overflow-x-auto rounded-control border-2 border-borde bg-fondo p-3 text-sm text-tinta">
          {JSON.stringify(datos, null, 2)}
        </pre>
        <p className="mt-2 text-sm text-tinta-suave">Id: {c.filaId}</p>
      </details>
    </li>
  );
}

function valor(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  return typeof v === "string" ? v : JSON.stringify(v);
}
