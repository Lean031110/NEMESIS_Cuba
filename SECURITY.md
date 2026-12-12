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

- Acuse de recibo orientativo: 7 días.
- Evaluación inicial y clasificación: 14 días.
- Coordinación de la corrección y de la divulgación después de que exista un parche.
- No se ofrece recompensa económica.

## Investigación de buena fe

Aceptamos investigación de buena fe que:

- Use datos sintéticos o cuentas de prueba.
- No acceda a datos de otras personas.
- No degrade el servicio ni ataque infraestructura de terceros.
- Nos dé un plazo razonable para corregir antes de divulgar.

No tomaremos acciones legales contra quien cumpla estas condiciones y reporte el problema por un
canal privado.

## Secretos y configuración

- No se aceptan credenciales reales en el repositorio, en issues, en PRs ni en capturas.
- Los archivos de ejemplo deben usar valores ficticios.
- Cualquier secreto expuesto se considera comprometido y debe rotarse.
