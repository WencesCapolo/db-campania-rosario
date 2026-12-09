import { enNombreDe } from "@/db/unidad-de-trabajo";
import type { CurrentUser } from "@/modules/user/user.types";
import type { Role } from "@/modules/user/user.schema";
import {
  InvitacionRepository,
  esInvitacionPendienteRepetida,
} from "@/modules/invitacion/invitacion.repository";
import { motivosParaNoInvitar } from "@/modules/invitacion/invitacion.guardas";
import {
  camposDeInvitacionSchema,
  invitarSchema,
  type InvitarInput,
} from "@/modules/invitacion/invitacion.types";
import { TerritorioRepository } from "@/modules/territorio/territorio.repository";
import {
  administraRol,
  exigirPuedeInvitar,
  exigirPuedeInvitarAlRol,
  rolesAsignables,
} from "@/lib/authorization/capacidades";
import { ROLE_LABELS, llevaDiocesis } from "@/lib/permissions";
import { ROLE_HIERARCHY } from "@/db/schema/users";
import { ConflictoError, ValidacionError } from "@/lib/errors";
import { claveDeTitulo, escribirLibro, type FilaLeida, type HojaDeSalida } from "./planilla.libro";
import {
  Resolutor,
  etiquetaDeTerritorio,
  iguales,
  leerFilas,
  textoDe,
} from "./planilla.lectura";
import {
  COLUMNAS_DE_INVITACION,
  HOJA_DE_INVITACIONES,
  MAXIMO_DE_FILAS,
  type InvitacionRevisadaDTO,
  type RevisionDeInvitacionesDTO,
} from "./planilla.types";

/**
 * Invitar en tanda — ADR 0018.
 *
 * Unas cincuenta cuentas, cada una con su Diócesis/Localidad, de a una son una
 * tarde de errores de tipeo. Esto las trae de una planilla con los pasos de la
 * de Misioneros (ADR 0017): se revisa sin escribir, y sólo una planilla sin
 * errores se carga, entera, en una transacción.
 *
 * Cada fila es la misma Invitación que la del formulario, con las mismas
 * reglas: el esquema `invitarSchema`, el rango de `exigirPuedeInvitarAlRol` y
 * `motivosParaNoInvitar`. Escribe con `InvitacionRepository`; el Enlace de
 * invitación de cada una se copia de la lista, como siempre.
 */
export class PlanillaDeInvitacionesService {
  /** La plantilla: el Rol ofrece sólo los que el Actor reparte. */
  static async plantilla(actor: CurrentUser): Promise<Buffer> {
    exigirPuedeInvitar(actor, "PlanillaDeInvitacionesService.plantilla");

    const roles = rolesAsignables(actor.role).map((r) => ROLE_LABELS[r]);
    const territorios = (await TerritorioRepository.findDiocesisLocalidades()).map((t) =>
      etiquetaDeTerritorio(t.diocesis.nombre, t.provincia.nombre)
    );
    const rango = (columna: string, n: number) =>
      `Listas!$${columna}$1:$${columna}$${Math.max(n, 1)}`;

    const invitaciones: HojaDeSalida = {
      nombre: HOJA_DE_INVITACIONES,
      filasParaLlenar: MAXIMO_DE_FILAS,
      filas: [],
      columnas: [
        {
          titulo: COLUMNAS_DE_INVITACION.email,
          ancho: 34,
          obligatoria: true,
          ayuda: "El correo con el que va a entrar: con un Gmail, entra con Google.",
        },
        {
          titulo: COLUMNAS_DE_INVITACION.rol,
          ancho: 26,
          obligatoria: true,
          lista: rango("A", roles.length),
        },
        {
          titulo: COLUMNAS_DE_INVITACION.diocesis,
          ancho: 34,
          lista: rango("B", territorios.length),
          ayuda:
            "Obligatoria para Responsable Diocesano y Dirigente Joven: es la única " +
            "que van a ver y cargar. Vacía para los demás.",
        },
      ],
    };

    const comoLlenarla: HojaDeSalida = {
      nombre: "Cómo llenarla",
      columnas: [{ titulo: "Cómo llenar la planilla", ancho: 110 }],
      filas: [
        ["Una fila por persona, en la hoja «Invitaciones»: su correo, su Rol y, si carga registros, su Diócesis/Localidad."],
        ["Al subirla, el sistema revisa cada fila y dice qué corregir. Si alguna tiene un error no se invita a nadie: corregí la planilla y volvé a subirla."],
        ["Después, el Enlace de invitación de cada una se copia de la lista de Usuarios, como el de una invitación hecha a mano."],
        [`Hasta ${MAXIMO_DE_FILAS} filas por planilla.`],
      ],
    };

    const hojaDeListas: HojaDeSalida = {
      nombre: "Listas",
      oculta: true,
      columnas: ["A", "B"].map((titulo) => ({ titulo, ancho: 34 })),
      filas: Array.from({ length: Math.max(roles.length, territorios.length) }, (_, i) => [
        roles[i] ?? null,
        territorios[i] ?? null,
      ]),
    };

    return escribirLibro([invitaciones, comoLlenarla, hojaDeListas]);
  }

