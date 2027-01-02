/**
 * Lucía, estudiante de la Escuela República.
 */
import type { DialoguePack } from '../types.js';
import {
  firstMeeting,
  knownEvent,
  knownPlayer,
  n,
  offShift,
  onShift,
  optionToIntent,
  rel,
  trait,
  v,
} from './builders.js';
import { CORE_ES_FALLBACK } from './core-es.js';

export const LUCIA_ESCUELA: DialoguePack = {
  packId: 'npc-lucia-escuela',
  version: 1,
  locale: 'es-CU',
  npcId: 'npc-lucia-estudiante',
  author: 'Equipo de contenido NÉMESIS CUBA',
  editor: 'Narrativa',
  reviewStatus: 'reviewed',
  intents: [],
  nodes: [
    n('lucia-identity', 'npc.identity', 'identidad', [
      v('lucia-identity-first', 'Soy Lucía, estudio en la Escuela República. Mucho gusto.', {
        when: [firstMeeting()],
        priority: 40,
      }),
      v('lucia-identity-known', 'Lucía, la estudiante. Ya nos hemos visto por la escuela.', {
        when: [knownPlayer()],
        priority: 38,
      }),
      v('lucia-identity', 'Soy Lucía, estudiante del barrio.', { priority: 30 }),
    ]),
    n('lucia-occupation', 'npc.occupation', 'trabajo', [
      v(
        'lucia-occupation-class',
        'Ahora estoy en clases. Estudiar aquí es un trabajo también, aunque no paguen.',
        {
          when: [onShift()],
          priority: 40,
        },
      ),
      v('lucia-occupation-off', 'Ahora no estoy en la escuela. Estudio, pero también descanso.', {
        when: [offShift()],
        priority: 40,
      }),
      v(
        'lucia-occupation',
        'Estudio en la Escuela República. Quiero aprender bien, no solo pasar.',
        {
          priority: 32,
          options: [
            optionToIntent('lucia-occupation-schedule', '¿Cuál es tu horario?', 'npc.schedule'),
          ],
        },
      ),
    ]),
    n('lucia-schedule', 'npc.schedule', 'trabajo', [
      v('lucia-schedule-shift', 'Estoy en horario de clases. Mi horario es {{npc.schedule}}.', {
        when: [onShift()],
        priority: 42,
      }),
      v('lucia-schedule-off', 'Ahora estoy libre. Mi horario de clases es {{npc.schedule}}.', {
        when: [offShift()],
        priority: 42,
      }),
      v('lucia-schedule', 'Mi horario es {{npc.schedule}}.', { priority: 30 }),
    ]),
    n('lucia-services', 'place.services', 'lugar', [
      v(
        'lucia-services-school',
        'La escuela es para estudiar y para las tareas de la comunidad. Si buscas trabajo o misiones, aquí te orientan.',
        {
          when: [onShift()],
          priority: 44,
        },
      ),
      v('lucia-services', 'La Escuela República es el lugar de estudio del barrio.', {
        priority: 34,
      }),
    ]),
    n('lucia-location', 'place.location', 'lugar', [
      v('lucia-location-place', 'Estoy en {{place.name}}, en el barrio. No tiene pérdida.', {
        priority: 36,
      }),
      v('lucia-location', 'La escuela queda cerca del centro. Pregunta y llegas.', {
        priority: 30,
      }),
    ]),
    n('lucia-events', 'world.recent_event', 'mundo', [
      v('lucia-events-school', 'De la escuela: {{event.summary}}', {
        when: [knownEvent('escuela')],
        priority: 54,
        bindings: { eventTopic: 'escuela' },
      }),
      v('lucia-events-barrio', 'Del barrio me consta: {{event.summary}}', {
        when: [knownEvent('barrio')],
        priority: 48,
        bindings: { eventTopic: 'barrio' },
      }),
      v('lucia-events', 'No sé mucho de chismes. Pregúntame de la escuela y te digo lo que sepa.', {
        priority: 40,
      }),
    ]),
    n('lucia-relationship', 'social.relationship', 'relacion', [
      v('lucia-rel-first', 'Nos estamos conociendo. Yo soy tranquila, pero converso.', {
        when: [firstMeeting()],
        priority: 50,
      }),
      v('lucia-rel-known', 'Sí, {{player.name}}, te tengo visto por la escuela.', {
        when: [knownPlayer()],
        priority: 48,
      }),
      v(
        'lucia-rel-close',
        'Ya hemos hablado varias veces. Me gusta que me escuches cuando cuento lo de la escuela.',
        {
          when: [rel('familiarity', { min: 40 })],
          priority: 52,
        },
      ),
    ]),
    n('lucia-invitation', 'social.invitation', 'relacion', [
      v('lucia-invite-shift', 'Ahora estoy en clases. Si es después, puedo ir si es cerca.', {
        when: [onShift()],
        priority: 48,
        flags: ['lucia_invited'],
      }),
      v('lucia-invite-off', 'Me gustaría, si es algo tranquilo y aviso en casa.', {
        when: [offShift()],
        priority: 50,
        flags: ['lucia_invited'],
      }),
      v('lucia-invite', 'Dime bien de qué se trata. No me gusta llegar a un sitio sin saber.', {
        priority: 40,
        flags: ['lucia_invited'],
      }),
    ]),
    n('lucia-quest', 'quest.hint', 'misiones', [
      v(
        'lucia-quest-first',
        'Revisa las misiones y pregunta a los maestros. Estudiar también ayuda a abrir camino.',
        {
          when: [firstMeeting()],
          priority: 48,
        },
      ),
      v(
        'lucia-quest',
        'Mira las misiones del barrio. Si necesitas orientación, en la escuela te ayudan.',
        {
          priority: 40,
        },
      ),
    ]),
    n('lucia-personal', 'npc.personal_life', 'persona', [
      v('lucia-personal-first', 'Eso es de mi casa. Cuando haya confianza, te cuento.', {
        when: [firstMeeting()],
        priority: 46,
      }),
      v('lucia-personal', 'Vivo con mi familia cerca de la escuela. Estudio y ayudo en casa.', {
        priority: 38,
      }),
    ]),
    n('lucia-taste', 'npc.taste', 'persona', [
      v(
        'lucia-taste-study',
        'Me gusta leer y aprender cosas nuevas. También conversar con gente que tenga algo que contar.',
        {
          when: [trait('estudiosa')],
          priority: 46,
        },
      ),
      v(
        'lucia-taste',
        'Me gusta la música y el dominó, aunque juego mal. Lo importante es compartir.',
        {
          priority: 36,
        },
      ),
    ]),
    n('lucia-more', 'dialogue.more', 'conversacion', [
      v('lucia-more', 'Si quieres, te cuento de la escuela o de lo que me gusta hacer.', {
        priority: 46,
        options: [
          optionToIntent('lucia-more-events', '¿Qué pasa en la escuela?', 'world.recent_event'),
          optionToIntent('lucia-more-taste', '¿Qué te gusta?', 'npc.taste'),
        ],
      }),
    ]),
  ],
  fallback: CORE_ES_FALLBACK,
};
