/**
 * Paquete base del barrio. Define las intenciones comunes y respuestas
 * prudentes para cualquier vecino: si un dato no está confirmado, no se afirma.
 *
 * Los paquetes por NPC añaden nodos específicos con mayor prioridad.
 */
import type { DialoguePack } from '../types.js';
import {
  firstMeeting,
  hasPrices,
  hour,
  intent,
  knownPlayer,
  n,
  noRecentDelivery,
  notRecentIntent,
  offShift,
  onShift,
  openApp,
  optionToIntent,
  rel,
  returningPlayer,
  stock,
  trait,
  v,
  vacancies,
  weatherIs,
} from './builders.js';

const commonOptions = [
  optionToIntent('core-opt-identity', '¿Quién eres?', 'npc.identity'),
  optionToIntent('core-opt-occupation', '¿De qué trabajas?', 'npc.occupation'),
  optionToIntent('core-opt-help', '¿Qué puedo hacer aquí?', 'quest.hint'),
];

export const CORE_ES_FALLBACK = {
  id: 'core-fallback',
  text: 'Perdona, no te entendí. Puedo hablarte de mi trabajo, del lugar, de lo que se vende o de lo que se comenta. ¿Qué te interesa?',
  options: [
    optionToIntent('core-fallback-identity', '¿Quién eres?', 'npc.identity'),
    optionToIntent('core-fallback-occupation', '¿De qué trabajas?', 'npc.occupation'),
    optionToIntent('core-fallback-stock', '¿Qué hay hoy?', 'economy.stock'),
    optionToIntent('core-fallback-help', '¿Qué puedo hacer?', 'quest.hint'),
  ],
} as const;

