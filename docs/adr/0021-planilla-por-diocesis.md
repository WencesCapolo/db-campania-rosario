# La planilla se llena por Diócesis/Localidad, trae imágenes solas y saltea lo que ya está

2026-12-09. Amplía ADR 0017. A implementar después de ADR 0018.

## Lo que pasó

La Campaña quiere que cada Responsable Diocesano cargue en una planilla los Misioneros y las Peregrinas **nuevos de su Diócesis/Localidad**, con Código o con Numeración anterior, y que eso «se sume a la planilla total» sin conflictos. Las dos formas sirven: que la suba el Responsable, o que la llene y un admin la suba. Además pidió una plantilla que sólo se pueda llenar en las casillas previstas.

## La decisión

- **Quién importa.** Cualquier rol que carga. Un Responsable o un Dirigente Joven importa sólo a su Diócesis/Localidad: la plantilla trae esa columna ya puesta y la revisión rechaza la fila de otra. Un admin o un Asesor Nacional importa a cualquiera, y la plantilla les ofrece el desplegable.
- **Filas con sólo una imagen.** Una fila puede traer un Misionero, un Misionero con su imagen, o **sólo una imagen**, que se registra en la Diócesis/Localidad de la fila sin entregar. Una fila sin Misionero ni imagen es un error.
- **Lo que ya está se saltea.** ADR 0017 avisaba un homónimo y lo cargaba igual, y frenaba toda la planilla si una imagen ya tenía Tenedor. Eso hace que volver a subir una planilla, o subir una que repite filas de otra, duplique o se trabe. Ahora la revisión compara cada fila con la base y la marca de una de tres formas:
  - **Nueva**: se carga.
  - **Ya cargada**: el Misionero existe con el mismo nombre, apellido y Diócesis/Localidad, *y* la imagen de la fila (por Código o Numeración anterior en esa Diócesis/Localidad) ya está registrada y, si la fila la entrega, a cargo de ese mismo Tenedor. Se **saltea** y la revisión lo dice. No se modifica nada.
  - **Conflicto**: coincide en parte y difiere en algo (el Código existe pero lo tiene otro; el nombre coincide pero el Código es otro). Es un error de la fila, y todo o nada sigue valiendo: se corrige y se vuelve a subir.
  
  Un homónimo sin imagen que lo distinga sigue siendo aviso, como antes.
- **La plantilla está protegida.** Hoja bloqueada con `ws.protect` de exceljs, desbloqueadas sólo las celdas para llenar; títulos y columnas no se pueden mover. Es para ordenar a quien llena: la protección de Excel se saca fácil y LibreOffice y Google Sheets la respetan a medias. **La revisión del servidor sigue siendo el control.**

## Consecuencias

- «Sólo crea» se mantiene: una fila ya cargada no corrige nada. Corregir sigue siendo en la plataforma.
- El Código de cuatro cifras pintado en la imagen se reconoce (ADR 0019).
- La Numeración anterior no es única entre Diócesis (ADR 0012), así que se compara siempre dentro de la Diócesis/Localidad de la fila.
- Cada fila cargada queda en el registro de cambios con el Usuario que subió la planilla (ADR 0020).

## Opciones consideradas

- **Que la planilla también actualice lo existente.** Sigue descartado por lo mismo que en ADR 0017.
- **Cargar las nuevas y saltear también los conflictos.** Descartado: un conflicto es casi siempre un error de tipeo, y saltearlo lo esconde.
