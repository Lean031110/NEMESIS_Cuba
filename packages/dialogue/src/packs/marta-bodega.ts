/**
 * Marta, dependienta de la Bodega La Esquina.
 *
 * Todo lo que afirma sobre mercancía o precios depende de datos confirmados
 * del contexto; si la señal es `unknown`, no inventa existencias.
 */
import type { DialoguePack } from '../types.js';
import {
  firstMeeting,
  hasPrices,
  hasShortage,
  knownEvent,
  knownPlayer,
  n,
  noRecentDelivery,
  offShift,
  recentIntent,
  onShift,
  openApp,
  optionToIntent,
  recentDelivery,
  rel,
  stock,
  trait,
  v,
} from './builders.js';
import { CORE_ES_FALLBACK } from './core-es.js';

export const MARTA_BODEGA: DialoguePack = {
  packId: 'npc-marta-bodega',
  version: 1,
  locale: 'es-CU',
  npcId: 'npc-marta-bodega',
  author: 'Equipo de contenido NÉMESIS CUBA',
  editor: 'Narrativa',
  reviewStatus: 'reviewed',
  intents: [],
  nodes: [
    n('marta-identity', 'npc.identity', 'identidad', [
      v(
        'marta-identity-first',
        'Soy Marta, la que atiende esta bodega. Si vienes por primera vez, aquí me tienes.',
        {
          when: [firstMeeting()],
          priority: 40,
        },
      ),
      v(
        'marta-identity-known',
        'Marta, de la bodega. Ya nos hemos visto por aquí, {{player.name}}.',
        {
          when: [knownPlayer()],
          priority: 38,
        },
      ),
      v(
        'marta-identity-warm',
        'Soy Marta. Llevo la bodega desde hace años; aquí uno conoce a medio barrio.',
        {
          when: [rel('familiarity', { min: 20 })],
          priority: 36,
        },
      ),
      v('marta-identity', 'Soy Marta, la dependienta de la bodega.', { priority: 30 }),
    ]),
    n('marta-occupation', 'npc.occupation', 'trabajo', [
      v(
        'marta-occupation-shift',
        'Atiendo la bodega. Ahora mismo estoy en el mostrador, despachando y reponiendo lo que se puede.',
        {
          when: [onShift()],
          priority: 40,
        },
      ),
      v(
        'marta-occupation-off',
        'Trabajo en la bodega, pero ahora estoy fuera de turno. Cuando vuelva, allí me encuentras.',
        {
          when: [offShift()],
          priority: 40,
        },
      ),
      v(
        'marta-occupation',
        'Soy dependienta de la bodega La Esquina. Pan, arroz, frijol y lo que vaya llegando.',
        {
          priority: 30,
          options: [openApp('marta-open-economy', 'Ver la bodega', 'economy')],
        },
      ),
    ]),
    n('marta-schedule', 'npc.schedule', 'trabajo', [
      v(
        'marta-schedule-shift',
        'Estoy de turno ahora. Mi horario es {{npc.schedule}}. Si vienes cuando cierro, no es por mala voluntad.',
        {
          when: [onShift()],
          priority: 42,
          options: [openApp('marta-schedule-app', 'Ver la bodega', 'economy')],
        },
      ),
      v(
        'marta-schedule-off',
        'Ahora no estoy atendiendo. Mi horario es {{npc.schedule}}; vuelve en ese rato y te despacho.',
        {
          when: [offShift()],
          priority: 42,
        },
      ),
      v(
        'marta-schedule',
        'Mi horario es {{npc.schedule}}. A veces se complica, pero trato de cumplirlo.',
        {
          priority: 30,
        },
      ),
    ]),
    n('marta-services', 'place.services', 'lugar', [
      v(
        'marta-services-bodega',
        'Esto es la bodega. Aquí se despacha la canasta y se venden productos como pan, arroz y frijol, según lo que haya. Todo lo que se vende pasa por el sistema.',
        {
          when: [onShift()],
          priority: 44,
          options: [
            openApp('marta-services-economy', 'Ver productos', 'economy'),
            optionToIntent('marta-services-price', '¿Y los precios?', 'economy.price'),
          ],
        },
      ),
      v(
        'marta-services-general',
        'Es la Bodega La Esquina. Cuando abro, se atiende por orden: no me gusta que nadie se lleve una mala impresión.',
        {
          priority: 34,
        },
      ),
    ]),
    n('marta-location', 'place.location', 'lugar', [
      v(
        'marta-location-place',
        'Estoy en {{place.name}}. Está en el mapa del barrio, no tiene pérdida.',
        {
          priority: 36,
        },
      ),
      v(
        'marta-location',
        'La bodega está aquí mismo, en el barrio. Si llegas al parque, ya la tienes cerca.',
        {
          priority: 30,
        },
      ),
    ]),
    n('marta-stock', 'economy.stock', 'economia', [
      v(
        'marta-stock-incoming',
        'Hoy se movió la mercancía y todavía estoy organizando las cajas. Pregunta por lo que necesites, que te digo lo que hay de verdad.',
        {
          when: [recentDelivery(), stock('available', 'abundant')],
          priority: 60,
          options: [openApp('marta-stock-economy', 'Ver productos', 'economy')],
        },
      ),
      v(
        'marta-stock-abundant',
        'Hay surtido suficiente por ahora. Pan, arroz y frijol no faltan en el mostrador.',
        {
          when: [stock('abundant')],
          priority: 56,
          options: [openApp('marta-stock-app', 'Ver productos', 'economy')],
        },
      ),
      v(
        'marta-stock-shortage',
        'Está floja la cosa con algunos productos. Hay cosas que no han llegado todavía, así que no prometo lo que no tengo.',
        {
          when: [stock('scarce'), hasShortage()],
          priority: 58,
        },
      ),
      v(
        'marta-stock-empty',
        'Ahora mismo no queda de lo que se surte aquí. Cuando entre el pedido, se avisa.',
        {
          when: [stock('empty')],
          priority: 58,
        },
      ),
      v(
        'marta-stock-available',
        'Lo que ves en el mostrador es lo que hay. Si buscas algo concreto, pregúntame y lo reviso.',
        {
          when: [stock('available')],
          priority: 50,
        },
      ),
      v(
        'marta-stock-unknown',
        'No te voy a decir que hay algo que no tengo delante. Ahora no puedo confirmarte el inventario.',
        {
          when: [stock('unknown')],
          priority: 52,
        },
      ),
      v(
        'marta-stock-repeat',
        'Seguimos con el mismo problema de hace un rato. A ver si el próximo pedido llega completo.',
        {
          when: [recentIntent('economy.stock', 3), stock('scarce', 'empty')],
          priority: 46,
        },
      ),
    ]),
    n('marta-price', 'economy.price', 'economia', [
      v(
        'marta-price-confirmed',
        'Los precios que tengo confirmados ahora son: {{economy.price_summary}}. Cuando cambian, se pone el cartel.',
        {
          when: [hasPrices()],
          priority: 58,
          options: [openApp('marta-price-economy', 'Ver precios', 'economy')],
        },
      ),
      v(
        'marta-price-unknown',
        'No te quiero decir un precio de memoria. Ahora mismo no tengo el listado confirmado.',
        {
          priority: 50,
        },
      ),
      v(
        'marta-price-shortage',
        'Lo que queda a veces se vende rápido; el precio es el que está en el sistema, no el que diga la calle.',
        {
          when: [hasShortage()],
          priority: 44,
        },
      ),
    ]),
    n('marta-delivery', 'economy.delivery', 'economia', [
      v(
        'marta-delivery-recent',
        'El pedido entró hace poco; por eso me ves organizando. Lo que llegue se va poniendo a la venta.',
        {
          when: [recentDelivery()],
          priority: 56,
        },
      ),
      v(
        'marta-delivery-pending',
        'El pedido todavía no ha llegado completo. Cuando entre, lo verás en el mostrador.',
        {
          when: [noRecentDelivery(), stock('scarce', 'empty')],
          priority: 54,
        },
      ),
      v(
        'marta-delivery',
        'Eso depende del camión y de la empresa. Yo despacho lo que llega; no manejo el horario de los pedidos.',
        {
          priority: 44,
        },
      ),
    ]),
    n('marta-relationship', 'social.relationship', 'relacion', [
      v(
        'marta-rel-first',
        'De vista te había visto, pero no me había presentado. Soy Marta. Aquí se atiende con respeto y se conversa.',
        {
          when: [firstMeeting()],
          priority: 52,
        },
      ),
      v(
        'marta-rel-known',
        'Claro que me acuerdo de ti, {{player.name}}. Aquí uno se fija en quién llega con educación.',
        {
          when: [knownPlayer()],
          priority: 50,
        },
      ),
      v(
        'marta-rel-close',
        'Ya tú eres de los de la casa. Me acuerdo de lo que conversamos y de lo que compraste.',
        {
          when: [rel('familiarity', { min: 45 })],
          priority: 54,
        },
      ),
      v(
        'marta-rel-neutral',
        'Nos conocemos del barrio. No te puedo decir que seamos amigos, pero aquí se trata bien a la gente.',
        {
          priority: 44,
        },
      ),
    ]),
    n('marta-remember', 'social.remember_event', 'relacion', [
      v('marta-remember-bodega', 'Me acuerdo: {{event.summary}}', {
        when: [knownEvent('bodega')],
        priority: 52,
        bindings: { eventTopic: 'bodega' },
      }),
      v(
        'marta-remember',
        'Tengo la memoria de bodega: me acuerdo de las caras y de lo que se compra, no de todo lo que se habla.',
        {
          priority: 40,
        },
      ),
    ]),
    n('marta-invitation', 'social.invitation', 'relacion', [
      v(
        'marta-invite-shift',
        'Ahora no puedo dejar el mostrador solo. Si me esperas a que cierre, lo conversamos.',
        {
          when: [onShift()],
          priority: 50,
          flags: ['marta_invited'],
        },
      ),
      v('marta-invite-off', 'Me gusta la idea. Si es cerca y no se hace tarde, puedo asomarme.', {
        when: [offShift(), rel('familiarity', { min: 15 })],
        priority: 52,
        flags: ['marta_invited'],
      }),
      v(
        'marta-invite',
        'Se agradece, pero con la bodega uno nunca sabe cuándo se complica. Dime dónde y a qué hora.',
        {
          priority: 42,
          flags: ['marta_invited'],
        },
      ),
    ]),
    n('marta-events', 'world.recent_event', 'mundo', [
      v('marta-events-known', 'De la bodega te puedo decir esto: {{event.summary}}', {
        when: [knownEvent('bodega')],
        priority: 56,
        bindings: { eventTopic: 'bodega' },
      }),
      v('marta-events-barrio', 'Lo que se comenta en la cola: {{event.summary}}', {
        when: [knownEvent('barrio')],
        priority: 50,
        bindings: { eventTopic: 'barrio' },
      }),
      v(
        'marta-events',
        'Yo no repito lo que no me consta. Si quieres saber algo de la bodega, pregúntame directamente.',
        {
          priority: 40,
        },
      ),
    ]),
    n('marta-quest', 'quest.hint', 'misiones', [
      v(
        'marta-quest-first',
        'Si eres nuevo, empieza por lo básico: mira las misiones del barrio y compra lo que necesites. Aquí se aprende preguntando.',
        {
          when: [firstMeeting()],
          priority: 50,
          options: [
            openApp('marta-quest-missions', 'Ver misiones', 'missions'),
            openApp('marta-quest-economy', 'Abrir la bodega', 'economy'),
          ],
        },
      ),
      v(
        'marta-quest',
        'Puedes revisar las misiones y hablar con la gente. Si necesitas comida, aquí se despacha cuando hay.',
        {
          priority: 42,
          options: [openApp('marta-quest-missions-2', 'Ver misiones', 'missions')],
        },
      ),
    ]),
    n('marta-personal', 'npc.personal_life', 'persona', [
      v(
        'marta-personal-first',
        'Mi vida es la bodega y la casa. Cuando nos conozcamos mejor, te cuento más.',
        {
          when: [firstMeeting()],
          priority: 46,
        },
      ),
      v(
        'marta-personal',
        'Vivo cerca, como casi todo el que trabaja aquí. La bodega me lleva el día, pero se saca tiempo para la familia.',
        {
          priority: 38,
        },
      ),
    ]),
    n('marta-taste', 'npc.taste', 'persona', [
      v(
        'marta-taste-music',
        'Me gusta la música de aquí y un café bien conversado. El dominó también, aunque pierda.',
        {
          when: [trait('musical')],
          priority: 44,
        },
      ),
      v(
        'marta-taste',
        'Lo que más me gusta es que la gente salga contenta y que no me falten el respeto.',
        {
          priority: 36,
        },
      ),
    ]),
    n('marta-more', 'dialogue.more', 'conversacion', [
      v(
        'marta-more-stock',
        'Si quieres, te digo qué hay hoy o cuánto cuesta lo que te interese. No te prometo lo que no tenga.',
        {
          priority: 48,
          options: [
            optionToIntent('marta-more-stock-intent', '¿Qué hay hoy?', 'economy.stock'),
            optionToIntent('marta-more-price-intent', '¿Cuánto cuesta?', 'economy.price'),
          ],
        },
      ),
      v('marta-more', 'Ya te dije lo que sé. Pregunta por otra cosa, que aquí hay conversación.', {
        priority: 36,
      }),
    ]),
  ],
  fallback: CORE_ES_FALLBACK,
};
