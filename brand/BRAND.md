# Identidad visual — NÉMESIS CUBA

**Estado:** identidad verbal aprobada; **emblema oficial decidido y archivo pendiente**.
**Decisión del propietario:** el emblema oficial es una **palma centrada con el sol detrás, sin letras ni monograma NC**. Las variantes y propuestas anteriores son conceptos históricos, no marca oficial.
**Fecha de esta revisión:** 2026-12-28. La sustitución del archivo gráfico está pendiente en la PR [#144](https://github.com/Lean031110/NEMESIS_Cuba/pull/144).

## 1. Archivos

| Archivo | Uso | Estado |
|---|---|---|
| `logos/nemesis-cuba-logo-800.png` | Único PNG presente en `main` | **Histórico / no autorizado como emblema aprobado** |
| `apps/web/public/icon.svg` | Icono de la aplicación | Envoltorio de presentación; no es un logotipo alternativo |
| `apps/web/public/og-image.svg` | Imagen para compartir | Envoltorio de presentación; no es un logotipo alternativo |

Los archivos `logos/nemesis-cuba-logo.svg`, `logos/nemesis-cuba-logo.png`, `logos/nemesis-cuba-icon.svg`, `logos/favicon.svg` y `generate-logo.mjs` **no existen** en el árbol actual. No se deben citar como recursos disponibles.

## 2. Concepto

La marca aprobada es una **palma centrada con el sol detrás**, sin letras, palabra ni monograma NC. Comunica identidad cubana, continuidad del tiempo y vida cotidiana. No se usan fuentes, iconos ni sprites de terceros.

El concepto anterior (arcada, círculo, palabra en píxeles) queda como **histórico**. No se debe presentar como marca oficial ni reutilizar sus archivos. Cualquier propuesta nueva es un concepto hasta que el propietario la apruebe y actualice todos los puntos de uso.

### 2.1. Significado verbal de la marca

La identidad verbal oficial es **«NÉMESIS: el mundo que recuerda»**. La marca se inspira en la asociación mitológica con el equilibrio, la medida y las consecuencias, reinterpretada como una promesa de mundo persistente donde cada vida puede dejar huella. No comunica venganza ni castigo.

Dentro de la ficción, NÉMESIS expande como **Núcleo de Experiencias, Memoria, Evolución, Sociedad, Identidad y Simulación**. Es un acrónimo inventado para el universo del videojuego, no una etimología griega.

**Lema principal:** «El mundo no se detiene por ti. Pero nunca será el mismo después de ti».

Los textos de marca, campañas y piezas de comunicación deben seguir la fuente canónica [PRODUCT_IDENTITY_AND_NAME.md](../docs/PRODUCT_IDENTITY_AND_NAME.md). Esta definición verbal no cambia por sí sola el emblema; el emblema oficial aprobado es la palma centrada con sol detrás, sin letras ni monograma NC.

## 3. Paleta

| Token | Hex | Uso |
|---|---|---|
| deep | `#0d2f38` | Fondo principal, contorno de la marca |
| teal | `#12606b` | Interior de la marca, paneles |
| sea | `#1f7f8a` | Mar, acentos de información |
| gold | `#e3b04b` | Aro, separadores, énfasis |
| sun | `#f2c14e` | Sol y cifras destacadas |
| cream | `#f6ead2` | Texto principal y arcada |
| coral | `#d1603f` | "CUBA", llamadas a la acción |
| ink | `#08181d` | Sombras y texto sobre claro |

La paleta coincide con la dirección artística del documento 24 (turquesa, crema, coral, ocre, vegetación). Cualquier ampliación debe respetar contraste y no introducir neones ajenos al estilo.

## 4. Tipografía

- **Logotipo:** píxeles 5×7 propios, sin fuente externa.
- **Interfaz:** pila del sistema (`Segoe UI`, `system-ui`) para texto; `Courier New`/monoespaciada para cifras, horas y códigos contables.
- No se descargan fuentes de la web en el cliente del juego; si en el futuro se usa una tipografía con licencia, debe registrarse en `docs/21` y `docs/24`.

## 5. Reglas de uso

- Área de respeto mínima: el 25 % de la altura del emblema alrededor de la palma y el sol.
- Tamaño mínimo del emblema: 64 px de lado en pantalla; por debajo, usar el icono de aplicación.
- No deformar, rotar, añadir sombras, degradados ajenos, contornos ni recolorear fuera de la paleta.
- No colocar el logotipo sobre fondos con poco contraste; usar la versión sobre `deep` o sobre crema.
- La marca no debe sugerir respaldo oficial del Estado cubano, de un banco real ni de una entidad financiera. El juego es ficción y su moneda no tiene valor externo.

## 6. Licencia y derechos

El repositorio padre usa PolyForm Strict 1.0.0 para software y reserva derechos sobre la documentación. El logotipo se publica en esta rama como parte del proyecto, no como recurso de uso libre. Antes de explotación comercial o de un repositorio independiente debe decidirse la licencia definitiva (NC-002, NC-012 del registro de decisiones). No se ha copiado ningún activo de terceros.

## 7. Pendiente

- Aprobación del archivo gráfico final (palma centrada con sol detrás) y sustitución del PNG histórico en la PR #144.
- Variante monocroma para fondos claros y para impresión, si el propietario la aprueba.
- Animated splash y pantalla de carga con la marca (F2/F3).
- Verificación de contraste y legibilidad en pantallas de 320 px con el archivo aprobado.
