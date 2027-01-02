import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ANIMATION_SET_FORMAT,
  animationDurationMs,
  blockingAnimationFindings,
  textureKeyForFile,
  toPhaserAnimations,
  validateAnimationSet,
  validateTransitions,
} from '../src/animation.mjs';

function frame(index, overrides = {}) {
  return { file: `idle_south_${index}.png`, size: [16, 32], transparent: true, ...overrides };
}

function animation(overrides = {}) {
  return {
    id: 'actor-idle-south',
    state: 'idle',
    direction: 'south',
    fps: 6,
    loop: true,
    anchor: [8, 32],
    frames: [frame(0), frame(1)],
    ...overrides,
  };
}

function set(animations = [animation()]) {
  return { format: ANIMATION_SET_FORMAT, animations };
}

function codes(findings) {
  return findings.map((entry) => entry.code);
}

test('un manifiesto coherente no tiene errores', () => {
  const findings = validateAnimationSet(set());
  assert.deepEqual(blockingAnimationFindings(findings), []);
});

test('detecta fotogramas ausentes y fuentes ambiguas', () => {
  const findings = validateAnimationSet(
    set([
      animation({
        frames: [
          { file: 'missing.png', size: [16, 32], transparent: true },
          { file: 'a.png', atlas: 'actor', frame: 'idle-0', size: [16, 32], transparent: true },
        ],
      }),
    ]),
    { fileExists: (file) => file !== 'missing.png' },
  );
  const result = codes(findings);
  assert.ok(result.includes('MISSING_FRAME_FILE'));
  assert.ok(result.includes('AMBIGUOUS_FRAME'));
});

test('detecta cambios de dimensiones entre fotogramas', () => {
  const findings = validateAnimationSet(
    set([animation({ frames: [frame(0), frame(1, { size: [18, 32] })] })]),
  );
  assert.ok(codes(findings).includes('FRAME_SIZE_MISMATCH'));
});

test('detecta saltos de ancla', () => {
  const findings = validateAnimationSet(
    set([animation({ frames: [frame(0), frame(1, { anchor: [8, 30] })] })]),
  );
  assert.ok(codes(findings).includes('ANCHOR_JUMP'));
});

test('detecta transparencia incoherente', () => {
  const findings = validateAnimationSet(
    set([animation({ frames: [frame(0), frame(1, { transparent: false })] })]),
  );
  assert.ok(codes(findings).includes('TRANSPARENCY_MISMATCH'));
});

test('detecta ids duplicados, estados y direcciones inválidas', () => {
  const findings = validateAnimationSet(
    set([animation(), animation(), animation({ id: 'otro', state: 'correr', direction: 'up' })]),
  );
  const result = codes(findings);
  assert.ok(result.includes('DUPLICATE_ANIMATION_ID'));
  assert.ok(result.includes('UNKNOWN_ANIMATION_STATE'));
  assert.ok(result.includes('UNKNOWN_ANIMATION_DIRECTION'));
});

test('detecta direcciones incompatibles dentro de un estado', () => {
  const findings = validateAnimationSet(
    set([
      animation({ id: 'idle-south', direction: 'south' }),
      animation({ id: 'idle-none', direction: 'none' }),
    ]),
  );
  assert.ok(codes(findings).includes('INCOMPATIBLE_DIRECTION_SET'));
});

test('avisa de fps, loop y número de fotogramas distintos entre direcciones', () => {
  const findings = validateAnimationSet(
    set([
      animation({ id: 'walk-south', state: 'walk', direction: 'south', fps: 6 }),
      animation({ id: 'walk-north', state: 'walk', direction: 'north', fps: 10, loop: false }),
      animation({
        id: 'walk-east',
        state: 'walk',
        direction: 'east',
        frames: [frame(0), frame(1), frame(2)],
      }),
    ]),
  );
  const result = codes(findings);
  assert.ok(result.includes('INCOMPATIBLE_FPS'));
  assert.ok(result.includes('INCOMPATIBLE_LOOP'));
  assert.ok(result.includes('FRAME_COUNT_MISMATCH'));
});

test('detecta atlas no registrado y usa dimensiones reales del archivo', () => {
  const findings = validateAnimationSet(
    set([
      animation({
        frames: [{ atlas: 'desconocido', frame: 'a' }, { file: 'real.png' }],
      }),
    ]),
    {
      atlasIds: ['actor'],
      dimensionOf: () => [16, 32],
    },
  );
  assert.ok(codes(findings).includes('UNKNOWN_ATLAS'));
});

test('traduce a Phaser con claves estables y repetición correcta', () => {
  const original = set([
    animation({
      frames: [
        { atlas: 'actor', frame: 'idle-south-0' },
        { atlas: 'actor', frame: 'idle-south-1' },
      ],
    }),
    animation({ id: 'actor-walk-south', state: 'walk', loop: false }),
  ]);
  const { animations, findings } = toPhaserAnimations(original);
  assert.deepEqual(findings, []);
  assert.equal(animations[0].key, 'actor-idle-south');
  assert.deepEqual(animations[0].frames[0], { key: 'actor', frame: 'idle-south-0' });
  assert.equal(animations[0].repeat, -1);
  assert.equal(animations[1].repeat, 0);
  assert.equal(animations[1].frameRate, 6);
  assert.equal(animations[0].durationMs, Math.round((2 / 6) * 1000));
});

test('la duración respeta duraciones explícitas por fotograma', () => {
  assert.equal(
    animationDurationMs({ fps: 1, frames: [{ durationMs: 120 }, { durationMs: 80 }] }),
    200,
  );
});

test('las claves de textura no colisionan entre rutas', () => {
  assert.equal(textureKeyForFile('sprites/actor_idle.png'), 'sprites:actor_idle');
  assert.notEqual(textureKeyForFile('a/b.png'), textureKeyForFile('a-b.png'));
});

test('las transiciones solo referencian animaciones existentes', () => {
  const findings = validateTransitions(set(), [
    { from: 'actor-idle-south', to: 'actor-walk-south' },
  ]);
  assert.deepEqual(codes(findings), ['UNKNOWN_TRANSITION_TARGET']);
});
