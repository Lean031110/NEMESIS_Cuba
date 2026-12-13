# 14 — Personaje, vida, estatus, vivienda y familia

## 1. Creación del personaje

Durante la creación de cuenta, el jugador completa solo los datos obligatorios definidos en NC-015 y personaliza su avatar mediante un editor 2D:
- Plantillas iniciales de cuerpo y proporciones dentro de un rango inclusivo y técnicamente viable.
- Tono de piel, cabello, peinado, ropa inicial, accesorios y rasgos visuales.
- Nombre visible del personaje distinto del username de autenticación, si se aprueba esa separación.
- Provincia y ciudad de origen elegidas por el jugador.
- Perfil público opcional: biografía corta, intereses y estado.
- Resumen de las condiciones iniciales antes de confirmar.

Las opciones iniciales deben ser comparables en valor económico. No se sortea la provincia ni se dan ventajas permanentes por elegir una región. Se podrán desbloquear elementos visuales mediante logros, CUP o NEM cosmético, pero la personalización básica debe estar disponible gratuitamente.

## 2. Estado vital del personaje

No convertir todos los indicadores en barras que obliguen a entrar cada pocos minutos. El modelo inicial propone:

| Variable | Qué representa | Efecto jugable |
|---|---|---|
| Salud | condición física abstracta del personaje | limita temporalmente ciertas actividades; recupera con descanso/servicios |
| Energía | capacidad para trabajar y realizar esfuerzo | caminar mucho, trabajo físico y actividades la consumen; descansar la recupera |
| Alimentación | saciedad/nutrición simplificada | comer reduce hambre y puede apoyar energía; no simula enfermedades reales |
| Ánimo | humor/bienestar del personaje | afecta pequeñas bonificaciones sociales o de productividad, nunca decide por sí solo un castigo grave |
| Higiene | cuidado personal | afecta comodidad y algunas interacciones, con degradación lenta |
| Reputación | confianza social verificable | influye en acceso a ofertas, contratos y relaciones, con salvaguardas |
| Estatus social | posición/etapa dentro del mundo | resume logros verificables, no es una moneda ni una compra |

Cada variable tendrá escala, fuente, sumidero, ritmo de actualización, límites, recuperación y explicación. Salud y ánimo son atributos ficticios de juego, no diagnósticos médicos ni evaluaciones de la persona real.

### Regla de diseño humano
- La degradación continúa offline, pero con ritmos moderados y límites.
- Una desconexión no debe provocar muerte permanente, pérdida automática de la vivienda ni deuda desproporcionada.
- Existirá un periodo de gracia para personajes ausentes.
- La siesta de 30 segundos reales es una actividad del personaje, no pausa ni modifica el reloj mundial. El hambre/saciedad y los demás procesos pasivos siguen avanzando con el tiempo real; la recuperación configurada se aplica una sola vez al completar.
- Comer, descansar y asearse pueden representarse con interacciones breves y varias alternativas de precio.
- Se puede jugar sin gastar NEM y sin conectarse constantemente.

## 3. Energía y actividades

Cada actividad declara coste de energía, duración, lugar requerido, si puede ejecutarse offline, interrupciones y recompensa. El servidor calcula el gasto al iniciar/finalizar una actividad; el cliente solo presenta una estimación.

Caminar puede consumir una cantidad pequeña proporcional a la distancia y al esfuerzo. Conducir consume menos energía física que caminar, pero puede generar fatiga por viajes largos. Ser pasajero debe tener un coste menor. Trabajos físicos y actividades intensas consumen más que tareas sedentarias. Las cifras se obtendrán con pruebas de balance.

## 4. Reputación y estatus social

**Reputación:** indicador de confianza derivado de hechos verificables: contratos cumplidos, pagos, servicio, comportamiento comunitario, reclamaciones resueltas y sanciones confirmadas. Puede separarse por contexto: comercial, laboral, vecinal y comunitario. Las reseñas de jugadores no se aceptan como verdad automática.

**Estatus social:** clasificación descriptiva de la trayectoria: aprendiz, trabajador, profesional, emprendedor, referente comunitario u otras categorías aprobadas. Se calcula con varios ejes: formación, empleo, contribución, logros, actividad comunitaria y trayectoria. No debe depender exclusivamente del patrimonio.

Controles:
- No se compra reputación o estatus con NEM.
- No se penaliza por ser pobre, nuevo o elegir una provincia menos desarrollada.
- No se sube de rango por intercambios circulares entre cuentas propias.
- La fórmula y los criterios de cada nivel son visibles.
- Las decisiones adversas tienen evidencia, caducidad cuando corresponda y apelación.
- No publicar datos privados como condición para obtener estatus.

## 5. Viviendas

Catálogo progresivo de tipos, sujeto a disponibilidad local:
- Habitación o alquiler compartido.
- Cuarto independiente/estudio.
- Apartamento.
- Casa pequeña.
- Casa familiar.
- Casa amplia o de alto nivel.
- Vivienda rural y vivienda asociada a actividad productiva, cuando exista el sistema correspondiente.

Cada propiedad pertenece a una parcela única y contiene: región, dirección de juego, tipo, habitaciones, estado, propietario, ocupantes, contratos, costes recurrentes, inventario decorativo, permisos de acceso e historial. El catastro usa transacciones atómicas y bloquea la doble propiedad.

