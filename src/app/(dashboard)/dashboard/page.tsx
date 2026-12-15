import Image from "next/image";
import Link from "next/link";
import { getCurrentUser } from "@/lib/get-current-user";
import { filtroPropio } from "@/lib/authorization/capacidades";

/**
 * Inicio — tres botones, y nada más: un hub y no un tablero. «Entregar una imagen»
 * va último y relleno porque es el único que tiene consecuencias.
 */

type Acceso = {
  href: string;
  titulo: string;
  descripcion: string;
  principal: boolean;
};

// El listado abre con la Modalidad de quien la tiene propia (ADR 0016).
const accesos = (filtro: string): Acceso[] => [
  {
    href: `/peregrina${filtro}`,
    titulo: "Peregrinas",
    descripcion: "Buscar una imagen y ver dónde está",
    principal: false,
  },
  {
    href: "/misionero",
    titulo: "Misioneros",
    descripcion: "Buscar una persona y ver qué tiene",
    principal: false,
  },
  {
    href: "/asignacion/new",
    titulo: "Entregar una imagen",
    descripcion: "Registrar que una imagen cambió de manos",
    principal: true,
  },
];

/*
 * La punta de flecha. Es geometría y no un glifo tipográfico, así que se ve igual
 * en cualquier fuente instalada, y va `aria-hidden` porque el link ya dice a dónde
 * lleva: es refuerzo de que esto se toca, no una segunda cosa que leer.
 */
function Punta({ className }: { className: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="m9 5 7 7-7 7" />
    </svg>
  );
}

export const dynamic = "force-dynamic";

export default async function Page() {
  const actor = await getCurrentUser();
  const destinos = accesos(filtroPropio(actor.role));

  return (
    /* Centrado óptico: el `pb-28` de más sube la tarjeta, porque el centro exacto
       se lee como caída; `pt-6` es el piso cuando la pantalla es más baja. */
    <div className="flex flex-1 items-center justify-center bg-lienzo px-5 pt-6 pb-28">
      <main className="w-full max-w-xl">
        <div className="overflow-hidden rounded-marco border-2 border-borde-suave bg-papel">
          <header className="border-b-2 border-borde-suave bg-lienzo px-5 pt-10 pb-7 text-center sm:px-6">
            {/* El retrato del Padre Pozzobón: identidad y no dato, así que va
                oculto al lector de pantalla. El PNG ya trae su marco. */}
            <Image
              src="/pozzobon.png"
              alt=""
              width={320}
              height={320}
              priority
              aria-hidden
              className="mx-auto h-20 w-20"
            />

            <p className="mt-5 text-xs font-semibold tracking-[0.22em] text-oro-tinta uppercase sm:text-sm">
              Campaña del Rosario
            </p>

            <h1 className="mt-3 font-stretch-condensed text-4xl leading-tight font-bold text-azul sm:text-5xl">
              ¿Qué querés hacer?
            </h1>

            {/* El filete dorado del sitio, corto y centrado: acá cierra el
                encabezado en lugar de separar dos bloques del mismo ancho. Es
                decoración y no lleva nada encima — #ac954f da 2.9:1, que no
                alcanza ni para una regla que diga algo. */}
            <hr className="mx-auto mt-7 w-16 border-t-4 border-oro" />
          </header>

          <ul>
            {destinos.map((acceso, i) => (
              <li
                key={acceso.href}
                className={i > 0 ? "border-t-2 border-borde-suave" : undefined}
              >
                <Link
                  href={acceso.href}
                  className={`flex min-h-24 items-center gap-5 px-5 py-5 no-underline sm:px-6 ${
                    acceso.principal
                      ? "bg-azul hover:bg-azul-noche"
                      : "hover:bg-lienzo"
                  }`}
                >
                  <span className="flex flex-1 flex-col gap-1">
                    <span
                      className={`font-stretch-condensed text-2xl leading-tight font-bold ${
                        acceso.principal ? "text-white" : "text-azul"
                      }`}
                    >
                      {acceso.titulo}
                    </span>
                    <span
                      className={`text-base leading-snug ${
                        acceso.principal ? "text-white" : "text-tinta-suave"
                      }`}
                    >
                      {acceso.descripcion}
                    </span>
                  </span>

                  <Punta
                    className={`h-6 w-6 shrink-0 ${
                      acceso.principal ? "text-white" : "text-azul"
                    }`}
                  />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </main>
    </div>
  );
}
