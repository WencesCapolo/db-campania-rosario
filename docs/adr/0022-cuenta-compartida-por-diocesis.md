# Una cuenta por Diócesis/Localidad, compartida por su Responsable y sus jóvenes

2026-12-15. Corrige ADR 0018 en lo que tiene de personal: la cuenta sigue siendo una por Diócesis/Localidad, pero ya no es de una persona. Sin migración.

## Lo que pasó

ADR 0018 armó cuentas personales: un Usuario por Responsable Diocesano y otro por Dirigente Joven, cada uno con su Gmail. El 2026-12-12 el equipo EAN, por el P. José María Iturrería, decidió otra cosa:

> Se hará 1 solo gmail por diocesis. Es decir, tendremos 1 gmail para cada responsable diocesano solamente. No habrá para los jovenes aparte. Se usará el mismo gmail que el responsable diocesano (lo compartiran).

## La decisión

- **Una cuenta por Diócesis/Localidad, con rol `responsable_diocesano`.** Su Buzón es un Gmail de la diócesis, que usan el Responsable y los jóvenes. Conviene uno creado para esto y no el personal de nadie: compartir la cuenta es compartir el correo.
- **`dirigente_joven` ya no se da.** Ni por invitación ni por cambio de rol: `exigirRolQueSeDa` en `capacidades.ts` lo rechaza y `rolesAsignables` no lo ofrece. Sigue en el enum y sigue funcionando para una cuenta que ya lo tenga, que conserva su rol, puede cambiar de Diócesis/Localidad, pasar a otro rol o darse de baja. Sacarlo del enum de Postgres cuesta una migración y cierra la puerta a volver atrás.
- **Nada más cambia.** Leer y escribir sólo la propia Diócesis/Localidad, la entrega dentro de la misma, el registro de cambios: todo sigue como en ADR 0018 y 0020.

## Consecuencias

- **Los jóvenes cargan todas las Modalidades.** Con la cuenta del Responsable escriben lo que él escribe; la regla «sólo `JOV`» de `exigirModalidad` queda sin nadie a quien aplicarse. Es lo que la Campaña eligió.
- **El registro dice qué cuenta, no qué persona.** El registro de cambios (ADR 0020) y «Registrada por» nombran a la cuenta de una diócesis, que pueden ser varias personas. Vuelve la regla de antes de ADR 0018: ningún texto de pantalla presenta al registrador como una persona. `registro()` en `src/lib/formato.ts` dice «registrada en la plataforma» y no nombra a nadie; la pantalla Cambios avisa que la cuenta de una diócesis es compartida. Se sigue pudiendo recuperar lo que se borró o cambió: lo que se pierde es saber quién de la diócesis fue.
- **Quien deja de participar no se va solo.** Hay que cambiar la clave del Gmail; una sesión ya abierta en la plataforma dura hasta que vence.
- **Dos personas a la vez con la misma cuenta** pueden entrar; si editan el mismo registro, queda lo que guardó el último.
- **`capacidades.test.ts`** gana la mitad negativa: invitar a un Dirigente Joven se rechaza y no deja invitación.

## Opciones consideradas

- **Una cuenta para el Responsable y otra compartida para los jóvenes de la diócesis, con `dirigente_joven`.** Mantenía la regla `JOV` y separaba el registro en dos. Descartado por la Campaña: un solo Gmail por diócesis.
- **Sacar `dirigente_joven` del código.** Más limpio, pero una migración y una decisión que la Campaña ya cambió dos veces (ADR 0016, 0018). Se deja dormido.
