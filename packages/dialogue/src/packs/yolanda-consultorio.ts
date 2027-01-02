/**
 * Yolanda, médica del Consultorio 28.
 *
 * No da diagnósticos ni consejos médicos reales: explica el servicio del juego,
 * el descanso y a dónde acudir. Los datos sensibles de terceros no se exponen.
 */
import type { DialoguePack } from '../types.js';
import {
  activity,
  firstMeeting,
  knownEvent,
  knownPlayer,
  n,
  offShift,
  onShift,
  optionToIntent,
  rel,
  stock,
  trait,
  v,
} from './builders.js';
import { CORE_ES_FALLBACK } from './core-es.js';

export const YOLANDA_CONSULTORIO: DialoguePack = {
  packId: 'npc-yolanda-consultorio',
  version: 1,
  locale: 'es-CU',
  npcId: 'npc-yolanda-consultorio',
  author: 'Equipo de contenido NÉMESIS CUBA',
  editor: 'Narrativa',
  reviewStatus: 'reviewed',
  intents: [],
  nodes: [
    n('yolanda-identity', 'npc.identity', 'identidad', [
      v('yolanda-identity-first', 'Soy Yolanda, médico del Consultorio 28. Un gusto.', {
        when: [firstMeeting()],
        priority: 40,
      }),
      v('yolanda-identity-known', 'Yolanda, del consultorio. Ya nos conocemos del barrio.', {
        when: [knownPlayer()],
        priority: 38,
      }),
      v('yolanda-identity', 'Soy Yolanda. Atiendo el consultorio del barrio.', { priority: 30 }),
    ]),
    n('yolanda-occupation', 'npc.occupation', 'trabajo', [
      v(
        'yolanda-occupation-shift',
        'Atiendo el consultorio. Aquí se orienta a la gente y se recomienda descanso cuando hace falta.',
        {
          when: [onShift()],
          priority: 40,
        },
      ),
      v(
        'yolanda-occupation-off',
        'Ahora estoy fuera de turno. El consultorio retoma cuando vuelvo a mi horario.',
        {
          when: [offShift()],
          priority: 40,
        },
      ),
      v(
        'yolanda-occupation',
        'Soy médica del Consultorio 28. Mi trabajo es atender y orientar, no inventar curas.',
        {
          priority: 32,
        },
      ),
    ]),
    n('yolanda-schedule', 'npc.schedule', 'trabajo', [
      v('yolanda-schedule-shift', 'Estoy de turno. Mi horario es {{npc.schedule}}.', {
        when: [onShift()],
        priority: 42,
      }),
      v('yolanda-schedule-off', 'Ahora no estoy atendiendo. Mi horario es {{npc.schedule}}.', {
        when: [offShift()],
        priority: 42,
      }),
      v(
        'yolanda-schedule',
        'Mi horario es {{npc.schedule}}. Si es urgente, se busca el servicio que corresponda.',
        {
          priority: 30,
        },
      ),
    ]),
    n('yolanda-services', 'place.services', 'lugar', [
      v(
        'yolanda-services-consultorio',
        'Esto es el Consultorio 28. Aquí se atiende a los vecinos y se descansa para recuperar energía. Para un mal serio se remite al hospital; yo no prometo milagros.',
        {
          when: [onShift()],
          priority: 44,
          options: [
            optionToIntent('yolanda-services-schedule', '¿Cuál es tu horario?', 'npc.schedule'),
          ],
        },
      ),
      v(
        'yolanda-services-rest',
        'El consultorio sirve para descansar y recuperarse. No es un lugar para quedarse toda la noche.',
        {
          priority: 34,
        },
      ),
    ]),
    n('yolanda-location', 'place.location', 'lugar', [
      v(
        'yolanda-location-place',
        'Estoy en {{place.name}}, en el barrio. Con el mapa llegas rápido.',
        {
          priority: 36,
        },
      ),
      v(
        'yolanda-location',
        'El consultorio está cerca del centro del barrio. Si ves la escuela, ya estás cerca.',
        {
          priority: 30,
        },
      ),
    ]),
    n('yolanda-stock', 'economy.stock', 'economia', [
      v(
        'yolanda-stock',
        'De productos de bodega no sé. Eso es cosa de Marta; yo atiendo lo del consultorio.',
        {
          when: [stock('unknown')],
          priority: 48,
        },
      ),
      v(
        'yolanda-stock-known',
        'No llevo inventario de venta. Si necesitas algo de la bodega, pregunta allí.',
        {
          priority: 40,
        },
      ),
    ]),
    n('yolanda-price', 'economy.price', 'economia', [
      v(
        'yolanda-price',
        'Los precios de venta no son mi área. En la bodega o el mercado te informan.',
        {
          priority: 46,
        },
      ),
    ]),
    n('yolanda-events', 'world.recent_event', 'mundo', [
      v('yolanda-events-health', 'Del consultorio: {{event.summary}}', {
        when: [knownEvent('consultorio')],
        priority: 54,
        bindings: { eventTopic: 'consultorio' },
      }),
      v('yolanda-events-barrio', 'Lo que me consta del barrio: {{event.summary}}', {
        when: [knownEvent('barrio')],
        priority: 48,
        bindings: { eventTopic: 'barrio' },
      }),
      v(
        'yolanda-events',
        'No repito lo que no me consta. La salud y los rumores no se llevan bien.',
        {
          priority: 42,
        },
      ),
    ]),
    n('yolanda-relationship', 'social.relationship', 'relacion', [
      v(
        'yolanda-rel-first',
        'No nos conocíamos. Soy Yolanda. Aquí se atiende a todo el que llegue con respeto.',
        {
          when: [firstMeeting()],
          priority: 50,
        },
      ),
      v('yolanda-rel-known', 'Claro, {{player.name}}. Te tengo visto por el barrio.', {
        when: [knownPlayer()],
        priority: 48,
      }),
      v(
        'yolanda-rel-close',
        'Ya hemos hablado varias veces. Me fío de la gente que trata bien a los vecinos.',
        {
          when: [rel('familiarity', { min: 45 })],
          priority: 52,
        },
      ),
    ]),
    n('yolanda-rest-topic', 'npc.occupation', 'trabajo', [
      v(
        'yolanda-rest-advice',
        'Si vienes agotado, lo primero es descansar. El cuerpo cobra lo que le deben.',
        {
          when: [activity('resting', 'working')],
          priority: 45,
        },
      ),
    ]),
    n('yolanda-invitation', 'social.invitation', 'relacion', [
      v(
        'yolanda-invite-shift',
        'Ahora estoy de turno. Cuando salga, si es algo tranquilo, lo vemos.',
        {
          when: [onShift()],
          priority: 48,
          flags: ['yolanda_invited'],
        },
      ),
      v('yolanda-invite-off', 'Se agradece. Si es cerca y con gente de confianza, puedo ir.', {
        when: [offShift(), rel('familiarity', { min: 20 })],
        priority: 50,
        flags: ['yolanda_invited'],
      }),
      v(
        'yolanda-invite',
        'Prefiero saber bien de qué se trata. No me gusta comprometerme a ciegas.',
        {
          priority: 40,
          flags: ['yolanda_invited'],
        },
      ),
    ]),
    n('yolanda-quest', 'quest.hint', 'misiones', [
      v(
        'yolanda-quest-first',
        'Si empiezas, revisa las misiones y cuida tus energías. Aquí el descanso también cuenta.',
        {
          when: [firstMeeting()],
          priority: 48,
        },
      ),
      v(
        'yolanda-quest',
        'Revisa las misiones del barrio y no te agotes. Si necesitas recuperarte, el consultorio está abierto en horario.',
        {
          priority: 40,
        },
      ),
    ]),
    n('yolanda-personal', 'npc.personal_life', 'persona', [
      v(
        'yolanda-personal-first',
        'Eso es privado. Cuando haya confianza, se conversa de otra forma.',
        {
          when: [firstMeeting()],
          priority: 46,
        },
      ),
      v(
        'yolanda-personal',
        'Vivo por aquí y tengo mi familia. Del trabajo a la casa, como mucha gente.',
        {
          priority: 38,
        },
      ),
    ]),
    n('yolanda-taste', 'npc.taste', 'persona', [
      v(
        'yolanda-taste',
        'Me gusta la lectura y las conversaciones tranquilas. El dominó también, si no se apuesta nada raro.',
        {
          when: [trait('cuidadosa')],
          priority: 44,
        },
      ),
      v(
        'yolanda-taste-simple',
        'Disfruto un café y una buena conversación. Lo demás, con moderación.',
        {
          priority: 36,
        },
      ),
    ]),
  ],
  fallback: CORE_ES_FALLBACK,
};
