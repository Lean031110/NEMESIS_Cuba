/**
 * Nena, vecina del Parque Central. Conversadora y conocedora del barrio.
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
  returningPlayer,
  trait,
  v,
} from './builders.js';
import { CORE_ES_FALLBACK } from './core-es.js';

export const NENA_PARQUE: DialoguePack = {
  packId: 'npc-nena-parque',
  version: 1,
  locale: 'es-CU',
  npcId: 'npc-nena-parque',
  author: 'Equipo de contenido NÉMESIS CUBA',
  editor: 'Narrativa',
  reviewStatus: 'reviewed',
  intents: [],
  nodes: [
    n('nena-identity', 'npc.identity', 'identidad', [
      v(
        'nena-identity-first',
        'Me llamo Nena. Soy de las que se sientan en el parque a ver pasar la vida.',
        {
          when: [firstMeeting()],
          priority: 40,
        },
      ),
      v('nena-identity-known', 'Nena, la del parque. ¿Cómo va eso, {{player.name}}?', {
        when: [knownPlayer()],
        priority: 38,
      }),
      v('nena-identity', 'Soy Nena, vecina del barrio.', { priority: 30 }),
    ]),
    n('nena-occupation', 'npc.occupation', 'trabajo', [
      v(
        'nena-occupation-park',
        'Yo no tengo un trabajo de oficina. Aquí en el parque uno se entera de todo y echa una mano cuando puede.',
        {
          when: [onShift()],
          priority: 40,
        },
      ),
      v(
        'nena-occupation-off',
        'Ahora estoy descansando. Mi trabajo es más de conversar y ayudar al vecino.',
        {
          when: [offShift()],
          priority: 40,
        },
      ),
      v('nena-occupation', 'Me gano la vida como puedo, pero lo mío es la gente del barrio.', {
        priority: 30,
      }),
    ]),
    n('nena-schedule', 'npc.schedule', 'trabajo', [
      v(
        'nena-schedule',
        'Yo ando por el parque casi todo el día. Lo que tengo apuntado es {{npc.schedule}}.',
        {
          priority: 36,
        },
      ),
    ]),
    n('nena-services', 'place.services', 'lugar', [
      v(
        'nena-services-park',
        'Este es el Parque Central. Aquí se conversa, se juega dominó y se busca a la gente del barrio. Si necesitas a alguien, por aquí aparece.',
        {
          when: [onShift()],
          priority: 44,
          options: [
            optionToIntent('nena-services-events', '¿Qué se comenta?', 'world.recent_event'),
          ],
        },
      ),
      v(
        'nena-services',
        'El parque es el punto de encuentro. No hay servicio de ventanilla, pero hay conversación.',
        {
          priority: 34,
        },
      ),
    ]),
    n('nena-location', 'place.location', 'lugar', [
      v(
        'nena-location-place',
        'Estoy en {{place.name}}, en el centro del barrio. Aquí me encuentras casi siempre.',
        {
          priority: 36,
        },
      ),
      v(
        'nena-location',
        'El parque queda en el medio del barrio. Si llegas a la escuela, pregunta y te dicen.',
        {
          priority: 30,
        },
      ),
    ]),
    n('nena-events', 'world.recent_event', 'mundo', [
      v('nena-events-park', 'Lo que se comenta en el parque: {{event.summary}}', {
        when: [knownEvent('parque')],
        priority: 56,
        bindings: { eventTopic: 'parque' },
      }),
      v('nena-events-barrio', 'Del barrio me consta esto: {{event.summary}}', {
        when: [knownEvent('barrio')],
        priority: 50,
        bindings: { eventTopic: 'barrio' },
      }),
      v(
        'nena-events-first',
        'Cuando uno es nuevo, todo se comenta. Déjame que me entere bien y te digo.',
        {
          when: [firstMeeting()],
          priority: 46,
        },
      ),
      v(
        'nena-events',
        'No te voy a vender un rumor como noticia. Si quieres, pregunta cosas concretas.',
        {
          priority: 40,
        },
      ),
    ]),
    n('nena-relationship', 'social.relationship', 'relacion', [
      v(
        'nena-rel-first',
        'Nos estamos conociendo. Aquí la gente se saluda, y con el tiempo se hace amistad.',
        {
          when: [firstMeeting()],
          priority: 50,
        },
      ),
      v(
        'nena-rel-known',
        'Claro que te conozco, {{player.name}}. Te he visto pasar por el parque.',
        {
          when: [knownPlayer()],
          priority: 48,
        },
      ),
      v(
        'nena-rel-close',
        'Ya tú eres de los míos. En este parque las amistades se hacen conversando.',
        {
          when: [rel('familiarity', { min: 45 })],
          priority: 52,
        },
      ),
      v(
        'nena-rel-neutral',
        'De vista nos conocemos. Yo no soy de las que se meten en la vida ajena.',
        {
          priority: 40,
        },
      ),
    ]),
    n('nena-invitation', 'social.invitation', 'relacion', [
      v(
        'nena-invite-park',
        'Si es aquí en el parque, cuenta conmigo. Yo no me muevo mucho de mi sitio.',
        {
          when: [onShift()],
          priority: 50,
          flags: ['nena_invited'],
        },
      ),
      v('nena-invite-off', 'Me gusta la idea. Si hay música o dominó, mejor todavía.', {
        when: [offShift()],
        priority: 52,
        flags: ['nena_invited'],
      }),
      v('nena-invite', 'Dime dónde y con quién, que una no se va con cualquiera.', {
        priority: 42,
        flags: ['nena_invited'],
      }),
    ]),
    n('nena-quest', 'quest.hint', 'misiones', [
      v(
        'nena-quest-first',
        'Lo primero es saludar y presentarte. Luego mira las misiones; aquí siempre hay algo que hacer.',
        {
          when: [firstMeeting()],
          priority: 48,
        },
      ),
      v(
        'nena-quest',
        'Pregunta a la gente del barrio y revisa las misiones. Si necesitas compañía, por el parque me encuentras.',
        {
          priority: 40,
          options: [optionToIntent('nena-quest-events', '¿Qué se comenta?', 'world.recent_event')],
        },
      ),
    ]),
    n('nena-greeting-extra', 'greeting.hello', 'saludo', [
      v('nena-hello-returning', '¡Mira quién volvió! Siéntate un rato, que hay conversación.', {
        when: [returningPlayer()],
        priority: 20,
        options: [optionToIntent('nena-hello-events', '¿Qué se comenta?', 'world.recent_event')],
      }),
      v('nena-hello-evening', 'Buenas, que ya el sol está bajando. ¿Cómo va el barrio?', {
        when: [hour(17, 20)],
        priority: 18,
      }),
    ]),
    n('nena-personal', 'npc.personal_life', 'persona', [
      v('nena-personal-first', 'De mi vida no cuento todo el primer día. Poco a poco.', {
        when: [firstMeeting()],
        priority: 46,
      }),
      v(
        'nena-personal',
        'Vivo aquí cerca. Tengo mi familia y mis costumbres; el parque es mi segunda casa.',
        {
          priority: 38,
        },
      ),
    ]),
    n('nena-taste', 'npc.taste', 'persona', [
      v(
        'nena-taste-music',
        'A mí me gusta la música y el dominó. Y enterarme de lo que pasa, para qué negarlo.',
        {
          when: [trait('habladora')],
          priority: 46,
        },
      ),
      v('nena-taste', 'Lo mío es conversar y tomar el fresco. Un café también se agradece.', {
        priority: 36,
      }),
    ]),
    n('nena-more', 'dialogue.more', 'conversacion', [
      v(
        'nena-more-events',
        'Si quieres, te cuento lo que se comenta o te digo quién es quién en el barrio.',
        {
          priority: 48,
          options: [
            optionToIntent('nena-more-events-intent', '¿Qué se comenta?', 'world.recent_event'),
            optionToIntent('nena-more-people', '¿Quién es Marta?', 'npc.identity'),
          ],
        },
      ),
      v('nena-more', 'Ya te dije lo que sé. Pregunta por otra cosa, que conversación no falta.', {
        priority: 36,
      }),
    ]),
  ],
  fallback: CORE_ES_FALLBACK,
};
