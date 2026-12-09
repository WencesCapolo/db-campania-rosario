# El número del Código va a cinco cifras, también en los ya cargados

2026-12-09. Cambia ADR 0013 en el relleno y el tope del número. Migración 0017.

## Lo que pasó

La Campaña pidió un quinto cero «para dar más amplitud»: `BA FAM 00001`. Se ofreció dejar los Códigos ya cargados con cuatro cifras y rellenar a cinco sólo los nuevos. La Campaña eligió **pasar todos a cinco**, aunque la estatua diga `0012`.

## La decisión

- `componerCodigo` rellena a **cinco** cifras y `numeroDeCodigoSchema` va de 1 a **99999**.
- **Una migración reescribe cada Código existente**: el mismo prefijo y `lpad(codigo_num, 5, '0')`. Se reescribe desde `codigo_num`, no desde la Provincia y la Modalidad actuales de la imagen, porque un Código nunca se rearma por un cambio de territorio o Modalidad (ADR 0013). Es inyectiva —un número, un texto—, así que el índice único sobre `codigo` no choca a mitad de camino.
- **Cuatro cifras se siguen entendiendo como entrada.** Lo que está pintado en la imagen es `0012`, y es lo que la gente va a tipear o pegar en una planilla. `normalizarCodigo` (planilla) y la búsqueda por Identificación aceptan el número con cualquier cantidad de ceros y comparan contra la forma de cinco.

## Consecuencias

- **La base deja de coincidir letra por letra con la estatua.** `BA FAM 0012` en la imagen es `BA FAM 00012` en el sistema. Es el precio elegido; la búsqueda tolerante es lo que lo vuelve inofensivo.
- **Los Códigos de las planillas exportadas antes de la migración** tienen cuatro cifras. Importar una de esas sigue funcionando por lo anterior.
- `nextCodigoNum` no cambia: sigue siendo el máximo más uno.
- La Numeración anterior no se toca: es texto libre y nunca se interpretó (ADR 0012).

## Opciones consideradas

- **Sin ceros** (`BA FAM 1`), sin techo. Descartado por la Campaña.
- **Sólo los nuevos con cinco.** Mantenía la base igual a la estatua, pero dejaba dos formatos conviviendo. Descartado por la Campaña.
