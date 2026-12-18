"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * La barra de navegación. Es cliente sólo por `usePathname`, para marcar la ruta
 * actual; los permisos ya vienen decididos por props. Los destinos llevan borde y
 * el actual va relleno además de `aria-current`, para quien no distingue colores.
 */

type Props = {
  nombre: string;
  rol: string;
  puedeAdministrar: boolean;
  /** `?modalidad=JOV` para quien carga una sola, o "" (ADR 0016). */
  filtroPropio: string;
};

function destinos({ puedeAdministrar, filtroPropio }: Props) {
  return [
    // El tablero se llega desde acá y no desde Inicio: Inicio son las tres cosas
    // que alguien vino a cargar, y las cifras no son una de ellas — pero son la
    // primera cosa que abre un Asesor Nacional, así que tienen que estar a un
    // toque desde cualquier pantalla.
    // Quien carga una sola Modalidad llega con ella filtrada, y la puede sacar:
    // el filtro es una comodidad, no un límite (ADR 0016).
    { ruta: "/tablero", href: `/tablero${filtroPropio}`, texto: "Información General" },
    // Usuarios y Territorio son la configuración, y los mismos dos rols la hacen
    // (ADR 0016): a quien carga registros no se le ofrece un destino que sólo
    // lo rechazaría.
    ...(puedeAdministrar
      ? [
          { ruta: "/admin/users", href: "/admin/users", texto: "Usuarios" },
          {
            ruta: "/admin/territorio",
            href: "/admin/territorio",
            texto: "Territorio",
          },
          { ruta: "/admin/cambios", href: "/admin/cambios", texto: "Cambios" },
        ]
      : []),
  ];
}

const DESTINO =
  "inline-flex min-h-12 items-center rounded-marco border-2 px-4 text-base font-semibold no-underline";

const TONOS = {
  /* El actual: relleno azul, borde azul. Blanco encima da 10:1. */
  actual: "border-azul bg-azul text-white",
  /* Los otros: encuadrados y en azul sobre papel, 10:1, con el borde a 4.5:1. El
     hover cambia el fondo, pero no es el único aviso de que esto se toca — el
     borde ya está ahí sin que nadie pase por encima. */
  otro: "border-borde-suave bg-papel text-azul hover:bg-lienzo",
};

export function Barra(props: Props) {
  const pathname = usePathname();

  return (
    <header className="border-b-2 border-borde bg-papel">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-3 px-5 py-3">
        {/* El logo oficial de la Campaña. Ya trae el nombre escrito, así que el
            `alt` es lo que el link dice: lleva a Inicio. */}
        <Link
          href="/dashboard"
          className="inline-flex min-h-12 items-center rounded-marco px-1 no-underline"
        >
          <Image
            src="/logo-campania.png"
            alt="Campaña del Rosario — Inicio"
            width={660}
            height={202}
            priority
            className="h-14 w-auto shrink-0"
          />
        </Link>

        <nav aria-label="Secciones" className="ml-auto flex flex-wrap items-center gap-2">
          {destinos(props).map(({ ruta, href, texto }) => {
            const actual = pathname.startsWith(ruta);

            return (
              <Link
                key={href}
                href={href}
                aria-current={actual ? "page" : undefined}
                className={`${DESTINO} ${actual ? TONOS.actual : TONOS.otro}`}
              >
                {texto}
              </Link>
            );
          })}
        </nav>

        {/* Separado por una regla y no por aire: el aire ya lo usan los destinos, y
            sin la regla el nombre propio se lee como un cuarto lugar a dónde ir. */}
        <span className="border-l-2 border-borde-suave pl-4 text-base leading-tight">
          <span className="block font-semibold text-tinta">{props.nombre}</span>
          <span className="block text-sm text-tinta-suave">{props.rol}</span>
        </span>
      </div>

      {/* El filete dorado del sitio, al pie y *adentro* del borde: el canto de abajo
          lo sigue dibujando `borde` (3.8:1), que es lo que pide delimitar una
          región. El dorado no delimita nada — #ac954f da 2.9:1 sobre papel. */}
      <span aria-hidden className="block h-1 bg-oro" />
    </header>
  );
}
