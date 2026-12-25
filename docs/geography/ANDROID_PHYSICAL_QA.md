<!-- coderabbit-ai-generated:v1 -->

# QA de Android físico — PENDIENTE

No hay certificación física. Usar un terminal modesto y otro de referencia, una cuenta sintética y una API de laboratorio con el piloto explícitamente habilitado. No usar producción. Registrar por sesión el SHA exacto de web y API, hash de manifest.json, modelo, versión de Android, navegador y versión, resolución física y CSS, DPR, RAM total y disponible, orientación, red y latencia, ahorro de energía, brillo y frecuencia de pantalla.

## Protocolo

1. Borrar datos del sitio de laboratorio. Desde navegación inicial hasta escena interactiva medir milisegundos en frío y repetir en caliente tres veces. Registrar tiempos individuales.
2. Entrar al barrio. Contar canvas y actores; comprobar toque, cámara, teléfono y reloj.
3. Recorrer por destinos autorizados 0→1→2→3→7→6→5→4→8→9→10→11. Registrar índice, visibles, descargas, expulsiones, bytes estimados y errores. Exigir 12 distintos y máximo seis en caché.
4. Llegar a la bodega y entrar y salir. Medir desde toque hasta escena confirmada y pintada en ambas direcciones.
5. Repetir en consultorio. Comparar posición con API y verificar el mismo canvas.
6. Recargar dentro del interior y comprobar identidad, zona y salida persistidas.
7. Girar vertical/horizontal/vertical; revisar límites, etiquetas, HUD, dock, zoom y toques sin movimiento involuntario.
8. Cortar Internet durante descarga y transferencia. No confirmar cambios sin respuesta del servidor.
9. Restaurar red. Comprobar reintento, estado confirmado, ausencia de duplicados y continuidad del reloj.
10. Cambiar a otra app y bloquear pantalla 60 s. Reanudar, comparar reloj con servidor y comprobar cámara y recuperación del contexto gráfico.
11. Mantener 15 minutos alternando recorrido y teléfono. Cada minuto registrar temperatura observada, batería %, memoria del proceso, heap si disponible, FPS presentados medios y mínimos y P95 de intervalo de cuadro. Usar traza de Chrome/Perfetto; distinguir RAF de cuadros presentados. Repetir sin depurador para batería. Anotar si un contador no está disponible.
12. Tras diez ciclos de puertas, comparar canvas, listeners, texturas, solicitudes pendientes y memoria con la línea base tras estabilización. Investigar crecimiento sostenido.

## Acta por ejecución

Guardar ficha inicial, cronología, deltas de batería y temperatura, mediciones crudas, trazas y capturas sin identificadores personales. Por caso anotar esperado, observado, resultado, enlace y responsable. Fallar por teletransporte, estado duplicado, pérdida del reloj, más de un canvas o contenido inválido visible. Indicar bloqueos y repetir tras corregir; las ejecuciones virtuales no sustituyen esta acta.