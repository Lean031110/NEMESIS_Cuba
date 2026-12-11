import type Phaser from 'phaser';

// Phaser.Scenes.DESTROYED. Se evita importar el runtime de Phaser solo para una constante.
const SCENE_DESTROYED = 9;

export function isSceneDestroyed(scene: Phaser.Scene): boolean {
  return (scene.sys as { settings?: { status?: number } }).settings?.status === SCENE_DESTROYED;
}
