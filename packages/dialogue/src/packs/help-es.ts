/**
 * Asistente de ayuda del jugador.
 *
 * Responde con artículos escritos y rutas reales del producto. No inventa
 * normas, precios ni disponibilidad: si no hay artículo, lo dice.
 */
import type { DialogueHelpArticle, DialoguePack } from '../types.js';
import { intent, n, optionToIntent, v } from './builders.js';

export const HELP_ARTICLES: readonly DialogueHelpArticle[] = Object.freeze([
  { articleId: 'help-first-steps', title: 'Primeros pasos en el barrio', route: '/ayuda' },
  { articleId: 'help-account', title: 'Cuenta, sesión y seguridad', route: '/ayuda' },
  { articleId: 'help-character', title: 'Crear y ajustar tu personaje', route: '/crear-personaje' },
  { articleId: 'help-economy', title: 'Dinero, compras y bodega', route: '/ayuda' },
  { articleId: 'help-missions', title: 'Misiones y recompensas', route: '/ayuda' },
  { articleId: 'help-travel', title: 'Movimiento y viajes por el barrio', route: '/el-juego' },
  { articleId: 'help-social', title: 'Vecinos, amistades y conversaciones', route: '/comunidad' },
  { articleId: 'help-chat', title: 'Chat y canales', route: '/comunidad' },
  { articleId: 'help-status', title: 'Estado del mundo y mantenimiento', route: '/estado' },
  { articleId: 'help-report', title: 'Reportar un problema o abuso', route: '/reportar' },
  { articleId: 'help-rules', title: 'Reglas de la comunidad', route: '/reglas' },
  { articleId: 'help-tutorials', title: 'Tutoriales disponibles', route: '/tutoriales' },
]);

