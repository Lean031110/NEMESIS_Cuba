import type Phaser from 'phaser';
import type { MovementDirection } from './movementClient';
import { footDepth, poseFrame } from './presentation';

const WIDTH = 20;
const HEIGHT = 32;

/** Arte procedural del piloto TEST_ONLY. Un atlas por camiseta y juego.
 * El TextureManager de Phaser libera las texturas al destruir el juego. */
function actorAtlas(scene: Phaser.Scene, shirt: number): string {
  const key = 'pilot:actor:' + shirt;
  if (scene.textures.exists(key)) return key;
  const atlas = scene.textures.createCanvas(key, WIDTH * 3, HEIGHT * 4);
  if (!atlas) throw new Error('No se pudo crear la textura del personaje');
  const ctx = atlas.getContext();
  const directions = ['south', 'north', 'east', 'west'] as const;
  directions.forEach((direction, row) => {
    for (let frame = 0; frame < 3; frame++) {
      const x = frame * WIDTH,
        y = row * HEIGHT;
      atlas.add(direction + '-' + frame, 0, x, y, WIDTH, HEIGHT);
      ctx.save();
      ctx.translate(x, y);
      if (direction === 'west') {
        ctx.translate(WIDTH, 0);
        ctx.scale(-1, 1);
      }
      const side = direction === 'east' || direction === 'west';
      const stride = [0, 2, -2][frame] ?? 0;
      const ink = '#2f2119',
        skin = '#d6a477',
        jeans = '#2f3b4a';
      const cloth = '#' + shirt.toString(16).padStart(6, '0');
      function rect(color: string, left: number, top: number, w: number, h: number) {
        ctx.fillStyle = color;
        ctx.fillRect(left, top, w, h);
      }
      for (const sign of [-1, 1]) {
        const leg = 8 + sign * (side ? stride : 3);
        const lift = sign * stride > 0 ? 2 : 0;
        rect(jeans, leg, 21, 4, 10 - lift);
        rect(ink, leg, 29 - lift, 5, 3);
        const arm = 8 + sign * (side ? -stride : 6);
        rect(skin, arm, 15, 4, 8 - lift);
        rect(cloth, arm, 13, 4, 5);
      }
      rect(cloth, 5, 12, 10, 11);
      rect(skin, 8, 10, 4, 4);
      rect(skin, 5, 3, 11, 8);
      rect(ink, 4, 1, 11, 5);
      rect(ink, 6, 0, 7, 2);
      rect(ink, 4, 4, side ? 5 : 2, 4);
      if (direction === 'north') rect(ink, 5, 5, 11, 5);
      else {
        rect(ink, 13, 6, 2, 2);
        if (!side) rect(ink, 7, 6, 2, 2);
      }
      ctx.restore();
    }
  });
  atlas.refresh();
  return key;
}

export function createActor(
  scene: Phaser.Scene,
  x: number,
  y: number,
  shirt: number,
  name: string,
  activity: string,
) {
  const container = scene.add.container(x, y).setDepth(footDepth(y));
  const shadow = scene.add.ellipse(0, -1, 18, 5, 0x000000, 0.35);
  const body = scene.add.image(0, 0, actorAtlas(scene, shirt), 'south-0').setOrigin(0.5, 1);
  const style = {
    fontFamily: 'monospace',
    fontSize: '15px',
    color: '#fff1d2',
    backgroundColor: '#1b1209aa',
  };
  const label = scene.add.text(0, -HEIGHT - 2, name, style).setOrigin(0.5, 1);
  const detail = scene.add
    .text(0, 3, activity, { ...style, fontSize: '12px', color: '#f7d9a0' })
    .setOrigin(0.5, 0);
  container.add([shadow, body, label, detail]);
  function pose(facing: MovementDirection, walking: boolean, time: number) {
    const frame = poseFrame(facing, walking, time);
    if (body.frame.name !== frame) body.setFrame(frame);
  }
  return { container, label, activity: detail, pose };
}