  /** Lee la planilla y dice, fila por fila, a quién se invitaría y qué está mal. */
  static async revisar(
    actor: CurrentUser,
    archivo: Buffer
  ): Promise<RevisionDeInvitacionesDTO> {
    exigirPuedeInvitar(actor, "PlanillaDeInvitacionesService.revisar");
    return (await PlanillaDeInvitacionesService.planificar(actor, archivo)).revision;
  }

  /**
   * Invita a todos los de la planilla, o a nadie. Se revisa otra vez contra la
   * base de ahora; primero el rol de cada fila con `exigirPuedeInvitarAlRol`,
   * para que una planilla fuera del rango sea una denegación registrada.
   * Devuelve cuántas Invitaciones se crearon.
   */
  static async importar(actor: CurrentUser, archivo: Buffer): Promise<number> {
    return enNombreDe(actor, async () => {
      const operacion = "PlanillaDeInvitacionesService.importar";
      exigirPuedeInvitar(actor, operacion);
      const { revision, invitaciones, roles } = await PlanillaDeInvitacionesService.planificar(
        actor,
        archivo
      );

      for (const rol of roles) exigirPuedeInvitarAlRol(actor, rol, operacion);

      if (!revision.lista) {
        throw new ValidacionError(
          "La planilla tiene errores, así que no se invitó a nadie. Revisala de nuevo."
        );
      }

      try {
        await InvitacionRepository.crearVarias(
          invitaciones.map((i) => ({
            email: i.email,
            rol: i.rol,
            diocesisLocalidadId: i.diocesisLocalidadId ?? null,
            invitadaPorId: actor.id,
          }))
        );
      } catch (error) {
        if (esInvitacionPendienteRepetida(error)) {
          throw new ConflictoError(
            "Mientras tanto alguien invitó a uno de estos correos. No se invitó a " +
              "nadie: revisá la planilla de nuevo."
          );
        }
        throw error;
      }

      return invitaciones.length;
    });
  }