export const HELP_ES: DialoguePack = {
  packId: 'help-assistant-es',
  version: 1,
  locale: 'es-CU',
  author: 'Equipo de contenido NÉMESIS CUBA',
  editor: 'Soporte y documentación',
  reviewStatus: 'reviewed',
  intents: [
    intent('help.greeting', 'Saludar al asistente', 'ayuda', [
      'hola',
      'buenas',
      'ayuda',
      'necesito ayuda',
      'me ayudas',
      'tengo una duda',
    ]),
    intent('help.first_steps', 'Primeros pasos', 'ayuda', [
      'como empiezo',
      'primeros pasos',
      'que hago primero',
      'soy nuevo',
      'soy nueva',
      'como se juega',
      'tutorial',
    ]),
    intent(
      'help.account_security',
      'Cuenta y seguridad',
      'ayuda',
      [
        'mi cuenta',
        'cambiar contrasena',
        'recuperar contrasena',
        'verificar correo',
        'cerrar sesion',
        'seguridad de la cuenta',
        'no puedo entrar',
      ],
      { keywords: ['contrasena', 'sesion', 'cuenta'] },
    ),
    intent('help.character', 'Personaje', 'ayuda', [
      'crear personaje',
      'mi personaje',
      'cambiar mi personaje',
      'apariencia',
      'nombre de personaje',
    ]),
    intent(
      'help.economy',
      'Dinero y compras',
      'ayuda',
      [
        'como compro',
        'donde compro',
        'mi dinero',
        'saldo',
        'bodega',
        'mercado',
        'precios',
        'transferir dinero',
        'banco',
      ],
      { keywords: ['dinero', 'comprar', 'saldo', 'banco'] },
    ),
    intent(
      'help.missions',
      'Misiones',
      'ayuda',
      [
        'misiones',
        'como gano una mision',
        'recompensa',
        'no me pagan la mision',
        'como reclamo',
        'tareas',
      ],
      { keywords: ['mision', 'recompensa'] },
    ),
    intent('help.travel', 'Movimiento', 'ayuda', [
      'como me muevo',
      'como camino',
      'como viajo',
      'no me muevo',
      'camara',
      'mapa',
      'donde estoy',
    ]),
    intent('help.social', 'Vecinos y relaciones', 'ayuda', [
      'como hablo con un vecino',
      'como hago amigos',
      'relaciones',
      'invitar',
      'perfil de otro jugador',
      'vecinos',
    ]),
    intent('help.chat', 'Chat', 'ayuda', [
      'chat',
      'como escribo en el chat',
      'canales',
      'mensaje privado',
      'no puedo escribir',
    ]),
    intent('help.status', 'Estado del servicio', 'ayuda', [
      'estado del juego',
      'esta caido',
      'mantenimiento',
      'no carga',
      'hay un error',
    ]),
    intent('help.report', 'Reportar', 'ayuda', [
      'reportar',
      'denunciar',
      'abuso',
      'un jugador me molesta',
      'problema tecnico',
    ]),
    intent('help.rules', 'Reglas', 'ayuda', [
      'reglas',
      'que esta prohibido',
      'sanciones',
      'normas de la comunidad',
    ]),
    intent('help.unknown_topic', 'No entiendo', 'ayuda', [
      'no entiendo',
      'no se',
      'no comprendo',
      'otra cosa',
    ]),
    intent('help.clarify', 'Aclarar', 'ayuda', ['aclara', 'a que te refieres', 'concreta']),
  ],
  nodes: [
    n('help-greeting', 'help.greeting', 'ayuda', [
      v(
        'help-greeting-articles',
        'Puedo orientarte con artículos escritos sobre la cuenta, el dinero, las misiones, el movimiento y la comunidad. ¿Qué necesitas?',
        {
          priority: 10,
          options: [
            optionToIntent('help-opt-first', 'Primeros pasos', 'help.first_steps'),
            optionToIntent('help-opt-account', 'Mi cuenta', 'help.account_security'),
            optionToIntent('help-opt-economy', 'Dinero y compras', 'help.economy'),
            optionToIntent('help-opt-report', 'Reportar algo', 'help.report'),
          ],
        },
      ),
    ]),
    n('help-first-steps', 'help.first_steps', 'ayuda', [
      v(
        'help-first-steps-article',
        'Empieza por {{help.article.title}}. Ahí se explica lo básico sin inventar atajos: {{help.article.route}}',
        {
          priority: 20,
          bindings: { helpArticleId: 'help-first-steps' },
        },
      ),
      v(
        'help-first-steps-tutorial',
        'También tienes tutoriales: {{help.article.title}} en {{help.article.route}}',
        {
          priority: 16,
          bindings: { helpArticleId: 'help-tutorials' },
        },
      ),
    ]),
    n('help-account', 'help.account_security', 'ayuda', [
      v(
        'help-account-article',
        'Sobre la cuenta y la sesión: {{help.article.title}}. Ruta: {{help.article.route}}',
        {
          priority: 20,
          bindings: { helpArticleId: 'help-account' },
        },
      ),
      v(
        'help-account-privacy',
        'Nunca compartas tu contraseña ni tu token de sesión. La ayuda completa está en {{help.article.route}}',
        {
          priority: 16,
          bindings: { helpArticleId: 'help-account' },
        },
      ),
    ]),
    n('help-character', 'help.character', 'ayuda', [
      v(
        'help-character-article',
        'Tu personaje se ajusta en {{help.article.title}}: {{help.article.route}}',
        {
          priority: 20,
          bindings: { helpArticleId: 'help-character' },
        },
      ),
    ]),
    n('help-economy', 'help.economy', 'ayuda', [
      v(
        'help-economy-article',
        'El dinero y las compras se explican en {{help.article.title}}. Ruta: {{help.article.route}}',
        {
          priority: 20,
          bindings: { helpArticleId: 'help-economy' },
        },
      ),
      v(
        'help-economy-prices',
        'Los precios y la disponibilidad los confirma el servidor; no te fíes de cifras que no estén en la aplicación. Más detalles en {{help.article.route}}',
        {
          priority: 16,
          bindings: { helpArticleId: 'help-economy' },
        },
      ),
    ]),
    n('help-missions', 'help.missions', 'ayuda', [
      v(
        'help-missions-article',
        'Las misiones y sus recompensas se explican en {{help.article.title}}: {{help.article.route}}',
        {
          priority: 20,
          bindings: { helpArticleId: 'help-missions' },
        },
      ),
    ]),
    n('help-travel', 'help.travel', 'ayuda', [
      v(
        'help-travel-article',
        'Para moverte y orientarte: {{help.article.title}} en {{help.article.route}}',
        {
          priority: 20,
          bindings: { helpArticleId: 'help-travel' },
        },
      ),
    ]),
    n('help-social', 'help.social', 'ayuda', [
      v(
        'help-social-article',
        'Sobre vecinos y relaciones: {{help.article.title}} en {{help.article.route}}',
        {
          priority: 20,
          bindings: { helpArticleId: 'help-social' },
        },
      ),
    ]),
    n('help-chat', 'help.chat', 'ayuda', [
      v(
        'help-chat-article',
        'El chat y sus canales se describen en {{help.article.title}}: {{help.article.route}}',
        {
          priority: 20,
          bindings: { helpArticleId: 'help-chat' },
        },
      ),
    ]),
    n('help-status', 'help.status', 'ayuda', [
      v(
        'help-status-article',
        'El estado del servicio se publica en {{help.article.title}}: {{help.article.route}}',
        {
          priority: 20,
          bindings: { helpArticleId: 'help-status' },
        },
      ),
    ]),
    n('help-report', 'help.report', 'ayuda', [
      v(
        'help-report-article',
        'Para reportar un abuso o un problema: {{help.article.title}} en {{help.article.route}}',
        {
          priority: 20,
          bindings: { helpArticleId: 'help-report' },
        },
      ),
      v(
        'help-report-rules',
        'Si es una falta de respeto, revisa también las reglas: {{help.article.route}}',
        {
          priority: 16,
          bindings: { helpArticleId: 'help-rules' },
        },
      ),
    ]),
    n('help-rules', 'help.rules', 'ayuda', [
      v(
        'help-rules-article',
        'Las reglas de la comunidad están en {{help.article.title}}: {{help.article.route}}',
        {
          priority: 20,
          bindings: { helpArticleId: 'help-rules' },
        },
      ),
    ]),
    n('help-unknown', 'help.unknown_topic', 'ayuda', [
      v(
        'help-unknown-articles',
        'No tengo un artículo confirmado para eso. Puedo orientarte sobre la cuenta, el dinero, las misiones, el movimiento, el chat o los reportes.',
        {
          priority: 10,
          options: [
            optionToIntent('help-unknown-first', 'Primeros pasos', 'help.first_steps'),
            optionToIntent('help-unknown-economy', 'Dinero', 'help.economy'),
            optionToIntent('help-unknown-status', 'Estado del servicio', 'help.status'),
          ],
        },
      ),
    ]),
    n('help-clarify', 'help.clarify', 'ayuda', [
      v(
        'help-clarify-text',
        '¿Sobre qué parte necesitas ayuda: cuenta, dinero, misiones, movimiento o comunidad?',
        {
          priority: 10,
        },
      ),
    ]),
  ],
  fallback: {
    id: 'help-fallback',
    text: 'No tengo una respuesta escrita para eso. Puedo orientarte sobre la cuenta, el dinero, las misiones, el movimiento, el chat o los reportes.',
    options: [
      optionToIntent('help-fallback-first', 'Primeros pasos', 'help.first_steps'),
      optionToIntent('help-fallback-account', 'Cuenta', 'help.account_security'),
      optionToIntent('help-fallback-report', 'Reportar', 'help.report'),
    ],
  },
};
