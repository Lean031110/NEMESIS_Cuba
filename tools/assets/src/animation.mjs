/**
 * Sistema de animaciones: validación y traducción a Phaser.
 *
 * Admite spritesheets, fotogramas independientes y atlas. El manifiesto es la
 * fuente única: duraciones, FPS, bucle, direcciones, estado, ancla y
 * transiciones. El validador comprueba lo que un atlas roto esconde: fotogramas
 * ausentes, cambios de tamaño, saltos de ancla, transparencia incoherente y
 * animaciones del mismo estado que no encajan entre direcciones.
 *
 * Regla de autoridad: la animación es presentación. El servidor decide
 * posición, estado de vida y acciones; el manifiesto solo describe cómo se ve
 * un estado ya confirmado.
 */
export const ANIMATION_SET_FORMAT = 'nemesis.animation-set/1';

/** Estados aprobados en doc 24 §5. */
export const ANIMATION_STATES = Object.freeze([
  'idle',
  'walk',
  'run',
  'interact',
  'sit',
  'carry',
  'phone',
  'work',
  'sleep',
  'damage',
  'emote',
]);

export const ANIMATION_DIRECTIONS = Object.freeze(['north', 'south', 'east', 'west']);

/** Direcciones que solo tienen sentido en un recurso no direccional. */
export const OMNI_DIRECTION = 'none';

export const MAX_FPS = 60;
export const ANCHOR_TOLERANCE_PX = 0;

