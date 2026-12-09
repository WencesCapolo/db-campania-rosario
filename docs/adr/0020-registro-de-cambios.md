# Un registro de cambios: quién, cuándo, qué había antes y qué quedó

2026-12-09. Migración 0018.

## Lo que pasó

La Campaña pidió poder «recuperar archivos históricos de los últimos diez días» por si alguien comete un error grave o borra por error. Se ofrecieron tres niveles: la recuperación a un momento de Neon, una copia diaria navegable, o un registro de cambios. La respuesta: **alcanza con un registro bien armado**; la recuperación la hace el administrador técnico a mano, con el registro y con Neon.

Con cuentas personales (ADR 0018), un registro puede por fin decir *quién*.

## La decisión

- **Una tabla, `cambio`**: cuándo, el Usuario, la entidad (Peregrina, Misionero, Matrimonio, Asignación, territorio, Usuario, Invitación), su id, la operación, y el `antes` y el `despues` como `jsonb`. Una fila por fila tocada.
- **Lo escribe la base, con triggers**, no cada servicio. Un trigger por tabla registra todo insert, update y delete, **Borrar incluido** —que se lleva la Peregrina y sus Asignaciones, y es justo el caso que preocupa—, y lo que escribe una planilla en su transacción. Lo que escriba un servicio nuevo queda registrado sin que nadie se acuerde.
- **El quién lo pasa la app.** Cada escritura de un servicio corre en `enNombreDe(actor, …)` (`src/db/unidad-de-trabajo.ts`): una transacción que primero hace `set_config('app.usuario_id', …, true)`, y que los repositorios alcanzan por `conexion()` en lugar de `db`. El trigger lee la firma. Las del sistema firman con `ACTOR_DE_SISTEMA`. Un `usuario_id` vacío quiere decir que se escribió a mano en la base, fuera de la plataforma, y se registra igual. `cambio.service.test.ts` recorre una escritura de cada clase, Borrar incluido, y falla si alguna fila queda sin Usuario.
- **Sin deshacer.** El registro se lee; recuperar es copiar el `antes` a mano.
- **Una pantalla para admin y Asesor Nacional**, `/admin/cambios`: los más recientes primero, filtrables por entidad, paginada como toda lista (ADR 0008). Cada cambio dice quién, cuándo, qué campos cambiaron y de qué a qué, y despliega la fila entera para copiarla. Filtrar por Usuario o fecha, o ver los de una ficha, queda para cuando haga falta.
- **No se borra.** Es poco volumen. Si crece, se recorta lo de más de un año.

## Consecuencias

- Cada escritura de un servicio es ahora una transacción, aunque escriba una sola fila. Las transacciones que un repositorio abre adentro pasan a ser savepoints. Un error de la base dentro de una escritura la deshace entera, que es lo que ya se esperaba: ningún servicio atrapa un error de la base para seguir.
- El registro de denegaciones (`registrarDenegacion`) sigue aparte: anota lo que *no* pasó.
- Un borrado deja en `cambio` la imagen y cada Asignación enteras: con eso se reconstruye lo borrado por error.
- Recuperación de la base entera: sigue siendo la de Neon. Hay que confirmar que la ventana del plan contratado cubre al menos diez días.

## Opciones consideradas

- **Escribir el registro desde cada servicio.** Dice mejor el *porqué* de cada cambio, pero depende de que nadie olvide una escritura. Descartado por eso.
- **Copia diaria descargable.** Respondía literalmente a «archivos históricos», pero no dice quién cambió qué. Innecesaria según la Campaña.
- **Papelera para Borrar.** Sigue descartada (ADR 0014); el registro guarda lo que se borró.
