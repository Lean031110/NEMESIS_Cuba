# Estado actual de NÉMESIS CUBA

**Fecha de corte:** 2026-12-04.  
**Fuente de trabajo:** repositorio privado independiente LEAN031110/NEMESIS_Cuba.

## 1. Repositorio y separación

- Repositorio de producción y documentación: [Lean031110/NEMESIS_Cuba](https://github.com/Lean031110/NEMESIS_Cuba).
- Rama principal de este repositorio: main.
- El repositorio Lean031110/NEMESIS_MCA es el origen histórico del expediente y conserva la rama de referencia del prototipo local.
- La separación entre ambos repositorios se mantiene: el código de producción, los secretos y la futura infraestructura online no se deben trasladar al repositorio de investigación padre.

## 2. Qué existe hoy

En el repositorio privado actual existe:

- documentación de visión, diseño, arquitectura, economía, seguridad, operación y aceptación;
- decisiones aprobadas NC-001 a NC-075;
- identidad verbal y visual, con documentación de marca;
- línea base de arquitectura y orden de implementación;
- una visión internacional y de sostenibilidad comunitaria aprobada.

Existe además un **prototipo local de referencia** descrito en docs/implementation/46_PROTOTYPE_BASE_AND_RUNBOOK.md. Su código permanece en la rama de origen del repositorio NEMESIS_MCA y no forma parte de la migración documental del repositorio privado.

El prototipo local no equivale a un servidor online ni a una versión pública. La documentación y el prototipo de referencia no demuestran que las funciones de producción estén implementadas.

## 3. Lo que todavía no existe en producción

A la fecha de corte no hay:

- backend autoritativo desplegado;
- autenticación online ni cuentas de producción;
- mundo persistente multijugador, WebSocket o base de datos de producción;
- servidor público, beta abierta ni capacidad de concurrencia validada;
- comunidad social en producción, chats moderados ni convivencia/familias online;
- pasarela de pagos, compra real NEM, tienda premium o sistema de cobro;
- mecanismo aprobado para recibir aportaciones comunitarias;
- campaña pública de financiación activa;
- panel de administración de producción ni despliegue público.

La infraestructura real debe construirse y validarse por fases según los documentos 09, 35 y 48. No anunciar como disponible ninguna función que solo esté especificada.

## 4. Dirección de producto aprobada

NC-074 fija el significado de NÉMESIS como «el mundo que recuerda» y el lema «El mundo no se detiene por ti. Pero nunca será el mismo después de ti».

NC-075 fija la visión final:

- simulador de vida y experiencia social inspirado en la Cuba contemporánea;
- audiencia internacional: personas en Cuba, la diáspora y jugadores de cualquier país;
- representación respetuosa de la vida cotidiana, cultura, diversidad, oportunidades y dificultades;
- perfiles, amistades, interacciones, convivencia en viviendas y familia voluntaria como parte de la experiencia final;
- participación comunitaria mediante pruebas, propuestas, difusión, traducciones y apoyo voluntario;
- transparencia sobre el estado real, los hitos y el uso de cualquier recurso recibido.

Esta es una visión de destino. No reinicia el proyecto ni sustituye el orden técnico de implementación.

## 5. Financiación y monetización: estado actual

- No hay campaña activa ni se están aceptando aportaciones.
- No publicar cuentas, enlaces de cobro ni instrucciones de pago.
- No vender NEM/CUP-R, cosméticos, suscripciones, pases, publicidad ni patrocinios comerciales bajo la estrategia actual.
- El único modelo externo contemplado es apoyo comunitario voluntario, separado de la economía ficticia y destinado exclusivamente a gastos documentados del proyecto.
- El propietario no busca salario, dividendos ni beneficio personal procedente de esas aportaciones.
- No se recauda hasta verificar beneficiario, jurisdicciones, proveedor, banco, términos, impuestos, contabilidad, presupuesto, reembolsos y un primer hito demostrable.
- No usar cuentas prestadas, entidades pantalla ni datos falsos para sortear restricciones.

La política canónica está en docs/PRODUCT_VISION_AND_COMMUNITY_SUSTAINABILITY.md, desarrollada para operaciones en docs/economy/41_MONETIZATION_AND_REVENUE_WITHOUT_PAY_TO_WIN.md y docs/33_ADMIN_DASHBOARD_MONETIZATION_AND_DONATIONS_2026-12-02.md.

## 6. Decisiones técnicas y gates

- Motor web seleccionado: Phaser 4 + TypeScript; React + Vite para portal, teléfono y paneles.
- Backend objetivo: Node.js LTS + TypeScript + Fastify + PostgreSQL, como monolito modular.
- Las funciones económicas, de tiempo, identidad y estado deben ser autoritativas en servidor.
- La selección del motor sigue sujeta al benchmark de aceptación en Android modesto y navegador móvil.
- Los parámetros PENDING/DISABLED del documento 44 permanecen apagados.
- Cada módulo debe seguir el contrato de docs/architecture/45_MODULE_CONTRACT_TEMPLATE_AND_INTEGRATION_RULES.md.
- Siguen pendientes la licencia definitiva, seguridad, privacidad, edad, moderación, datos geográficos, presupuesto de infraestructura, pruebas de rendimiento y preparación operativa.

## 7. Referencias inmediatas

- docs/README.md — índice, precedencia y fuentes canónicas.
- docs/01_GAME_VISION_AND_GDD.md — visión del producto.
- docs/PRODUCT_IDENTITY_AND_NAME.md — significado del nombre y trasfondo.
- docs/PRODUCT_VISION_AND_COMMUNITY_SUSTAINABILITY.md — propósito internacional, red social, apoyo comunitario y gates de financiación.
- docs/implementation/48_IMPLEMENTATION_BASELINE_AND_DECISIONS_2026-12-02.md — línea base y orden de implementación.
- docs/implementation/49_AGENT_IMPLEMENTATION_PROMPT.md — prompt operativo.
- docs/status/42_IMPLEMENTATION_READINESS_CHECKLIST.md — criterios y evidencia de aceptación.
