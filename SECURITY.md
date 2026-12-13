# Política de seguridad — NÉMESIS CUBA

## Versiones cubiertas

La única versión mantenida es `main`. Las ramas de trabajo, los prototipos y los entornos de
demostración no reciben parches de seguridad por separado.

## Cómo reportar una vulnerabilidad

No abras un issue público con detalles explotables. Usa uno de estos canales privados:

1. **GitHub Security Advisory:** pestaña **Security** → **Advisories** → **Report a vulnerability**.
2. Si ese botón no está disponible, contacta a **@Lean031110** desde GitHub sin incluir secretos,
   datos personales ni instrucciones de explotación en el primer mensaje.

Incluye, cuando sea posible:

- Versión o commit afectado.
- Componente (backend, economía, autenticación, World Content Registry, CI, frontend).
- Pasos mínimos para reproducir el problema con datos sintéticos.
- Impacto observado y condiciones necesarias.
- Una prueba de concepto **sin** credenciales reales, datos de producción ni ataques a terceros.

No envíes tokens, contraseñas, claves privadas, cadenas de conexión ni volcados de datos reales.
Si necesitas compartir un secreto para reproducir el fallo, usa un valor de prueba y rota cualquier
credencial que se haya visto comprometida.

## Alcance

Se consideran dentro de alcance, entre otros:

- Ejecución remota de código, inyección SQL o de comandos.
- Escalada de privilegios, bypass de autenticación o de autorización.
- Corrupción de saldos, doble gasto, idempotencia rota o alteración de transacciones.
- Exposición de secretos, datos personales o información de producción.
- Vulnerabilidades en dependencias con impacto explotable.
- Fallos en los workflows que permitan modificar el repositorio o ejecutar código no confiable.

Quedan fuera de alcance:

- Ataques de denegación de servicio, fuerza bruta masiva o ingeniería social.
- Pruebas contra infraestructura de terceros o entornos que no controles.
- Reportes generados automáticamente sin impacto demostrable.
- Ausencia de cabeceras o configuraciones sin un escenario de explotación concreto.

## Compromiso de respuesta

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:acb02a145608552022705058be7e3a0dc45b117f4a1e17530c8b2b515a44e73a -->

- Acuse de recibo en un máximo de **7 días naturales** desde el reporte.
- Evaluación inicial y clasificación en un máximo de **14 días naturales** desde el reporte.
- Coordinaremos la corrección y la divulgación con quien informó del problema cuando exista una solución razonable. No ofrecemos recompensas económicas.

## Investigación de buena fe

Nos comprometemos a no emprender acciones legales por investigación de buena fe dentro de este alcance si se usan exclusivamente cuentas y datos de prueba propios, se respeta la información ajena, no se perjudican servicios, no se ataca infraestructura de terceros y se comunica el problema por canales privados, dando un plazo razonable para corregirlo antes de divulgarlo.

El compromiso solo cubre estas condiciones. No concede inmunidad jurídica absoluta, no vincula a terceros y no autoriza actividades fuera del alcance descrito.

<!-- /coderabbit-ai-generated:v1 -->

## Secretos y configuración

- No se aceptan credenciales reales en el repositorio, en issues, en PRs ni en capturas.
- Los archivos de ejemplo deben usar valores ficticios.
- Cualquier secreto expuesto se considera comprometido y debe rotarse.
