/**
 * Plan de efectos ambientales ligeros con el atlas `effects-ambient-v001`.
 *
 * El plan es puro y determinista: depende de la geometría real de la escena
 * (palmeras, mar, coches) y de la preferencia de movimiento reducido. No hay
 * clima inventado: las hojas solo aparecen si hay vegetación, las ondas solo
 * si hay mar, el polvo solo mientras el personaje camina de verdad y el
 * brillo solo al llegar a un destino confirmado.
 */
import type { TerritorySceneConfig } from './sceneModel';

export interface AmbientEffectPlan {
  /** Hojas arrastradas cerca de palmeras/árboles (bucle). */
  readonly leaf: boolean;
  /** Ondas en la costa (bucle). */
  readonly ripple: boolean;
  /** Polvo de pisada mientras el jugador camina (one-shot). */
  readonly dust: boolean;
  /** Destello al llegar al destino confirmado (one-shot). */
  readonly sparkle: boolean;
  /** Sombra suave bajo vehículos (estática, siempre). */
  readonly vehicleShadow: boolean;
  readonly reduceMotion: boolean;
}

export const AMBIENT_EFFECT_FRAMES = Object.freeze({
  leaf: Object.freeze(['leaf-a', 'leaf-b'] as const),
  ripple: Object.freeze(['ripple-a', 'ripple-b'] as const),
  dust: Object.freeze(['dust'] as const),
  sparkle: Object.freeze(['sparkle'] as const),
  shadow: Object.freeze(['soft-shadow'] as const),
});

export const AMBIENT_LOOP_INTERVAL_MS = 340;
export const AMBIENT_DUST_INTERVAL_MS = 260;

export function ambientEffectPlan(
  config: TerritorySceneConfig,
  reduceMotion: boolean,
): AmbientEffectPlan {
  const hasVegetation = config.decorations.some(
    (decoration) => decoration.kind === 'palm' || decoration.kind === 'tree',
  );
  const hasSea = config.coastal.some((feature) => feature.kind === 'sea');
  return {
    leaf: hasVegetation && !reduceMotion,
    ripple: hasSea && !reduceMotion,
    dust: !reduceMotion,
    sparkle: !reduceMotion,
    vehicleShadow: config.decorations.some((decoration) => decoration.kind === 'car'),
    reduceMotion,
  };
}

/** Frame que alterna un bucle ambiental; determinista por tiempo. */
export function ambientLoopFrame(kind: 'leaf' | 'ripple', time: number): string {
  const frames = AMBIENT_EFFECT_FRAMES[kind];
  const step = Math.floor(Math.max(0, time) / AMBIENT_LOOP_INTERVAL_MS) % frames.length;
  return frames[step] ?? frames[0];
}

/** Todos los frames del atlas que el plan consume. */
export function ambientFramesUsed(plan: AmbientEffectPlan): readonly string[] {
  const frames = new Set<string>();
  if (plan.leaf) {
    for (const frame of AMBIENT_EFFECT_FRAMES.leaf) frames.add(frame);
  }
  if (plan.ripple) {
    for (const frame of AMBIENT_EFFECT_FRAMES.ripple) frames.add(frame);
  }
  if (plan.dust) {
    for (const frame of AMBIENT_EFFECT_FRAMES.dust) frames.add(frame);
  }
  if (plan.sparkle) {
    for (const frame of AMBIENT_EFFECT_FRAMES.sparkle) frames.add(frame);
  }
  if (plan.vehicleShadow) {
    for (const frame of AMBIENT_EFFECT_FRAMES.shadow) frames.add(frame);
  }
  return [...frames].sort();
}

/** Posiciones deterministas de hojas cerca de la vegetación real. */
export function leafAnchors(
  config: TerritorySceneConfig,
): readonly { readonly x: number; readonly y: number; readonly seed: number }[] {
  return config.decorations
    .filter((decoration) => decoration.kind === 'palm' || decoration.kind === 'tree')
    .slice(0, 8)
    .map((decoration, index) => ({
      x: decoration.x * config.pixelsPerUnit,
      y: decoration.y * config.pixelsPerUnit - 40,
      seed: index,
    }));
}
