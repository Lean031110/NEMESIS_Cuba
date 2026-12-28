# CUBAN_VISUAL_REFERENCES — Registro de investigación visual

> Registro obligatorio (orden del propietario §6 y §22) antes de redibujar cada familia.
> Fecha de consulta: 2026-12-04. Las fotografías sirven para aprender formas, materiales
> y características del mundo real: **ninguna se usa como sprite final**. Todo el arte
> entregado es original de NÉMESIS CUBA. No se copian sprites, mapas, interfaces ni
> composiciones de otros juegos ni se incorporan packs de terceros sin licencia comprobada.

## Vehículos

| Categoría | Objeto | Referencia | Características identificadas | Uso en el diseño original |
|---|---|---|---|---|
| Almendrón | Sedanes americanos años 40-50 (Chevrolet Bel Air y similares) | alamy.com — «Classic 1950s Chevrolet Bel Air taxi, locally known as almendrones» (Cienfuegos) · istockphoto.com colección «1950s Chevy in Havana Cuba» · facebook.com grupos de autos clásicos: «conocidos popularmente como almendrones por su forma redondeada» | Carrocería redondeada; dos tonos con techo claro; aletas traseras; parrilla y parachoques de cromo; faros gemelos; whitewalls | Silueta redondeada 32×20, aletas con punta cromo, techo dos tonos, parachoques cromo, ruedas whitewall — `assets/samples/vehiculos/almendron-3q.png` |
| Lada | Familia Lada 2101-2107 presente en Cuba (taxis, particulares) | facebook.com «LADA 2101-2107 CUBA» (grupo de propietarios; fotografías de 2105/2107) | Cajas rectas; techo plano; pilares rectos; parachoques de plástico negro; faros rectangulares; colores sobrios (gris/beige/verde) | Silueta rectangular 28×18, rejilla con listones, parachoques negros, ruedas negras sin whitewall — `assets/samples/vehiculos/lada-3q.png` |

Pendiente de investigar antes de dibujar (no se han redibujado aún): guaguas, motorinas,
motos eléctricas, bicitaxis, triciclos de carga, bicicletas.

## Arquitectura

| Categoría | Objeto | Referencia | Características identificadas | Uso en el diseño original |
|---|---|---|---|---|
| Portal/arcos | Arquitectura colonial cubana | ecured.cu/Arquitectura_colonial_cubana — «fachadas más abiertas… grandes portones y ventanas enmarcadas por jambas»; facebook «Arcos, columnas y portales definen el rostro de La Habana» | Arcos de medio punto, columnas, portales de sombra | `assets/samples/arquitectura/pieza-arco-*.png`, `pieza-columna-*.png` |
| Rejas/balcones | Rejas y balcones de época | repositoriodigital.ohc.cu — «Rejas y balcones de la época colonial»; pinterest «Typical colonial balconies, Santiago de Cuba» | Ventanas con barrotes verticales; balcones volados con baranda | `pieza-ventana-reja-*.png`, `pieza-balcon-*.png` |
| Fachadas estratificadas | Casas cubanas por épocas | casasoasis.com/es/blog «Arquitectura cubana: estilos y casas de Cuba» — «Patios, portales, balcones, rejas y persianas son frecuentes» | Muros con pintura envejecida, persianas de madera, cornisas | Kit modular completo `assets/samples/arquitectura/` |
| Tejados | Tejas criollas | Observación en fotografías de las referencias anteriores | Cursos de tejas curvas con nervaduras desfasadas | `pieza-tejado-tejas-*.png` |

## Naturaleza

| Categoría | Objeto | Referencia | Características identificadas | Uso en el diseño original |
|---|---|---|---|---|
| Palma real | Roystonea regia | es.wikipedia.org/wiki/Roystonea_regia — «palmera de tallo único que alcanza entre 15 y 30 metros»; cubanet.org «penachos brillantes» | Estípite único alto y delgado, penacho arqueado, emblema nacional | `assets/samples/escenas/` (palma alta 30×96) |
| Flamboyán | Delonix regia | ecured.cu/Framboyán — «copa notablemente aparasolada y el tronco algo torcido»; cibercuba.com «presente en toda Cuba» | Copa en parasol, tronco torcido, flor roja intensa | `assets/samples/escenas/` (flamboyán con racimos rojos) |

Pendiente: mangos, plataneras, ceibas, buganvillas, plantas de patio, animales (perros,
gatos, gallinas, pollitos, aves).

## Interiores y objetos

| Categoría | Objeto | Referencia | Características identificadas | Uso en el diseño original |
|---|---|---|---|---|
| Mecedora | Sillón de balanceo cubano | facebook «Los sillones tienen un lugar especial en cada casa cubana»; D. Jácome: mecedora victoriana exhibida en la Gran Exposición de 1851 | Curvas de madera, patines curvos | `tools/art/gen_muestra_escenas.py::mecedora()` |
| Mosaicos hidráulicos | Suelo de vivienda | Referencia indirecta en arquitectura de interiores cubana (casasoasis.com) | Motivos geométricos 2-3 tonos | `suelo_tile("mosaico")` |

## Política

- Fotografía = solo inspiración formal; sprite final = pixel art original.
- Toda IA generativa pasa por limpieza, redibujo y control de rejilla antes de entregarse.
- Cada nueva familia exige ampliar este registro ANTES de dibujar (orden §6).
- No inventar datos históricos/geográficos de provincias (doc 05); CITY_VISUAL_DESIGN
  sigue siendo PROPOSAL, no hecho confirmado.