function finding(code, severity, message, detail = undefined) {
  return detail === undefined ? { code, severity, message } : { code, severity, message, detail };
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Valida un manifiesto de animaciones. */
export function validateAnimationSet(set, options = {}) {
  const findings = [];
  const fileExists = options.fileExists ?? (() => true);
  const atlasIds = options.atlasIds ? new Set(options.atlasIds) : null;
  const dimensionOf = options.dimensionOf ?? null;
  const anchorTolerance = options.anchorTolerance ?? ANCHOR_TOLERANCE_PX;

  if (!isPlainObject(set)) {
    return [finding('INVALID_ANIMATION_SET', 'error', 'el manifiesto debe ser un objeto')];
  }
  if (set.format !== ANIMATION_SET_FORMAT) {
    findings.push(
      finding('INVALID_ANIMATION_FORMAT', 'error', `format debe ser ${ANIMATION_SET_FORMAT}`),
    );
  }
  if (!Array.isArray(set.animations) || set.animations.length === 0) {
    findings.push(finding('EMPTY_ANIMATION_SET', 'error', 'animations no puede estar vacío'));
    return findings;
  }

  const ids = new Set();
  const byState = new Map();
  for (const [index, animation] of set.animations.entries()) {
    const at = `animations[${index}]`;
    if (!isPlainObject(animation)) {
      findings.push(finding('INVALID_ANIMATION', 'error', `${at} no es un objeto`));
      continue;
    }
    if (typeof animation.id !== 'string' || !/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(animation.id)) {
      findings.push(finding('INVALID_ANIMATION_ID', 'error', `${at}.id debe ser un slug estable`));
    } else if (ids.has(animation.id)) {
      findings.push(
        finding('DUPLICATE_ANIMATION_ID', 'error', `animación duplicada: ${animation.id}`),
      );
    } else {
      ids.add(animation.id);
    }
    if (!ANIMATION_STATES.includes(animation.state)) {
      findings.push(
        finding(
          'UNKNOWN_ANIMATION_STATE',
          'error',
          `${at}.state desconocido: ${String(animation.state)}`,
        ),
      );
    }
    const direction = animation.direction ?? OMNI_DIRECTION;
    if (direction !== OMNI_DIRECTION && !ANIMATION_DIRECTIONS.includes(direction)) {
      findings.push(
        finding(
          'UNKNOWN_ANIMATION_DIRECTION',
          'error',
          `${at}.direction desconocida: ${String(direction)}`,
        ),
      );
    }
    if (
      typeof animation.fps !== 'number' ||
      !Number.isFinite(animation.fps) ||
      animation.fps <= 0
    ) {
      findings.push(finding('INVALID_FPS', 'error', `${at}.fps debe ser un número positivo`));
    } else if (animation.fps > MAX_FPS) {
      findings.push(
        finding('FPS_TOO_HIGH', 'warning', `${at}.fps ${animation.fps} supera ${MAX_FPS}`),
      );
    }
    if (typeof animation.loop !== 'boolean') {
      findings.push(finding('INVALID_LOOP', 'error', `${at}.loop debe ser booleano`));
    }
    if (
      !Array.isArray(animation.anchor) ||
      animation.anchor.length !== 2 ||
      !animation.anchor.every(Number.isInteger)
    ) {
      findings.push(finding('INVALID_ANIMATION_ANCHOR', 'error', `${at}.anchor debe ser [x, y]`));
    }
    if (!Array.isArray(animation.frames) || animation.frames.length === 0) {
      findings.push(finding('EMPTY_ANIMATION', 'error', `${at} no tiene fotogramas`));
      continue;
    }

    let expectedSize = null;
    let expectedTransparency = null;
    for (const [frameIndex, frame] of animation.frames.entries()) {
      const frameAt = `${at}.frames[${frameIndex}]`;
      if (!isPlainObject(frame)) {
        findings.push(finding('INVALID_FRAME', 'error', `${frameAt} no es un objeto`));
        continue;
      }
      const hasFile = typeof frame.file === 'string';
      const hasAtlas = typeof frame.atlas === 'string' && typeof frame.frame === 'string';
      if (hasFile === hasAtlas) {
        findings.push(
          finding(
            'AMBIGUOUS_FRAME',
            'error',
            `${frameAt} debe declarar exactamente una fuente: file o atlas+frame`,
          ),
        );
      }
      if (hasFile && !fileExists(frame.file)) {
        findings.push(
          finding('MISSING_FRAME_FILE', 'error', `${frameAt}.file no existe: ${frame.file}`),
        );
      }
      if (hasAtlas && atlasIds !== null && !atlasIds.has(frame.atlas)) {
        findings.push(
          finding('UNKNOWN_ATLAS', 'error', `${frameAt}.atlas no registrado: ${frame.atlas}`),
        );
      }
      if (
        frame.durationMs !== undefined &&
        (typeof frame.durationMs !== 'number' || frame.durationMs <= 0)
      ) {
        findings.push(
          finding('INVALID_FRAME_DURATION', 'error', `${frameAt}.durationMs debe ser positivo`),
        );
      }
      if (frame.size !== undefined) {
        if (
          !Array.isArray(frame.size) ||
          frame.size.length !== 2 ||
          !frame.size.every((value) => Number.isInteger(value) && value > 0)
        ) {
          findings.push(finding('INVALID_FRAME_SIZE', 'error', `${frameAt}.size inválido`));
        } else if (expectedSize === null) {
          expectedSize = frame.size;
        } else if (frame.size[0] !== expectedSize[0] || frame.size[1] !== expectedSize[1]) {
          findings.push(
            finding(
              'FRAME_SIZE_MISMATCH',
              'error',
              `${frameAt} mide ${frame.size.join('x')} y la animación empezó en ${expectedSize.join('x')}`,
            ),
          );
        }
      } else if (dimensionOf && hasFile) {
        const size = dimensionOf(frame.file);
        if (size) {
          if (expectedSize === null) expectedSize = size;
          else if (size[0] !== expectedSize[0] || size[1] !== expectedSize[1]) {
            findings.push(
              finding(
                'FRAME_SIZE_MISMATCH',
                'error',
                `${frameAt} mide ${size.join('x')} y la animación empezó en ${expectedSize.join('x')}`,
              ),
            );
          }
        }
      }

      if (frame.anchor !== undefined) {
        if (
          !Array.isArray(frame.anchor) ||
          frame.anchor.length !== 2 ||
          !frame.anchor.every(Number.isInteger)
        ) {
          findings.push(finding('INVALID_FRAME_ANCHOR', 'error', `${frameAt}.anchor inválido`));
        } else if (Array.isArray(animation.anchor)) {
          const jump =
            Math.abs(frame.anchor[0] - animation.anchor[0]) > anchorTolerance ||
            Math.abs(frame.anchor[1] - animation.anchor[1]) > anchorTolerance;
          if (jump) {
            findings.push(
              finding(
                'ANCHOR_JUMP',
                'error',
                `${frameAt}.anchor ${frame.anchor.join(',')} salta respecto a ${animation.anchor.join(',')}`,
              ),
            );
          }
        }
      }

      if (frame.transparent !== undefined) {
        if (typeof frame.transparent !== 'boolean') {
          findings.push(
            finding(
              'INVALID_FRAME_TRANSPARENCY',
              'error',
              `${frameAt}.transparent debe ser booleano`,
            ),
          );
        } else if (expectedTransparency === null) {
          expectedTransparency = frame.transparent;
        } else if (frame.transparent !== expectedTransparency) {
          findings.push(
            finding(
              'TRANSPARENCY_MISMATCH',
              'error',
              `${frameAt} cambia el uso de transparencia dentro de la misma animación`,
            ),
          );
        }
      }
    }

    if (isPlainObject(animation) && ANIMATION_STATES.includes(animation.state)) {
      const key = animation.state;
      const entry = byState.get(key) ?? {
        fps: new Set(),
        loop: new Set(),
        frameCounts: new Set(),
        directions: new Set(),
      };
      entry.fps.add(animation.fps);
      entry.loop.add(animation.loop);
      entry.frameCounts.add(Array.isArray(animation.frames) ? animation.frames.length : 0);
      entry.directions.add(direction);
      byState.set(key, entry);
    }
  }

  for (const [state, entry] of byState) {
    if (entry.fps.size > 1) {
      findings.push(
        finding(
          'INCOMPATIBLE_FPS',
          'warning',
          `el estado ${state} mezcla FPS: ${[...entry.fps].join(', ')}`,
        ),
      );
    }
    if (entry.loop.size > 1) {
      findings.push(
        finding('INCOMPATIBLE_LOOP', 'warning', `el estado ${state} mezcla loop y no-loop`),
      );
    }
    if (entry.frameCounts.size > 1) {
      findings.push(
        finding(
          'FRAME_COUNT_MISMATCH',
          'warning',
          `el estado ${state} tiene direcciones con distinto número de fotogramas: ${[...entry.frameCounts].join(', ')}`,
        ),
      );
    }
    if (entry.directions.size > 1 && entry.directions.has(OMNI_DIRECTION)) {
      findings.push(
        finding(
          'INCOMPATIBLE_DIRECTION_SET',
          'error',
          `el estado ${state} mezcla dirección 'none' con direcciones cardinales`,
        ),
      );
    }
  }

  return findings;
}

export function blockingAnimationFindings(findings) {
  return findings.filter((entry) => entry.severity === 'error');
}

/** Duración derivada de fotogramas y FPS, sin confiar en un campo libre. */
export function animationDurationMs(animation) {
  const explicit = animation.frames.reduce((total, frame) => total + (frame.durationMs ?? 0), 0);
  if (explicit > 0) return explicit;
  return Math.round((animation.frames.length / animation.fps) * 1000);
}

/**
 * Traduce el manifiesto al contrato de Phaser 4.
 *
 * `frames` usa `{ key, frame }` para atlas o `{ key }` para archivos sueltos.
 * El llamador registra cada textura con `assetLoader` antes de crear la
 * animación. Las claves son los `id` del manifiesto: nunca se renombran en el
 * cliente.
 */
export function toPhaserAnimations(set) {
  const animations = [];
  const findings = [];
  for (const animation of set.animations ?? []) {
    const frames = [];
    for (const frame of animation.frames ?? []) {
      if (typeof frame.atlas === 'string') {
        frames.push({ key: frame.atlas, frame: frame.frame });
      } else if (typeof frame.file === 'string') {
        frames.push({ key: textureKeyForFile(frame.file) });
      } else {
        findings.push(
          finding('UNCONVERTIBLE_FRAME', 'error', `fotograma sin fuente en ${animation.id}`),
        );
      }
    }
    if (frames.length === 0) continue;
    animations.push({
      key: animation.id,
      frames,
      frameRate: animation.fps,
      repeat: animation.loop ? -1 : 0,
      // `durationMs` es informativo; Phaser manda con frameRate.
      durationMs: animationDurationMs(animation),
    });
  }
  return { animations, findings };
}

/** Clave de textura estable a partir de la ruta del archivo. */
export function textureKeyForFile(file) {
  return String(file)
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-zA-Z0-9/_-]+/g, '-')
    .replaceAll('/', ':');
}

/** Declaración de transición entre estados, validada contra los estados reales. */
export function validateTransitions(set, transitions) {
  const findings = [];
  const ids = new Set((set.animations ?? []).map((animation) => animation.id));
  for (const [index, transition] of (transitions ?? []).entries()) {
    if (!ids.has(transition.from)) {
      findings.push(
        finding('UNKNOWN_TRANSITION_SOURCE', 'error', `transitions[${index}].from no existe`),
      );
    }
    if (!ids.has(transition.to)) {
      findings.push(
        finding('UNKNOWN_TRANSITION_TARGET', 'error', `transitions[${index}].to no existe`),
      );
    }
  }
  return findings;
}