  /**
   * La revisión y lo que se escribiría, en una sola función: lo que se muestra
   * y lo que se carga no pueden contar historias distintas.
   */
  private static async planificar(
    actor: CurrentUser,
    archivo: Buffer
  ): Promise<{
    revision: RevisionDeInvitacionesDTO;
    invitaciones: InvitarInput[];
    roles: Role[];
  }> {
    const hoja = await leerFilas(archivo, HOJA_DE_INVITACIONES, [
      COLUMNAS_DE_INVITACION.email,
      COLUMNAS_DE_INVITACION.rol,
    ]);
    if ("error" in hoja) {
      return {
        revision: { filas: [], errores: [hoja.error], lista: false },
        invitaciones: [],
        roles: [],
      };
    }

    const territorios = await Resolutor.deLosVigentes();
    const filas = hoja.filas.map((f) => leerFila(f, actor, territorios));

    // El mismo correo en dos filas es un error en las dos: no se sabe cuál
    // rol o cuál Diócesis/Localidad se quiso.
    const filasPorEmail = new Map<string, number[]>();
    for (const { email, dto } of filas) {
      if (email) filasPorEmail.set(email, [...(filasPorEmail.get(email) ?? []), dto.numero]);
    }
    const motivos = await motivosParaNoInvitar([...filasPorEmail.keys()]);
    for (const f of filas) {
      const email = f.email;
      if (!email) continue;
      const repetida = filasPorEmail.get(email) ?? [];
      if (repetida.length > 1) {
        f.dto.errores.push(`${email} está en más de una fila (${repetida.join(", ")}).`);
      }
      const motivo = motivos.get(email);
      if (motivo) f.dto.errores.push(motivo);
    }

    return {
      revision: {
        filas: filas.map((f) => f.dto),
        errores: [],
        lista: filas.every((f) => f.dto.errores.length === 0),
      },
      invitaciones: filas.flatMap((f) =>
        f.invitacion && f.dto.errores.length === 0 ? [f.invitacion] : []
      ),
      roles: filas.flatMap((f) => (f.dto.rol ? [f.dto.rol] : [])),
    };
  }
}

/**
 * Una fila por sí sola, pasada por el esquema del formulario. El correo es null
 * cuando no es uno; la invitación, cuando el esquema no la deja armar. Lo que
 * necesita la base o las otras filas lo agrega `planificar`.
 */
function leerFila(
  fila: FilaLeida,
  actor: CurrentUser,
  territorios: Resolutor
): { dto: InvitacionRevisadaDTO; email: string | null; invitacion: InvitarInput | null } {
  const texto = (c: keyof typeof COLUMNAS_DE_INVITACION) =>
    textoDe(fila.celdas.get(claveDeTitulo(COLUMNAS_DE_INVITACION[c])));
  const errores: string[] = [];

  const textoDeRol = texto("rol");
  const rol = textoDeRol ? rolDe(textoDeRol) : null;
  if (!textoDeRol) {
    errores.push("Falta el Rol.");
  } else if (!rol) {
    errores.push(`«${textoDeRol}» no es un Rol. Elegilo de la lista.`);
  } else if (!administraRol(actor.role, rol)) {
    errores.push(`Tu usuario no puede invitar a un ${ROLE_LABELS[rol]}.`);
  }

  const textoDeDiocesis = texto("diocesis");
  let diocesis: { id: string; etiqueta: string } | null = null;
  if (textoDeDiocesis && rol && !llevaDiocesis(rol)) {
    errores.push(`Un ${ROLE_LABELS[rol]} no lleva Diócesis/Localidad: dejala vacía.`);
  } else if (textoDeDiocesis) {
    const resuelto = territorios.resolver(textoDeDiocesis);
    if ("error" in resuelto) errores.push(resuelto.error);
    else diocesis = resuelto.territorio;
  }

  const textoDeEmail = texto("email") ?? "";
  const email = camposDeInvitacionSchema.shape.email.safeParse(textoDeEmail);
  if (!email.success) errores.push(...email.error.issues.map((i) => i.message));

  let invitacion: InvitarInput | null = null;
  if (rol && email.success) {
    const datos = invitarSchema.safeParse({
      email: email.data,
      rol,
      // Una que no se encontró ya tiene su error, más preciso que «elegí una».
      diocesisLocalidadId: diocesis?.id ?? (textoDeDiocesis ? "-" : undefined),
    });
    if (datos.success) invitacion = datos.data;
    else errores.push(...datos.error.issues.map((i) => i.message));
  }

  return {
    dto: {
      numero: fila.numero,
      email: email.success ? email.data : textoDeEmail,
      rol,
      diocesis: diocesis?.etiqueta ?? null,
      errores,
      avisos: [],
    },
    email: email.success ? email.data : null,
    invitacion,
  };
}

/** «Responsable Diocesano», como viene del desplegable, o el valor del enum. */
function rolDe(texto: string): Role | null {
  return (
    ROLE_HIERARCHY.find((r) => iguales(ROLE_LABELS[r], texto) || iguales(r, texto)) ?? null
  );
}
