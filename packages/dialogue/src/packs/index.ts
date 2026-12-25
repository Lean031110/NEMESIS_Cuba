import type { DialogueHelpArticle, DialoguePack, NpcPersonalityTrait } from '../types.js';
import { CORE_ES } from './core-es.js';
import { MARTA_BODEGA } from './marta-bodega.js';
import { ERNESTO_ESCUELA } from './ernesto-escuela.js';
import { YOLANDA_CONSULTORIO } from './yolanda-consultorio.js';
import { NENA_PARQUE } from './nena-parque.js';
import { PABLO_MUSICO } from './pablo-musico.js';
import { LUCIA_ESCUELA } from './lucia-escuela.js';
import { HELP_ARTICLES, HELP_ES } from './help-es.js';

export interface NpcDialogueProfile {
  readonly npcId: string;
  readonly traits: readonly NpcPersonalityTrait[];
  readonly pack: DialoguePack;
}

/**
 * Perfiles del primer barrio. Solo los seis NPC que existen en la simulación
 * integrada; no se declara población nacional inventada.
 */
export const NEIGHBORHOOD_NPC_PROFILES: readonly NpcDialogueProfile[] = Object.freeze([
  {
    npcId: 'npc-marta-bodega',
    traits: ['servicial', 'campechana', 'practica'],
    pack: MARTA_BODEGA,
  },
  { npcId: 'npc-ernesto-escuela', traits: ['formal', 'seria', 'estudiosa'], pack: ERNESTO_ESCUELA },
  {
    npcId: 'npc-yolanda-consultorio',
    traits: ['cuidadosa', 'seria', 'servicial'],
    pack: YOLANDA_CONSULTORIO,
  },
  { npcId: 'npc-nena-parque', traits: ['habladora', 'campechana', 'juguetona'], pack: NENA_PARQUE },
  { npcId: 'npc-pablo-musico', traits: ['musical', 'campechana', 'reservada'], pack: PABLO_MUSICO },
  {
    npcId: 'npc-lucia-estudiante',
    traits: ['estudiosa', 'formal', 'reservada'],
    pack: LUCIA_ESCUELA,
  },
]);

export function profileForNpc(npcId: string): NpcDialogueProfile | null {
  return NEIGHBORHOOD_NPC_PROFILES.find((profile) => profile.npcId === npcId) ?? null;
}

/** Paquetes que usa un NPC del barrio: base común + su contenido específico. */
export function packsForNpc(npcId: string): readonly DialoguePack[] | null {
  const profile = profileForNpc(npcId);
  if (profile === null) return null;
  return [CORE_ES, profile.pack];
}

/** Todos los paquetes del barrio, útil para auditoría de contenido. */
export const ALL_NEIGHBORHOOD_PACKS: readonly DialoguePack[] = Object.freeze([
  CORE_ES,
  ...NEIGHBORHOOD_NPC_PROFILES.map((profile) => profile.pack),
]);

export const HELP_PACKS: readonly DialoguePack[] = Object.freeze([HELP_ES]);

const APP_ARTICLES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  economy: ['help-economy', 'help-character', 'help-rules'],
  economy_world: ['help-economy', 'help-rules'],
  missions: ['help-missions', 'help-first-steps', 'help-rules'],
  social: ['help-social', 'help-chat', 'help-rules'],
  chat: ['help-chat', 'help-social', 'help-rules'],
  profile: ['help-character', 'help-account', 'help-economy'],
  world: ['help-travel', 'help-first-steps', 'help-status'],
  help: HELP_ARTICLES.map((article) => article.articleId),
  account: ['help-account', 'help-rules'],
});

/** Artículos relevantes para la pantalla actual, sin inventar rutas nuevas. */
export function helpArticlesFor(app: string | null, screen: string | null): DialogueHelpArticle[] {
  const byId = new Map(HELP_ARTICLES.map((article) => [article.articleId, article]));
  const ids = app === null ? [] : (APP_ARTICLES[app] ?? []);
  const chosen = ids
    .map((id) => byId.get(id))
    .filter((article): article is DialogueHelpArticle => article !== undefined);
  if (chosen.length === 0) {
    const fallback = [
      byId.get('help-first-steps'),
      byId.get('help-account'),
      byId.get('help-report'),
    ].filter((article): article is DialogueHelpArticle => article !== undefined);
    return fallback;
  }
  if (screen !== null && screen.length > 0) {
    // La pantalla se conserva para telemetría agregada; el catálogo escrito no
    // promete contenido específico que no exista.
    return chosen;
  }
  return chosen;
}

export { CORE_ES } from './core-es.js';
export { MARTA_BODEGA } from './marta-bodega.js';
export { ERNESTO_ESCUELA } from './ernesto-escuela.js';
export { YOLANDA_CONSULTORIO } from './yolanda-consultorio.js';
export { NENA_PARQUE } from './nena-parque.js';
export { PABLO_MUSICO } from './pablo-musico.js';
export { LUCIA_ESCUELA } from './lucia-escuela.js';
export { HELP_ARTICLES, HELP_ES } from './help-es.js';
