/**
 * Carga bajo demanda de los paquetes de escena provinciales.
 *
 * Cada provincia es un módulo separado: abrir el atlas nacional no descarga las
 * 168 escenas. El paquete se verifica antes de usarlo.
 */
import { verifySceneBundle, type SettlementSceneBundle } from '@nemesis/geography';

type JsonModule = { readonly default: unknown };

const compareStrings = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const LOADERS: Readonly<Record<string, () => Promise<JsonModule>>> = Object.freeze({
  '21': () => import('@nemesis/geography/data/scenes/21.json'),
  '22': () => import('@nemesis/geography/data/scenes/22.json'),
  '23': () => import('@nemesis/geography/data/scenes/23.json'),
  '24': () => import('@nemesis/geography/data/scenes/24.json'),
  '25': () => import('@nemesis/geography/data/scenes/25.json'),
  '26': () => import('@nemesis/geography/data/scenes/26.json'),
  '27': () => import('@nemesis/geography/data/scenes/27.json'),
  '28': () => import('@nemesis/geography/data/scenes/28.json'),
  '29': () => import('@nemesis/geography/data/scenes/29.json'),
  '30': () => import('@nemesis/geography/data/scenes/30.json'),
  '31': () => import('@nemesis/geography/data/scenes/31.json'),
  '32': () => import('@nemesis/geography/data/scenes/32.json'),
  '33': () => import('@nemesis/geography/data/scenes/33.json'),
  '34': () => import('@nemesis/geography/data/scenes/34.json'),
  '35': () => import('@nemesis/geography/data/scenes/35.json'),
  '4001': () => import('@nemesis/geography/data/scenes/4001.json'),
});

const cache = new Map<string, SettlementSceneBundle>();

export async function loadProvinceScenePack(provinceCode: string): Promise<SettlementSceneBundle> {
  const cached = cache.get(provinceCode);
  if (cached !== undefined) return cached;
  const loader = LOADERS[provinceCode];
  if (loader === undefined) throw new Error(`provincia sin paquete de escenas: ${provinceCode}`);
  const module = await loader();
  if (!verifySceneBundle(module.default)) {
    throw new Error(`paquete de escenas inválido para la provincia ${provinceCode}`);
  }
  cache.set(provinceCode, module.default);
  return module.default;
}

export function scenePackCodes(): readonly string[] {
  return Object.keys(LOADERS).sort(compareStrings);
}
