# Una cuenta por Diócesis/Localidad: cada uno lee y escribe sólo la suya

2026-12-09. Reemplaza ADR 0016 en lo que tiene de alcance: vuelve a haber territorio en los dos rols que cargan, y ahora acota también las lecturas. Toca ADR 0011 en lo que dice del Buzón compartido. Migración 0019.

## Lo que pasó

ADR 0016 sacó el alcance territorial porque nadie había armado las cuentas por territorio: en producción había 3 admin, 3 asesores y ningún Usuario de los rols territoriales. Dos Buzones compartidos, uno por función, con escritura en todo el país.

El 2026-11-25 la Campaña pidió lo contrario, y esta vez con las cuentas en la mano: **un Usuario por Responsable Diocesano**, cada uno con su Gmail, unas 53. Confirmado el 2026-12-09:

- **Leen y escriben sólo su Diócesis/Localidad.**
- **No se entrega una imagen a un Misionero de otra Diócesis/Localidad.**
- **No queda ningún Buzón compartido**, ni para Responsable Diocesano ni para Dirigente Joven.

## La decisión

| Rol | Cuenta | Lee | Escribe | Configura |
|---|---|---|---|---|
| `admin` | personal | el país | todo | sí |
| `asesor_nacional` | personal | el país | todo | sí |
| `responsable_diocesano` | personal, **una Diócesis/Localidad** | su Diócesis/Localidad | Peregrinas de todas las Modalidades, Misioneros, Asignaciones de su Diócesis/Localidad | no |
| `dirigente_joven` | personal, **una Diócesis/Localidad** | su Diócesis/Localidad | Peregrinas `JOV`, Misioneros, Asignaciones de imágenes `JOV`, de su Diócesis/Localidad | no |

- **El territorio de un Usuario es una Diócesis/Localidad, y es obligatorio para los dos rols que cargan.** Vuelve `diocesis_localidad_id` a `users` y a `invitacion`, con un `check` que lo exige para `responsable_diocesano` y `dirigente_joven` y lo prohíbe para los otros dos. Un Usuario de carga sin territorio no existe, así que no hay que decidir qué ve.
- **Vuelve un alcance de lectura, como filtro forzado.** No se rehízo el `Alcance` de `ea4a303`, que viajaba como parámetro por cada lectura de cada repositorio: los repositorios ya filtran por Diócesis/Localidad, así que el servicio pasa los filtros por `acotarALaDiocesis` y un registro suelto por `exigirDiocesis`, los dos en `capacidades.ts`. Un Actor territorial lee las Peregrinas y los Misioneros de su Diócesis/Localidad; admin y Asesor Nacional, el país. Lo deriva el servicio del Actor, nunca lo elige la pantalla (ADR 0001).
- **Una escritura controla sus dos puntas**, como la Modalidad: crear o editar una Peregrina o un Misionero exige que la Diócesis/Localidad que tiene *y* la que se le da sean la del Actor. Un Responsable no puede mudar nada fuera de la suya; eso lo hace un admin o un Asesor Nacional. La regla vive en `capacidades.ts`, al lado de `exigirModalidad`, y registra la denegación igual.
- **Imagen y Tenedor, en la misma Diócesis/Localidad.** `asignar` y `entregar` rechazan una entrega cruzada **para todos los rols**, admin incluido, porque es una regla de la Campaña y no un permiso. Un Matrimonio comparte territorio, así que se compara el suyo.
- **Mudar a quien tiene una imagen, o una imagen que alguien tiene**, se rechaza mientras la Asignación esté abierta: la entrega cruzada aparecería por la puerta de atrás. Primero se devuelve.
- **El Dirigente Joven pasa a ser uno por Diócesis/Localidad.** Lee su Diócesis/Localidad, todas las Modalidades; escribe sólo `JOV` en ella. Las dos reglas se suman: `exigirModalidad` y la del territorio.
- **Los Buzones compartidos se dan de baja en la migración**, y sus invitaciones pendientes se revocan: no tienen territorio, y el `check` no los admite activos. Nada de lo cargado se pierde: las Asignaciones registradas por esos Usuarios siguen resolviendo, porque un Usuario de baja no se destruye. Reactivar uno exige darle antes una Diócesis/Localidad.
- **Invitar en tanda.** 53 invitaciones de a una, cada una con su Diócesis/Localidad, es una tarde de errores de tipeo. En Usuarios, «Invitar con una planilla» baja una plantilla (Correo, Rol y Diócesis/Localidad, los dos últimos con desplegable), la revisa fila por fila sin escribir, y al confirmar la revisa otra vez e invita a todos o a nadie, en una transacción, como la planilla de Misioneros (ADR 0017). Cada fila es la misma Invitación que la del formulario: el mismo `invitarSchema`, la misma regla de rango (`exigirPuedeInvitarAlRol`, en `capacidades.ts`), la Diócesis/Localidad vigente y resuelta por nombre como en la otra planilla, y el mismo `motivosParaNoInvitar` para un correo que ya tiene Usuario o invitación pendiente; un correo repetido en la planilla es un error en sus dos filas. El Enlace de invitación de cada una se copia de la lista, como siempre. Vive en `planilla.invitaciones.service.ts`, al final de la cadena de imports.

## Consecuencias

- **«Registrada por» vuelve a decir quién y dónde.** Con cuentas personales, la Asignación nombra a una persona. La prohibición de CONTEXT.md de presentar al registrador como persona se levanta para las registradas desde ahora; las viejas, hechas desde un Buzón compartido, siguen diciendo sólo el rol.
- **El Tablero se acota.** Las cifras de un Actor territorial son las de su Diócesis/Localidad. Cada agregado gana el predicado de territorio, y `tablero.planes.test.ts` tiene que medirlo otra vez (ADR 0007): `peregrina_diocesis_localidad_idx` y `misionero_diocesis_localidad_idx` existen, pero sólo cuenta el plan.
- **Un Código repetido puede ser de otra Diócesis.** La regla sigue siendo «el Código no existe en ningún lado» (ADR 0013), así que la negativa nombra el Código aunque el Actor no pueda ver la imagen. Un Código no es un secreto; esconderlo dejaría a alguien sin saber por qué no puede guardar.
- **Los historiales pueden tener huecos.** Un Misionero que tuvo una imagen ahora registrada en otra Diócesis/Localidad (mudada por un admin) muestra ese período con la Identificación y sin enlace. Es lo que ADR 0016 quería evitar, y se acepta porque la Campaña eligió el límite.
- **Las listas de selección vuelven a ser la Diócesis/Localidad propia** para los rols territoriales, y los filtros de territorio, inútiles para ellos, no se muestran.
- **Entrar no cambia.** Enlace al correo o Google (ADR 0011). Con un Gmail personal, Google es lo más corto.
- **`capacidades.test.ts`** gana la mitad negativa de cada regla nueva: leer, escribir, mudar y entregar fuera de la Diócesis/Localidad propia, rechazado y sin tocar el registro.

## Opciones consideradas

- **Acotar sólo las escrituras**, leyendo el país como en ADR 0016. Más barato y sin huecos en los historiales. Descartado por la Campaña: «leen y escriben sólo su diócesis».
- **Permitir la entrega entre Diócesis a admin y Asesor Nacional.** Descartado: la regla es de la Campaña y no de un permiso; quien necesite cruzar muda al Misionero o a la imagen, sin nada a cargo.
- **Varias Diócesis/Localidades por Usuario.** No se pidió. Si aparece un Responsable de dos, se le hacen dos cuentas o se vuelve a decidir.
