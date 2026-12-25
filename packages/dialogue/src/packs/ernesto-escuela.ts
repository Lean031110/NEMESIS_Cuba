/**
 * Ernesto, maestro de la Escuela República.
 */
import type { DialoguePack } from '../types.js';
import {
  firstMeeting,
  knownEvent,
  knownPlayer,
  n,
  offShift,
  onShift,
  openApp,
  optionToIntent,
  rel,
  trait,
  vacancies,
  v,
} from './builders.js';
import { CORE_ES_FALLBACK } from './core-es.js';

export const ERNESTO_ESCUELA: DialoguePack = {
  packId: 'npc-ernesto-escuela',
  version: 1,
  locale: 'es-CU',
  npcId: 'npc-ernesto-escuela',
  author: 'Equipo de contenido NÉMESIS CUBA',
  editor: 'Narrativa',
  reviewStatus: 'reviewed',
  intents: [],
  nodes: [
    n('ernesto-identity', 'npc.identity', 'identidad', [
      v(
        'ernesto-identity-first',
        'Soy Ernesto, maestro en la Escuela República. Un gusto conocer a alguien nuevo.',
        {
          when: [firstMeeting()],
          priority: 40,
        },
      ),
      v('ernesto-identity-known', 'Ernesto, el maestro. Ya nos hemos cruzado por el barrio.', {
        when: [knownPlayer()],
        priority: 38,
      }),
      v('ernesto-identity', 'Soy Ernesto, doy clases en la escuela del barrio.', { priority: 30 }),
    ]),
    n('ernesto-occupation', 'npc.occupation', 'trabajo', [
      v(
        'ernesto-occupation-shift',
        'Estoy dando clases. Enseñar aquí es un trabajo de paciencia y de mucha tiza.',
        {
          when: [onShift()],
          priority: 40,
        },
      ),
      v(
        'ernesto-occupation-off',
        'Soy maestro, pero ahora estoy fuera de turno. Las clases quedan para el horario.',
        {
          when: [offShift()],
          priority: 40,
        },
      ),
      v(
        'ernesto-occupation',
        'Doy clases en la Escuela República. Me gusta que los muchachos aprendan a pensar, no a repetir.',
        {
          priority: 32,
          options: [openApp('ernesto-open-missions', 'Ver misiones', 'missions')],
        },
      ),
    ]),
    n('ernesto-schedule', 'npc.schedule', 'trabajo', [
      v(
        'ernesto-schedule-shift',
        'Ahora estoy en horario de clases. Mi horario es {{npc.schedule}}.',
        {
          when: [onShift()],
          priority: 42,
        },
      ),
      v(
        'ernesto-schedule-off',
        'Ahora no estoy en la escuela. Mi horario es {{npc.schedule}}; si necesitas algo, búscame en ese rato.',
        {
          when: [offShift()],
          priority: 42,
        },
      ),
      v('ernesto-schedule', 'Mi horario es {{npc.schedule}}.', { priority: 30 }),
    ]),
    n('ernesto-services', 'place.services', 'lugar', [
      v(
        'ernesto-services-escolar',
        'Esto es la escuela. Aquí se estudia y se atienden asuntos de la comunidad. Si buscas trabajo o una tarea, pregunta por las misiones.',
        {
          when: [onShift()],
          priority: 44,
          options: [
            openApp('ernesto-services-missions', 'Ver misiones', 'missions'),
            optionToIntent('ernesto-services-work', '¿Hay trabajo?', 'work.vacancies'),
          ],
        },
      ),
      v(
        'ernesto-services',
        'La Escuela República es un lugar de estudio y de encuentro del barrio.',
        {
          priority: 34,
        },
      ),
    ]),
    n('ernesto-location', 'place.location', 'lugar', [
      v(
        'ernesto-location-place',
        'Estoy en {{place.name}}. El barrio no es grande; con el mapa no te pierdes.',
        {
          priority: 36,
        },
      ),
      v(
        'ernesto-location',
        'La escuela queda aquí mismo. Si vienes desde el parque, la ves de camino.',
        {
          priority: 30,
        },
      ),
    ]),
    n('ernesto-vacancies', 'work.vacancies', 'empleo', [
      v(
        'ernesto-vacancies-yes',
        'Por lo que se sabe, hay plazas abiertas en el barrio. Revisa las misiones y pregunta en el lugar antes de presentarte.',
        {
          when: [vacancies(1)],
          priority: 54,
          options: [openApp('ernesto-vacancies-missions', 'Ver misiones', 'missions')],
        },
      ),
      v(
        'ernesto-vacancies-unknown',
        'No tengo plazas confirmadas. En la escuela se habla de muchas cosas, pero no voy a inventar una oferta.',
        {
          priority: 46,
        },
      ),
    ]),
    n('ernesto-requirements', 'work.requirements', 'empleo', [
      v(
        'ernesto-requirements',
        'Para trabajar se pide responsabilidad y papeles en regla, según el puesto. Lo mejor es preguntar en el lugar y leer bien las condiciones.',
        {
          priority: 46,
          options: [openApp('ernesto-requirements-missions', 'Ver misiones', 'missions')],
        },
      ),
    ]),
    n('ernesto-stock', 'economy.stock', 'economia', [
      v(
        'ernesto-stock',
        'De mercancía no sé. Eso lo lleva la bodega; pregúntale a Marta, que ella sí sabe lo que tiene.',
        {
          priority: 48,
        },
      ),
    ]),
    n('ernesto-price', 'economy.price', 'economia', [
      v(
        'ernesto-price',
        'Los precios no los manejo yo. En la bodega o en el mercado te dicen el precio confirmado.',
        {
          priority: 46,
        },
      ),
    ]),
    n('ernesto-events', 'world.recent_event', 'mundo', [
      v('ernesto-events-school', 'De la escuela te puedo contar: {{event.summary}}', {
        when: [knownEvent('escuela')],
        priority: 54,
        bindings: { eventTopic: 'escuela' },
      }),
      v('ernesto-events-barrio', 'Lo que se comenta en el barrio: {{event.summary}}', {
        when: [knownEvent('barrio')],
        priority: 48,
        bindings: { eventTopic: 'barrio' },
      }),
      v(
        'ernesto-events',
        'No me gusta repetir rumores. Si me preguntas por la escuela, te digo lo que me consta.',
        {
          priority: 42,
        },
      ),
    ]),
    n('ernesto-relationship', 'social.relationship', 'relacion', [
      v(
        'ernesto-rel-first',
        'Nos estamos conociendo. Yo trato a todo el mundo con respeto hasta que me demuestren lo contrario.',
        {
          when: [firstMeeting()],
          priority: 50,
        },
      ),
      v(
        'ernesto-rel-known',
        'Sí, {{player.name}}, te tengo visto. En el barrio uno se fija en quién saluda.',
        {
          when: [knownPlayer()],
          priority: 48,
        },
      ),
      v(
        'ernesto-rel-close',
        'Ya hemos conversado varias veces. Me parece que eres de los que escuchan, y eso vale.',
        {
          when: [rel('familiarity', { min: 45 })],
          priority: 52,
        },
      ),
    ]),
    n('ernesto-invitation', 'social.invitation', 'relacion', [
      v(
        'ernesto-invite-shift',
        'Ahora estoy en clases. Si es después, puedo acompañarte un rato.',
        {
          when: [onShift()],
          priority: 48,
          flags: ['ernesto_invited'],
        },
      ),
      v('ernesto-invite-off', 'Puede ser. Un café y una conversación siempre caen bien.', {
        when: [offShift()],
        priority: 50,
        flags: ['ernesto_invited'],
      }),
      v('ernesto-invite', 'Gracias por la invitación. Dime de qué se trata y lo pienso.', {
        priority: 40,
        flags: ['ernesto_invited'],
      }),
    ]),
    n('ernesto-quest', 'quest.hint', 'misiones', [
      v(
        'ernesto-quest-first',
        'Empieza por presentarte y por revisar las misiones. En este barrio el que pregunta aprende.',
        {
          when: [firstMeeting()],
          priority: 50,
          options: [openApp('ernesto-quest-missions', 'Ver misiones', 'missions')],
        },
      ),
      v(
        'ernesto-quest',
        'Revisa las misiones y habla con la gente. Si te interesa estudiar o trabajar, pregunta condiciones antes de comprometerte.',
        {
          priority: 42,
          options: [openApp('ernesto-quest-missions-2', 'Ver misiones', 'missions')],
        },
      ),
    ]),
    n('ernesto-personal', 'npc.personal_life', 'persona', [
      v(
        'ernesto-personal-first',
        'Mi vida privada es mía, pero te diré que vivo por aquí y que la escuela ocupa mucho de mi tiempo.',
        {
          when: [firstMeeting()],
          priority: 46,
        },
      ),
      v(
        'ernesto-personal',
        'Vivo cerca de la escuela. Tengo familia, como casi todo el mundo, y trato de sacar tiempo para ella.',
        {
          priority: 38,
        },
      ),
    ]),
    n('ernesto-taste', 'npc.taste', 'persona', [
      v(
        'ernesto-taste-book',
        'Me gusta leer y jugar dominó con los vecinos. La música también, si es con respeto por el silencio ajeno.',
        {
          when: [trait('estudiosa')],
          priority: 44,
        },
      ),
      v(
        'ernesto-taste',
        'Me gusta conversar de historia y de cosas que enseñen algo. El dominó no se me da mal.',
        {
          priority: 36,
        },
      ),
    ]),
    n('ernesto-more', 'dialogue.more', 'conversacion', [
      v(
        'ernesto-more',
        'Si quieres seguir, pregúntame por la escuela, por el trabajo o por lo que se comenta. No te prometo chismes.',
        {
          priority: 46,
          options: [
            optionToIntent('ernesto-more-work', '¿Hay trabajo?', 'work.vacancies'),
            optionToIntent('ernesto-more-events', '¿Qué se comenta?', 'world.recent_event'),
          ],
        },
      ),
    ]),
  ],
  fallback: CORE_ES_FALLBACK,
};
