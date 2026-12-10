/**
 * Identidad pública del proyecto.
 *
 * Todo lo que se afirma aquí debe poder comprobarse en el repositorio. Las
 * funciones no implementadas se presentan como planificadas, nunca como
 * disponibles.
 */

export type FeatureState = 'available' | 'partial' | 'planned';

export interface Feature {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly state: FeatureState;
  readonly evidence: string;
}

export const PROJECT = {
  name: 'NÉMESIS CUBA',
  tagline: 'Tu vida. Tu barrio. Tu historia.',
  phase: 'Prototipo jugable',
  phaseDetail:
    'Una zona de prueba, un personaje por cuenta y datos persistidos en PostgreSQL. No es todavía el mapa nacional ni un servicio abierto al público.',
  description:
    'Simulador de vida persistente inspirado en la Cuba contemporánea. Creas un personaje, vives en un barrio, trabajas, administras recursos y convives con otras personas dentro de un mundo que recuerda lo que ocurre.',
  fictionalEconomy:
    'La economía es ficticia. No hay dinero real, premios canjeables ni apuestas con valor monetario.',
  oneCharacterPerAccount:
    'En esta fase cada cuenta tiene un único personaje activo. La creación de personajes adicionales no está habilitada.',
} as const;

export const FEATURES: readonly Feature[] = [
  {
    id: 'identity',
    title: 'Cuenta, sesión y verificación',
    summary:
      'Registro con usuario, correo y contraseña; verificación por correo, inicio de sesión, recuperación y cierre de sesión real.',
    state: 'available',
    evidence: 'services/api/src/auth.ts · migración 0004_account_identity.sql',
  },
  {
    id: 'movement',
    title: 'Movimiento autoritativo',
    summary:
      'El servidor decide posición, velocidad, energía y colisiones. El cliente solo envía intenciones idempotentes.',
    state: 'available',
    evidence: 'services/api/src/movement.ts · apps/web/src/game/movementClient.ts',
  },
  {
    id: 'hud',
    title: 'Estado del jugador',
    summary:
      'Energía, hambre, ánimo, saldos, hora de Cuba y siesta leídos de la API, con estados de carga, error y reintento.',
    state: 'available',
    evidence: 'apps/web/src/player/PlayerStatusPanel.tsx',
  },
  {
    id: 'profile',
    title: 'Perfil e inventario',
    summary:
      'Perfil público con visibilidad por campo y versión optimista; inventario de solo lectura con unidades reales del servidor.',
    state: 'available',
    evidence: 'apps/web/src/character/ · GET/PUT /players/me/profile',
  },
  {
    id: 'economy',
    title: 'Economía y ledger',
    summary:
      'Saldos, mercado estatal, CADECA y transferencias existen en el backend con contabilidad de doble entrada. La interfaz económica completa aún no está publicada.',
    state: 'partial',
    evidence: 'services/api/src/economy.ts · packages/economy-store',
  },
  {
    id: 'social',
    title: 'Relaciones, chat y privacidad',
    summary:
      'Amistad bilateral, bloqueo, perfiles públicos y chat con moderación existen en el backend. La superficie de teléfono todavía no está en el portal.',
    state: 'partial',
    evidence: 'services/api/src/social-network.ts · services/api/src/chat.ts',
  },
  {
    id: 'missions',
    title: 'Misiones, NPC y eventos del mundo',
    summary:
      'El núcleo lúdico registra misiones, recompensas idempotentes, decisiones de NPC y un log durable de eventos del mundo.',
    state: 'partial',
    evidence: 'packages/game-store · services/api/src/missions.ts',
  },
  {
    id: 'territory',
    title: 'Catálogo territorial de Cuba',
    summary:
      '184 registros administrativos validados (15 provincias, 167 municipios y el municipio especial). El catálogo no contiene geometría ni límites.',
    state: 'available',
    evidence: 'packages/territory · referencia ONEI vía tools/world-content',
  },
  {
    id: 'onboarding',
    title: 'Configuración inicial del personaje',
    summary:
      'Nombre visible, apariencia por catálogo y origen territorial persistidos en el servidor, con bloqueo tras la primera confirmación.',
    state: 'available',
    evidence: 'services/api/src/onboarding.ts · migración 0018_public_portal.sql',
  },
  {
    id: 'portal',
    title: 'Portal público y Academia Némesis',
    summary:
      'Portada, mundo, novedades, noticias, anuncios, comunidad, ayuda, documentación, estado del servicio y estadísticas agregadas.',
    state: 'available',
    evidence: 'apps/web/src/public · apps/web/src/content',
  },
  {
    id: 'housing',
    title: 'Vivienda, transporte y servicios urbanos',
    summary:
      'El diseño está documentado y existen contratos parciales de vivienda en el ledger, pero no hay una experiencia jugable de compra, alquiler o viaje.',
    state: 'planned',
    evidence: 'docs/30_HOUSING_HOME_ENERGY_AND_POWER_GRID_2026-12-02.md',
  },
  {
    id: 'national-map',
    title: 'Mapa nacional jugable',
    summary:
      'La geometría de provincias, ciudades y barrios no forma parte del catálogo administrativo. No se muestra como si existiera.',
    state: 'planned',
    evidence: 'docs/05_WORLD_MAP_AND_PROVINCES.md · packages/territory/src/sceneLinks.ts',
  },
  {
    id: 'phone',
    title: 'Teléfono y aplicaciones',
    summary:
      'El catálogo de aplicaciones y el centro de notificaciones están especificados. El portal no carga el teléfono ni WebSocket antes de entrar al juego.',
    state: 'planned',
    evidence: 'docs/18_PHONE_PWA_NOTIFICATIONS_ANNOUNCEMENTS.md · docs/ux/47',
  },
];

