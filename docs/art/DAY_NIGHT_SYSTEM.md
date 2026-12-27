# Ciclo de día y noche

`tools/assets/src/lighting.mjs` · `apps/web/src/game/assets/environment.ts`

## 1. Fuente de tiempo

El reloj es del servidor (`worldTimeMs`, `/api/…/clock`). El cliente solo
proyecta y decora:

1. `useWorldClock` publica un instante confirmado.
2. `GameView` lo pasa a `NeighborhoodScene.setWorldTimeMs(ms)`.
3. La escena consulta la tabla y ajusta tinte y farolas.
4. El reloj **no se detiene ni se reinicia** por una transformación gráfica.

Sin reloj confirmado (`null`) la capa se apaga: no se inventa una hora.

## 2. Fases

`late_night`, `dawn`, `morning`, `midday`, `afternoon`, `sunset`, `night`, con
etiquetas en `DAY_PHASE_LABELS`. Los límites están en `PHASE_BOUNDARIES`; una
fase nunca se solapa con otra.

## 3. Tabla

`buildDayNightTable()` produce 144 muestras (cada 10 minutos) con:

```js
{
  minuteOfDay, phase, label,
  ambient: { color: '#rrggbb', alpha },
  windowLight: 0…1,
  lampLight: 0…1,
  shadow: { alpha, lengthFactor, azimuthDeg },
  mode: 'overlay'
}
```

Se publica en `apps/web/src/game/assets/data/day-night.json` y el motor la indexa
con `lightingAtMinute` (sin interpolar). El tinte usa la zona IANA
`America/Havana`, con horario de verano real.

## 4. Estrategia por capas, no por versiones

`doc 24 §11` prohíbe duplicar assets por hora. Aquí:

- Un rectángulo de tinte cubre el mundo (profundidad 90).
- Cada farola recibe un resplandor cálido translúcido (profundidad 91), con
  alfa `lampLight × 0.22`. No se usa mezcla aditiva: en el renderizador WebGL
  del arnés E2E vuelve negro el canvas completo.
- Las ventanas iluminadas son una **variante del prefab** que el generador
  hornea para plantas altas; no se cargan sprites nocturnos por edificio.

Coste: 1 objeto + N farolas, sin texturas nuevas ni descargas.

## 5. Valores provisionales (TEST_ONLY)

Los hexadecimales y alfas son de trabajo, derivados de doc 24 §3. `LIGHT-001`
sigue sin propietario: la tabla es un acuerdo técnico, no arte aprobado. Cambiar
la tabla exige regenerar `day-night.json` y ejecutar `npm run assets:check` y
`npm test -w @nemesis/web`.

## 6. Comprobaciones

- 144 muestras, `stepMinutes` divide 1440, alfa entre 0 y 0.6.
- Noche más oscura que mediodía; luces de ventana y farola solo de noche.
- Mediodía correcto en enero y julio (DST).
- `lightingAt(null) === null`.