export const CORE_ES: DialoguePack = {
  packId: 'barrio-core-es',
  version: 1,
  locale: 'es-CU',
  author: 'Equipo de contenido NÉMESIS CUBA',
  editor: 'Narrativa',
  reviewStatus: 'reviewed',
  intents: [
    intent(
      'greeting.hello',
      'Saludar',
      'saludo',
      [
        'hola',
        'buenos dias',
        'buenas tardes',
        'buenas noches',
        'saludos',
        'buenas',
        'que bola',
        'hola vecino',
        'hola vecina',
        'aqui estoy',
        'me presento',
      ],
      { keywords: ['hola', 'saludos'], priority: 2 },
    ),
    intent('greeting.goodbye', 'Despedirse', 'despedida', [
      'adios',
      'hasta luego',
      'nos vemos',
      'hasta pronto',
      'me voy',
      'chao',
      'hasta manana',
      'que te vaya bien',
    ]),
    intent('greeting.how_are_you', 'Preguntar cómo está', 'saludo', [
      'como estas',
      'como te va',
      'como andas',
      'que tal todo',
      'como va la vida',
      'como te encuentras',
      'que tal estas',
      'como va todo',
    ]),
    intent('npc.identity', 'Saber quién es', 'identidad', [
      'quien eres',
      'como te llamas',
      'cual es tu nombre',
      'tu nombre',
      'quien es usted',
      'como se llama',
      'presentate',
      'dime tu nombre',
    ]),
    intent('npc.occupation', 'Saber su oficio', 'trabajo', [
      'en que trabajas',
      'a que te dedicas',
      'cual es tu trabajo',
      'que haces aqui',
      'de que trabajas',
      'que oficio tienes',
      'donde trabajas',
      'cual es tu oficio',
    ]),
    intent('npc.schedule', 'Conocer su horario', 'trabajo', [
      'tu horario',
      'cuando trabajas',
      'a que hora abres',
      'a que hora cierras',
      'cuando cierras',
      'tu turno',
      'hasta que hora',
      'cuando descansas',
      'que dias trabajas',
    ]),
    intent('place.services', 'Servicios del lugar', 'lugar', [
      'que servicios',
      'que se puede hacer aqui',
      'que ofrecen',
      'que hay aqui',
      'para que es este lugar',
      'que tramites',
      'que se hace en este lugar',
    ]),
    intent('place.location', 'Ubicación del lugar', 'lugar', [
      'donde estas',
      'donde queda',
      'como llego',
      'donde es eso',
      'ubicacion',
      'donde te encuentro',
      'queda lejos',
    ]),
    intent(
      'economy.stock',
      'Preguntar por productos',
      'economia',
      [
        'que productos tienes',
        'hay mercancia',
        'hay pan',
        'hay arroz',
        'que hay hoy',
        'tienes stock',
        'como va la bodega',
        'se acabo',
        'queda algo',
        'que queda',
        'hay frijol',
        'hay leche',
        'hay cafe',
        'tienen productos',
      ],
      { keywords: ['mercancia', 'productos', 'stock'] },
    ),
    intent(
      'economy.price',
      'Preguntar precios',
      'economia',
      [
        'cuanto cuesta',
        'cuanto vale',
        'a como esta',
        'precio',
        'cuanto sale',
        'a cuanto',
        'que precio tiene',
        'cuanto es',
        'cuanto piden',
      ],
      {
        keywords: ['precio', 'cuanto'],
        negativePatterns: [
          'no me interesa el precio',
          'no quiero saber el precio',
          'no me digas precio',
        ],
      },
    ),
    intent('economy.delivery', 'Preguntar por pedidos', 'economia', [
      'cuando llega el pedido',
      'cuando traen mercancia',
      'repones',
      'cuando llega el camion',
      'hay entrega hoy',
      'cuando restablecen',
      'cuando surten',
    ]),
    intent('social.relationship', 'Saber cómo se conocen', 'relacion', [
      'nos conocemos',
      'te acuerdas de mi',
      'me recuerdas',
      'eres mi amigo',
      'que opinion tienes de mi',
      'somos amigos',
      'te caigo bien',
      'me conoces',
      'tu me conoces',
    ]),
    intent('social.remember_event', 'Recordar un suceso', 'relacion', [
      'te acuerdas de',
      'recuerdas cuando',
      'lo que paso',
      'aquel dia',
      'la ultima vez',
      'te acuerdas cuando',
    ]),
    intent('social.invitation', 'Invitar a algo', 'relacion', [
      'te invito',
      'quieres venir',
      'vamos a',
      'nos vemos en',
      'te espero',
      'acompaname',
      'vienes conmigo',
      'tomamos un cafe',
    ]),
    intent(
      'work.vacancies',
      'Buscar empleo',
      'empleo',
      [
        'hay trabajo',
        'buscan empleado',
        'hay vacante',
        'hay plaza',
        'necesitan gente',
        'dan trabajo',
        'empleo disponible',
        'estan contratando',
        'busco trabajo',
      ],
      { keywords: ['empleo', 'vacante', 'trabajo'] },
    ),
    intent('work.requirements', 'Requisitos de empleo', 'empleo', [
      'que requisitos',
      'que necesito',
      'que piden',
      'como solicito',
      'que documentos',
      'como consigo el empleo',
      'como aplico',
    ]),
    intent('world.recent_event', 'Novedades del barrio', 'mundo', [
      'que ha pasado',
      'novedades',
      'que se dice',
      'algo nuevo',
      'que paso',
      'que hay de nuevo',
      'se sabe algo',
      'que se comenta',
    ]),
    intent(
      'world.weather',
      'Preguntar por el tiempo',
      'mundo',
      [
        'clima',
        'va a llover',
        'hace calor',
        'como esta el tiempo',
        'el tiempo',
        'hay sol',
        'esta nublado',
        'como esta el dia',
      ],
      { keywords: ['llover', 'clima', 'calor'] },
    ),
    intent('quest.hint', 'Pedir orientación', 'misiones', [
      'que hago',
      'alguna mision',
      'tarea',
      'por donde empiezo',
      'dame una pista',
      'en que puedo ayudar',
      'que me recomiendas',
      'que puedo hacer',
      'necesito trabajo',
    ]),
    intent('help.unknown_topic', 'Pedir ayuda', 'ayuda', [
      'no entiendo',
      'no comprendo',
      'ayuda',
      'que puedo preguntar',
      'explicame',
      'no se de que hablar',
    ]),
    intent('help.clarify', 'Aclarar la pregunta', 'ayuda', [
      'aclara',
      'a que te refieres',
      'no se a que te refieres',
      'concreta',
    ]),
    intent('social.gratitude', 'Agradecer', 'relacion', [
      'gracias',
      'te lo agradezco',
      'muchas gracias',
      'agradecido',
      'agradecida',
    ]),
    intent('social.insult', 'Faltar el respeto', 'conflicto', [
      'eres un tonto',
      'estupido',
      'no sirves',
      'callate',
      'eres una basura',
      'no me molestes',
    ]),
    intent('dialogue.more', 'Pedir más detalles', 'conversacion', [
      'cuentame mas',
      'y luego',
      'que mas',
      'sigue',
      'interesante',
      'dime mas',
    ]),
    intent('npc.personal_life', 'Vida personal', 'persona', [
      'tienes familia',
      'con quien vives',
      'tienes hijos',
      'estas casado',
      'estas casada',
      'vives aqui',
      'tienes pareja',
    ]),
    intent('npc.taste', 'Gustos personales', 'persona', [
      'que musica te gusta',
      'tu comida favorita',
      'que te gusta hacer',
      'cual es tu hobby',
      'que haces para divertirte',
      'te gusta el domino',
    ]),
  ],
  nodes: [
    n('core-hello', 'greeting.hello', 'saludo', [
      v('core-hello-morning', 'Buenos días. ¿En qué te puedo ayudar?', {
        when: [hour(5, 12)],
        priority: 10,
        options: commonOptions,
      }),
      v('core-hello-afternoon', 'Buenas tardes. Diga, que aquí se atiende.', {
        when: [hour(12, 19)],
        priority: 10,
        options: commonOptions,
      }),
      v('core-hello-night', 'Buenas noches. Ya el barrio va recogiendo.', {
        when: [hour(19, 23)],
        priority: 10,
        options: commonOptions,
      }),
      v('core-hello-late', 'A esta hora casi todo está cerrado, pero conversar se puede.', {
        when: [hour(23, 5)],
        priority: 12,
      }),
      v('core-hello-returning', 'Ah, volviste. ¿Qué se te ofrece ahora?', {
        when: [returningPlayer(), knownPlayer()],
        priority: 30,
        options: commonOptions,
      }),
      v(
        'core-hello-first',
        'No nos conocemos todavía, ¿verdad? Soy del barrio. Pregunta lo que quieras.',
        {
          when: [firstMeeting()],
          priority: 24,
          options: commonOptions,
          flags: ['met_once'],
        },
      ),
      v('core-hello-formal', 'Buenas. Un gusto saludarle.', {
        when: [trait('formal')],
        priority: 16,
        options: commonOptions,
      }),
      v('core-hello-campechana', '¡Qué bola! ¿Cómo va eso?', {
        when: [trait('campechana')],
        priority: 16,
        options: commonOptions,
      }),
      v('core-hello-neutral', 'Hola. ¿Qué necesitas?', { priority: 4, options: commonOptions }),
    ]),
    n('core-goodbye', 'greeting.goodbye', 'despedida', [
      v('core-goodbye-shift', 'Cuídate. Aquí seguimos en lo que se pueda.', {
        when: [onShift()],
        priority: 10,
      }),
      v('core-goodbye-off', 'Nos vemos luego. Que descanses.', {
        when: [offShift()],
        priority: 10,
      }),
      v('core-goodbye-night', 'Hasta mañana. Ya es hora de recogerse.', {
        when: [hour(21, 6)],
        priority: 14,
      }),
      v('core-goodbye-known', 'Vuelve cuando quieras, que ya te conozco.', {
        when: [knownPlayer()],
        priority: 18,
      }),
      v('core-goodbye', 'Hasta luego.', { priority: 2 }),
    ]),
    n('core-how-are-you', 'greeting.how_are_you', 'saludo', [
      v('core-how-shift', 'Aquí, en lo que se puede. La jornada no se hace sola.', {
        when: [onShift()],
        priority: 12,
      }),
      v('core-how-off', 'Descansando un poco, que también hace falta.', {
        when: [offShift()],
        priority: 12,
      }),
      v('core-how-campechana', 'Aquí, tirando, como todo el mundo. ¿Y tú?', {
        when: [trait('campechana')],
        priority: 16,
      }),
      v('core-how-formal', 'Bien, gracias por preguntar. ¿Y usted?', {
        when: [trait('formal')],
        priority: 16,
      }),
      v('core-how-familiar', 'Mejor ahora que estamos conversando. Se agradece.', {
        when: [rel('familiarity', { min: 25 })],
        priority: 20,
      }),
      v('core-how', 'Aquí, haciendo la vida.', { priority: 2 }),
    ]),
    n('core-identity', 'npc.identity', 'identidad', [
      v(
        'core-identity-first',
        'Soy {{npc.name}}, del barrio. No nos habíamos visto antes, ¿verdad?',
        {
          when: [firstMeeting()],
          priority: 24,
        },
      ),
      v('core-identity-known', 'Soy {{npc.name}}. Ya nos hemos visto por aquí.', {
        when: [knownPlayer()],
        priority: 20,
      }),
      v('core-identity-formal', 'Me llamo {{npc.name}}. Un gusto.', {
        when: [trait('formal')],
        priority: 14,
      }),
      v('core-identity', 'Soy {{npc.name}}, de aquí del barrio.', { priority: 4 }),
    ]),
    n('core-occupation', 'npc.occupation', 'trabajo', [
      v(
        'core-occupation-shift',
        'Ahora mismo estoy en mi turno: {{npc.activity_label}}. Es lo que toca.',
        {
          when: [onShift()],
          priority: 14,
        },
      ),
      v(
        'core-occupation-off',
        'Cuando no estoy de turno, descanso o camino el barrio. Hay que cuidarse.',
        {
          when: [offShift()],
          priority: 12,
        },
      ),
      v(
        'core-occupation-servicial',
        'Me gano la vida como puedo, atendiendo a la gente. Pregunta sin miedo.',
        {
          when: [trait('servicial')],
          priority: 16,
        },
      ),
      v('core-occupation', 'Trabajo en lo que hay. No es poco, con los tiempos que corren.', {
        priority: 4,
      }),
    ]),
    n('core-schedule', 'npc.schedule', 'trabajo', [
      v('core-schedule-shift', 'Ahora estoy de turno. Mi horario es: {{npc.schedule}}.', {
        when: [onShift()],
        priority: 16,
      }),
      v('core-schedule-off', 'Ahora no estoy trabajando. Mi horario es: {{npc.schedule}}.', {
        when: [offShift()],
        priority: 16,
      }),
      v(
        'core-schedule',
        'Mi horario es {{npc.schedule}}. Si algo cambia, se avisa por el barrio.',
        {
          priority: 4,
        },
      ),
    ]),
    n('core-services', 'place.services', 'lugar', [
      v(
        'core-services-place',
        'Esto es {{place.name}}. Aquí se atiende al barrio en lo que se puede. Si necesitas un servicio concreto, pregunta por la aplicación correspondiente.',
        {
          priority: 8,
          options: [openApp('core-open-economy', 'Ver productos y precios', 'economy')],
        },
      ),
      v(
        'core-services-generic',
        'Aquí se resuelve lo del barrio. Pregunta por lo que necesites y te oriento.',
        {
          priority: 2,
        },
      ),
    ]),
    n('core-location', 'place.location', 'lugar', [
      v(
        'core-location-place',
        'Estoy en {{place.name}}, aquí mismo. En el mapa lo puedes ubicar.',
        {
          priority: 10,
        },
      ),
      v('core-location-generic', 'Ando por el barrio. Si me ves cerca, me saludas.', {
        priority: 2,
      }),
    ]),
    n('core-stock', 'economy.stock', 'economia', [
      v(
        'core-stock-unknown',
        'El parte de mercancía no lo llevo yo. Pregúntale a quien atiende el lugar; no te quiero dar un dato falso.',
        {
          when: [stock('unknown')],
          priority: 12,
        },
      ),
      v(
        'core-stock-known',
        'Hay movimiento de productos, pero el detalle lo tiene quien despacha. No me gusta hablar de memoria.',
        {
          when: [stock('empty', 'scarce', 'available', 'abundant')],
          priority: 8,
        },
      ),
      v('core-stock', 'No te puedo confirmar lo que hay ahora mismo.', { priority: 2 }),
    ]),
    n('core-price', 'economy.price', 'economia', [
      v('core-price-known', 'Los precios confirmados que tengo son: {{economy.price_summary}}.', {
        when: [hasPrices()],
        priority: 18,
      }),
      v(
        'core-price-unknown',
        'No tengo precios confirmados ahora mismo. Mira el cartel del lugar para no llevarte una sorpresa.',
        {
          priority: 8,
        },
      ),
      v('core-price', 'Los precios los fija el mercado, no yo.', { priority: 2 }),
    ]),
    n('core-delivery', 'economy.delivery', 'economia', [
      v(
        'core-delivery-generic',
        'Los pedidos los lleva quien está a cargo del lugar. Yo no tengo el parte del camión.',
        {
          priority: 8,
        },
      ),
      v('core-delivery', 'No sé cuándo entra mercancía. Eso se consulta con quien despacha.', {
        when: [noRecentDelivery()],
        priority: 4,
      }),
    ]),
    n('core-relationship', 'social.relationship', 'relacion', [
      v(
        'core-rel-first',
        'Nos estamos conociendo ahora. Yo soy de los que saludan, pero tampoco invento confianzas.',
        {
          when: [firstMeeting()],
          priority: 20,
        },
      ),
      v('core-rel-known', 'Nos hemos visto por aquí, sí. {{player.name}}, ¿verdad?', {
        when: [knownPlayer()],
        priority: 18,
      }),
      v(
        'core-rel-close',
        'Ya nos conocemos bastante. Aquí uno se acuerda de la gente que llega con respeto.',
        {
          when: [rel('familiarity', { min: 40 })],
          priority: 22,
        },
      ),
      v('core-rel', 'De vista nos conocemos. El barrio es pequeño.', { priority: 2 }),
    ]),
    n('core-remember', 'social.remember_event', 'relacion', [
      v('core-remember-known', 'Me acuerdo de lo que se habló: {{event.summary}}', {
        when: [
          {
            kind: 'known_event',
            topic: 'barrio',
          },
        ],
        priority: 18,
        bindings: { eventTopic: 'barrio' },
      }),
      v(
        'core-remember-generic',
        'Mi memoria no es una grabadora. Si me refrescas el asunto, te digo lo que recuerde de verdad.',
        {
          priority: 6,
        },
      ),
    ]),
    n('core-invitation', 'social.invitation', 'relacion', [
      v(
        'core-invite-shift',
        'Ahora estoy de turno; no puedo irme así como así. Si es más tarde, lo vemos.',
        {
          when: [onShift()],
          priority: 14,
          flags: ['invited'],
        },
      ),
      v('core-invite-off', 'Puede ser, si no se complica la tarde. ¿Dónde sería?', {
        when: [offShift()],
        priority: 10,
        flags: ['invited'],
      }),
      v('core-invite-familiar', 'Mira, me cae bien que me invites. Vamos viendo.', {
        when: [rel('familiarity', { min: 20 })],
        priority: 16,
        flags: ['invited'],
      }),
      v('core-invite', 'Se agradece la invitación, pero prefiero saber bien de qué se trata.', {
        priority: 4,
        flags: ['invited'],
      }),
    ]),
    n('core-vacancies', 'work.vacancies', 'empleo', [
      v(
        'core-vacancies-yes',
        'Sí hay plazas abiertas según lo que se comenta. Échale un ojo a las misiones y a la información del lugar.',
        {
          when: [vacancies(1)],
          priority: 18,
          options: [openApp('core-open-missions', 'Ver misiones', 'missions')],
        },
      ),
      v(
        'core-vacancies-unknown',
        'No tengo plazas confirmadas a mano. Pregunta en la escuela o en la delegación, que ahí saben.',
        {
          priority: 8,
          options: [openApp('core-open-missions-2', 'Ver misiones', 'missions')],
        },
      ),
    ]),
    n('core-requirements', 'work.requirements', 'empleo', [
      v(
        'core-requirements',
        'Depende del puesto: unos piden papeles, otros piden experiencia. Lo mejor es preguntar en el lugar antes de ilusionarse.',
        {
          priority: 8,
          options: [openApp('core-open-missions-3', 'Ver misiones', 'missions')],
        },
      ),
    ]),
    n('core-events', 'world.recent_event', 'mundo', [
      v(
        'core-events-unknown',
        'Por aquí no me ha llegado nada seguro. Prefiero no repetir rumores.',
        {
          priority: 8,
        },
      ),
      v('core-events-known', 'De lo que sí me consta: {{event.summary}}', {
        when: [{ kind: 'known_event', topic: 'barrio' }],
        priority: 20,
        bindings: { eventTopic: 'barrio' },
      }),
    ]),
    n('core-weather', 'world.weather', 'mundo', [
      v('core-weather-known', 'El parte que tengo es este: {{weather.summary}}', {
        when: [weatherIs('clear', 'partly_cloudy', 'cloudy', 'rain', 'storm', 'heat')],
        priority: 16,
      }),
      v(
        'core-weather-unknown',
        'No tengo el parte del tiempo confirmado. Mira al cielo, que a veces engaña.',
        {
          priority: 6,
        },
      ),
    ]),
    n('core-quest', 'quest.hint', 'misiones', [
      v(
        'core-quest-first',
        'Si empiezas, saluda a la gente del barrio y pregunta por lo que necesiten. Así se abre camino uno.',
        {
          when: [firstMeeting()],
          priority: 18,
          options: [
            openApp('core-quest-missions', 'Ver misiones', 'missions'),
            openApp('core-quest-map', 'Abrir el mapa', 'world'),
          ],
        },
      ),
      v(
        'core-quest',
        'Puedes revisar las misiones del barrio y hablar con la gente. Aquí cada uno sabe algo.',
        {
          priority: 8,
          options: [openApp('core-quest-missions-2', 'Ver misiones', 'missions')],
        },
      ),
    ]),
    n('core-help', 'help.unknown_topic', 'ayuda', [
      v(
        'core-help-topics',
        'Puedo hablar de quién soy, de mi trabajo, del lugar, de lo que se vende, de cómo nos conocemos o de lo que se comenta. Elige un tema.',
        {
          priority: 10,
          options: commonOptions,
        },
      ),
      v('core-help', 'No te entendí bien. Dime de otra forma y te ayudo en lo que sepa.', {
        priority: 2,
        options: commonOptions,
      }),
    ]),
    n('core-clarify', 'help.clarify', 'ayuda', [
      v('core-clarify-short', '¿A qué te refieres exactamente?', { priority: 10 }),
      v('core-clarify-formal', 'Disculpe, no estoy seguro de haber entendido. ¿Puede concretar?', {
        when: [trait('formal')],
        priority: 12,
      }),
      v('core-clarify-campechana', 'Espérate, que no te seguí. ¿Qué es lo que quieres saber?', {
        when: [trait('campechana')],
        priority: 12,
      }),
    ]),
    n('core-gratitude', 'social.gratitude', 'relacion', [
      v('core-thanks-formal', 'No hay de qué. Para eso estamos.', {
        when: [trait('formal')],
        priority: 12,
      }),
      v('core-thanks-campechana', 'De nada, mi hermano. Cuando quieras.', {
        when: [trait('campechana')],
        priority: 12,
      }),
      v('core-thanks', 'No hay de qué.', { priority: 2 }),
    ]),
    n('core-insult', 'social.insult', 'conflicto', [
      v(
        'core-insult-seria',
        'No hace falta faltar el respeto. Si quieres conversar, conversamos.',
        {
          when: [trait('seria')],
          priority: 16,
          flags: ['rude'],
        },
      ),
      v(
        'core-insult',
        'Tranquilo, que aquí estamos conversando. Si algo te molestó, dímelo de otra forma.',
        {
          priority: 10,
          flags: ['rude'],
        },
      ),
    ]),
    n('core-more', 'dialogue.more', 'conversacion', [
      v(
        'core-more-open',
        'No tengo mucho más que añadir, pero si preguntas por algo concreto te respondo.',
        {
          when: [notRecentIntent('dialogue.more', 2)],
          priority: 10,
          options: commonOptions,
        },
      ),
      v('core-more', 'Ya te dije lo que sé. Pregúntame otra cosa y vemos.', {
        priority: 4,
        options: commonOptions,
      }),
    ]),
    n('core-personal', 'npc.personal_life', 'persona', [
      v('core-personal-first', 'Eso es cosa de familia. Cuando nos conozcamos mejor, hablamos.', {
        when: [firstMeeting()],
        priority: 16,
      }),
      v('core-personal-reserved', 'Prefiero no meterme en eso ahora. Hay temas que uno guarda.', {
        when: [trait('reservada')],
        priority: 14,
      }),
      v(
        'core-personal',
        'Vivo la vida del barrio como todo el mundo: casa, trabajo y gente. Nada de otro mundo.',
        {
          priority: 4,
        },
      ),
    ]),
    n('core-taste', 'npc.taste', 'persona', [
      v(
        'core-taste-music',
        'La música me anima el día, sobre todo si es de aquí. El dominó también tiene lo suyo.',
        {
          when: [trait('musical')],
          priority: 14,
        },
      ),
      v('core-taste', 'Lo sencillo: conversar, caminar y no perder la costumbre de saludar.', {
        priority: 4,
      }),
    ]),
  ],
  fallback: CORE_ES_FALLBACK,
};