export const FEATURE_STATE_LABEL: Record<FeatureState, string> = {
  available: 'Disponible',
  partial: 'Parcial',
  planned: 'Planificado',
};

export const FEATURE_STATE_TONE: Record<FeatureState, 'success' | 'warning' | 'info'> = {
  available: 'success',
  partial: 'warning',
  planned: 'info',
};

export const HOW_TO_PLAY = [
  {
    step: '01',
    title: 'Crea tu cuenta',
    text: 'Usuario, correo y contraseña. Verificas el correo y entras. No pedimos nombre legal, teléfono ni datos bancarios.',
  },
  {
    step: '02',
    title: 'Configura tu personaje',
    text: 'Nombre visible, apariencia y provincia de origen. La selección se guarda en el servidor, no solo en tu navegador.',
  },
  {
    step: '03',
    title: 'Entra al mundo',
    text: 'La zona de prueba carga tu posición persistente. El servidor valida cada movimiento y tu energía.',
  },
  {
    step: '04',
    title: 'Vive y participa',
    text: 'Consulta tu estado, tu perfil y tu inventario. Lee y publica debates, propone mejoras y reporta problemas.',
  },
] as const;

export const HOME_SECTIONS = [
  {
    id: 'que-es',
    eyebrow: 'El proyecto',
    title: 'Un mundo que recuerda',
    text: 'NÉMESIS CUBA es un simulador social de vida persistente. Tu personaje tiene necesidades, trabajo, casa y relaciones; el mundo conserva las consecuencias de lo que ocurre.',
    to: '/el-juego',
    linkLabel: 'Conocer el juego',
  },
  {
    id: 'mundo',
    eyebrow: 'Territorios',
    title: 'Cuba, provincia a provincia',
    text: 'El catálogo administrativo reúne las 15 provincias, el municipio especial y sus municipios. Estar registrado no significa ser jugable: cada zona declara su estado real.',
    to: '/mundo',
    linkLabel: 'Explorar el mundo',
  },
  {
    id: 'comunidad',
    eyebrow: 'Comunidad',
    title: 'La calle también opina',
    text: 'Debates públicos, sugerencias con consentimiento del autor y reportes privados con seguimiento. Leer es libre; publicar requiere identidad.',
    to: '/comunidad',
    linkLabel: 'Entrar a la comunidad',
  },
] as const;