La vivienda puede comprarse, alquilarse, venderse, repararse, ampliarse y decorarse. La oferta y el precio responden a ubicación, tamaño, estado, servicios y disponibilidad; no a una tabla que regale las mejores casas a quien recarga NEM.

## 6. Decoración y personalización del hogar

Sistema por habitaciones y puntos de colocación:
- Muebles, electrodomésticos, iluminación, textiles, pintura y objetos decorativos.
- Plantillas de estilos para empezar rápidamente.
- Colocación manual con cuadrícula 2D, rotación y restricciones de colisión.
- Límite de objetos y peso gráfico por dispositivo para no degradar móviles modestos.
- Guardado automático versionado; vista previa antes de confirmar compras.
- Permisos para que familiares o invitados entren, vean o modifiquen elementos.

Los objetos funcionales deben tener mantenimiento y costes claros. Los decorativos pueden venir de contenido gratuito, logros, CUP o tienda NEM cosmética. Ningún mueble premium debe producir dinero automáticamente.

## 7. Familia y hogar compartido

El sistema familiar puede permitir:
- Invitar y aceptar vínculos voluntariamente.
- Crear un hogar compartido con roles y permisos.
- Definir gastos comunes y aportes opcionales.
- Compartir vivienda o decoración con autorización.
- Registrar relaciones familiares ficticias y un árbol privado.
- Visitar familiares, compartir actividades y enviar regalos con límites.
- Disolver el hogar o retirar permisos sin perder la cuenta individual.

Las relaciones requieren aceptación de las partes, privacidad y registros de cambios. No debe haber control forzoso de la cuenta, acceso automático al saldo de otra persona ni transferencia de propiedad sin consentimiento válido.

La implementación de menores, crianza o simulación de hijos queda bloqueada hasta que se aprueben edad mínima, salvaguardas, moderación y revisión legal especializada. La primera versión familiar se centrará en personajes adultos y hogares voluntarios.

## 8. Visitas vecinales y privacidad

Desde el mapa el jugador puede tocar una vivienda o avatar para consultar acciones permitidas: llamar, visitar, enviar invitación o ver una ficha pública. La entrada depende del propietario/ocupante y de reglas de zonas comunes. No se permite entrar en casas privadas sin permiso mediante una manipulación de coordenadas.

Cada usuario puede configurar visibilidad de ubicación, visitas, perfil, relaciones y actividad. Los datos de vida privada no se convierten automáticamente en rankings públicos.


## 9. Vivienda compartida y descanso ampliado

La ciudad utiliza fachadas y edificios exteriores únicos compartidos por todos. Cada bloque contiene unidades finitas de vivienda; un jugador compra o alquila una unidad y al entrar se carga su interior privado instanciado. No se crea una casa visible nueva por usuario. La decoración se guarda como datos de colocación y los invitados necesitan permiso. El detalle canónico está en el documento 30.

El jugador nuevo puede acceder a una habitación o apartamento estatal básico con alquiler módico en CUP ficticio y disponibilidad reservada para altas nuevas. La progresión a vivienda mayor depende de ingresos y disponibilidad, no de NEM.

La cama permite recuperar energía al 100% hasta tres veces por día de juego, sujeto a balance y parámetros. La siesta dura 30 segundos reales (NC-102): el personaje permanece en estado de descanso, pero el reloj mundial y sus necesidades siguen avanzando; al finalizar, se aplica una sola recuperación con la regla configurada. El valor de recuperación, el enfriamiento y los límites se leen del registro 44; los valores de laboratorio no se promueven automáticamente. El sofá otorga pequeñas cantidades por tiempo real sentado y es ilimitado sin ser explotable por clics. Café y energizantes son consumibles CUP con recuperación limitada y cooldown. Ningún descanso adelanta, retrasa ni detiene el reloj mundial.

La compraventa de toda vivienda paga impuesto de transmisión al completar el cierre, con tasa configurable, recibo, escrow y asiento a Tesorería. No se cobra impuesto por una operación cancelada.


## 10. Categoría exterior e interior personalizable de la vivienda

La vivienda tiene una categoría visual persistente que refleja su clase económica, tamaño y prestaciones: `ECONOMY`, `STANDARD`, `FAMILY`, `UPPER` o `LUXURY`. La categoría asigna la fachada compartida y la huella exterior; no se elige una fachada diferente para cada dueño ni para cada provincia. Las viviendas de una misma categoría se ven iguales desde la calle, y las categorías superiores tienen una escala exterior mayor.

El interior utiliza una plantilla correspondiente al tipo y categoría de la vivienda. El jugador puede ordenar y decorar sus habitaciones dentro de los límites reales de superficie, habitaciones, puntos de colocación, objetos y rendimiento. Una vivienda económica no puede adquirir por decoración la superficie o capacidad interior de una vivienda de lujo. Los cambios interiores pertenecen a la instancia privada de esa propiedad y no alteran la fachada pública.

Los niveles no fijan precios en este documento: la relación entre valoración, catálogo, mercado y parámetros se define sin inventar umbrales CUP. La especificación de fachadas, huellas, plantillas, permisos y aceptación es [VIS-001](architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md); la regla de fachadas compartidas, unidades y transacciones continúa en el documento 30.
