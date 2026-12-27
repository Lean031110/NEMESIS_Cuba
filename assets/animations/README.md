# Manifiestos de animación

Vacío a propósito: todavía no hay spritesheets aprobados. El piloto se dibuja en
runtime (`apps/web/src/game/actor.ts`) y publicar aquí una lista de fotogramas
que no existen crearía deriva.

Cuando llegue el primer spritesheet de Krea, guarda el conjunto como
`<categoria>-<estado>.animation.json` con formato `nemesis.animation-set/1`
(ver `docs/art/ANIMATION_SYSTEM.md`). `npm run assets:check` lo validará y
`toPhaserAnimations` producirá las claves del motor.
