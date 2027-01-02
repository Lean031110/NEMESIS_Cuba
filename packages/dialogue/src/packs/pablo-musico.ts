/**
 * Pablo, músico del barrio. Toca en el parque y ensaya en casa.
 */
import type { DialoguePack } from '../types.js';
import {
  firstMeeting,
  hour,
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

export const PABLO_MUSICO: DialoguePack = {
  packId: 'npc-pablo-musico',
  version: 1,
  locale: 'es-CU',
  npcId: 'npc-pablo-musico',
  author: 'Equipo de contenido NÉMESIS CUBA',
  editor: 'Narrativa',
  reviewStatus: 'reviewed',
  intents: [],
  nodes: [
    n('pablo-identity', 'npc.identity', 'identidad', [
      v('pablo-identity-first', 'Pablo. Soy músico, de los que tocan donde los dejen. ¿Y tú?', {
        when: [firstMeeting()],
        priority: 40,
      }),
      v('pablo-identity-known', 'Pablo, el de la guitarra. Ya nos hemos visto por el parque.', {
        when: [knownPlayer()],
        priority: 38,
      }),
      v('pablo-identity', 'Soy Pablo, músico del barrio.', { priority: 30 }),
    ]),
    n('pablo-occupation', 'npc.occupation', 'trabajo', [
      v(
        'pablo-occupation-park',
        'Ahora estoy tocando en el parque. Si te gusta la música, quédate un rato.',
        {
          when: [onShift()],
          priority: 40,
          options: [optionToIntent('pablo-occupation-taste', '¿Qué música tocas?', 'npc.taste')],
        },
      ),
      v(
        'pablo-occupation-home',
        'Ahora estoy descansando o ensayando en casa. La música no se lleva solo en el parque.',
        {
          when: [offShift()],
          priority: 40,
        },
      ),
      v('pablo-occupation', 'Soy músico. Vivo de lo que puedo tocar y de lo que me dejen.', {
        priority: 32,
      }),
    ]),
    n('pablo-schedule', 'npc.schedule', 'trabajo', [
      v(
        'pablo-schedule',
        'Ando entre el parque y el ensayo. Lo que tengo apuntado es {{npc.schedule}}.',
        {
          priority: 36,
        },
      ),
    ]),
    n('pablo-services', 'place.services', 'lugar', [
      v(
        'pablo-services-park',
        'Aquí en el parque se toca y se conversa. No hay ventanilla ni papeleo; hay música si alguien la pide.',
        {
          when: [onShift()],
          priority: 44,
        },
      ),
      v('pablo-services', 'El parque es para la gente. Yo pongo la música cuando puedo.', {
        priority: 34,
      }),
    ]),
    n('pablo-location', 'place.location', 'lugar', [
      v('pablo-location-place', 'Estoy en {{place.name}}. Si oyes la guitarra, soy yo.', {
        priority: 36,
      }),
      v('pablo-location', 'El parque queda en el centro. La música se oye antes de llegar.', {
        priority: 30,
      }),
    ]),
    n('pablo-events', 'world.recent_event', 'mundo', [
      v('pablo-events-park', 'De lo que se habla por el parque: {{event.summary}}', {
        when: [knownEvent('parque')],
        priority: 54,
        bindings: { eventTopic: 'parque' },
      }),
      v('pablo-events-barrio', 'Del barrio me consta esto: {{event.summary}}', {
        when: [knownEvent('barrio')],
        priority: 48,
        bindings: { eventTopic: 'barrio' },
      }),
      v(
        'pablo-events',
        'Yo ando en la música; los chismes se me escapan. Pregunta por algo concreto.',
        {
          priority: 40,
        },
      ),
    ]),
    n('pablo-relationship', 'social.relationship', 'relacion', [
      v(
        'pablo-rel-first',
        'No nos conocíamos. Yo soy de los que se presentan con una canción, pero hoy no traje la guitarra.',
        {
          when: [firstMeeting()],
          priority: 50,
        },
      ),
      v('pablo-rel-known', 'Claro, {{player.name}}. Te he visto escuchar un rato.', {
        when: [knownPlayer()],
        priority: 48,
      }),
      v('pablo-rel-close', 'Ya tú eres público fijo. Eso se agradece.', {
        when: [rel('familiarity', { min: 40 })],
        priority: 52,
      }),
    ]),
    n('pablo-invitation', 'social.invitation', 'relacion', [
      v('pablo-invite-shift', 'Ahora estoy tocando. Cuando termine, si quieres, conversamos.', {
        when: [onShift()],
        priority: 48,
        flags: ['pablo_invited'],
      }),
      v('pablo-invite-off', 'Si hay música de por medio, me apunto. ¿Dónde?', {
        when: [offShift()],
        priority: 50,
        flags: ['pablo_invited'],
      }),
      v(
        'pablo-invite',
        'Depende de la gente y del lugar. No me gusta tocar donde no hay respeto.',
        {
          priority: 40,
          flags: ['pablo_invited'],
        },
      ),
    ]),
    n('pablo-quest', 'quest.hint', 'misiones', [
      v(
        'pablo-quest-first',
        'Revisa las misiones y escucha al barrio. A veces una conversación abre más puertas que un papel.',
        {
          when: [firstMeeting()],
          priority: 48,
        },
      ),
      v(
        'pablo-quest',
        'Mira las misiones y habla con la gente. Si te gusta la música, por el parque me encuentras.',
        {
          priority: 40,
        },
      ),
    ]),
    n('pablo-personal', 'npc.personal_life', 'persona', [
      v(
        'pablo-personal-first',
        'De mi vida te digo lo justo: vivo por aquí y la música me mantiene en pie.',
        {
          when: [firstMeeting()],
          priority: 46,
        },
      ),
      v(
        'pablo-personal',
        'Vivo cerca y tengo mi familia. Ensayo en casa cuando no molesto a los vecinos.',
        {
          priority: 38,
        },
      ),
    ]),
    n('pablo-taste', 'npc.taste', 'persona', [
      v(
        'pablo-taste-music',
        'Me gusta la música de aquí, la que se canta con el corazón. La guitarra es mi manera de hablar.',
        {
          when: [trait('musical')],
          priority: 48,
        },
      ),
      v('pablo-taste-evening', 'Si es de noche y hay una guitarra, ya sabes dónde encontrarme.', {
        when: [hour(19, 0)],
        priority: 44,
      }),
      v(
        'pablo-taste',
        'Me gusta tocar y ver a la gente pasarla bien. El dominó también, cuando no hay música.',
        {
          priority: 36,
        },
      ),
    ]),
    n('pablo-more', 'dialogue.more', 'conversacion', [
      v('pablo-more', 'Si quieres, te hablo de música o de lo que se comenta en el parque.', {
        priority: 46,
        options: [
          optionToIntent('pablo-more-taste', '¿Qué música te gusta?', 'npc.taste'),
          optionToIntent('pablo-more-events', '¿Qué se comenta?', 'world.recent_event'),
        ],
      }),
    ]),
  ],
  fallback: CORE_ES_FALLBACK,
};
