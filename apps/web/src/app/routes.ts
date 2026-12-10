/** Rutas estables del portal. Todas se pueden abrir directamente. */
export const ROUTES = {
  home: '/',
  gameInfo: '/el-juego',
  world: '/mundo',
  releases: '/novedades',
  news: '/noticias',
  newsArticle: '/noticias/:slug',
  announcements: '/anuncios',
  announcement: '/anuncios/:slug',
  events: '/eventos',
  event: '/eventos/:slug',
  community: '/comunidad',
  debates: '/comunidad/debates',
  debate: '/comunidad/debates/:slug',
  report: '/reportar',
  suggestions: '/sugerencias',
  status: '/estado',
  help: '/ayuda',
  tutorials: '/tutoriales',
  documentation: '/documentacion',
  faq: '/preguntas-frecuentes',
  rules: '/reglas',
  login: '/entrar',
  register: '/registro',
  verify: '/verificar-correo',
  forgot: '/recuperar',
  reset: '/restablecer',
  onboarding: '/crear-personaje',
  play: '/juego',
  character: '/personaje',
  admin: '/admin',
} as const;

export const PRIMARY_NAV = [
  { label: 'El juego', to: ROUTES.gameInfo },
  { label: 'Mundo', to: ROUTES.world },
  { label: 'Novedades', to: ROUTES.releases },
  { label: 'Comunidad', to: ROUTES.community },
  { label: 'Ayuda', to: ROUTES.help },
] as const;

export const FOOTER_GROUPS = [
  {
    title: 'Descubre',
    links: [
      { label: 'El juego', to: ROUTES.gameInfo },
      { label: 'Mundo y territorios', to: ROUTES.world },
      { label: 'Novedades', to: ROUTES.releases },
      { label: 'Noticias', to: ROUTES.news },
      { label: 'Anuncios', to: ROUTES.announcements },
      { label: 'Eventos', to: ROUTES.events },
    ],
  },
  {
    title: 'Comunidad',
    links: [
      { label: 'Debates', to: ROUTES.debates },
      { label: 'Sugerencias', to: ROUTES.suggestions },
      { label: 'Reportar un problema', to: ROUTES.report },
      { label: 'Reglas comunitarias', to: ROUTES.rules },
    ],
  },
  {
    title: 'Academia Némesis',
    links: [
      { label: 'Centro de ayuda', to: ROUTES.help },
      { label: 'Tutoriales', to: ROUTES.tutorials },
      { label: 'Documentación', to: ROUTES.documentation },
      { label: 'Preguntas frecuentes', to: ROUTES.faq },
    ],
  },
  {
    title: 'Sistema',
    links: [
      { label: 'Estado del servicio', to: ROUTES.status },
      { label: 'Crear cuenta', to: ROUTES.register },
      { label: 'Iniciar sesión', to: ROUTES.login },
    ],
  },
] as const;

const DESCRIPTIONS: ReadonlyArray<readonly [string, string]> = [
  [
    '/',
    'Portal oficial de NÉMESIS CUBA: simulador de vida persistente inspirado en la Cuba contemporánea. Mundo, comunidad y academia del jugador.',
  ],
  [
    ROUTES.gameInfo,
    'Cómo se vive dentro de NÉMESIS CUBA: personaje, necesidades, trabajo, economía ficticia, vivienda, transporte y evolución del mundo.',
  ],
  [
    ROUTES.world,
    'Provincias, municipios y territorios de Cuba con su estado de desarrollo. Catálogo administrativo sin límites geográficos inventados.',
  ],
  [
    ROUTES.releases,
    'Versiones, mejoras, correcciones y problemas conocidos del desarrollo de NÉMESIS CUBA.',
  ],
  [
    ROUTES.news,
    'Noticias y reportajes del equipo de NÉMESIS CUBA sobre el mundo, la comunidad y el desarrollo del juego.',
  ],
  [
    ROUTES.announcements,
    'Comunicados oficiales, avisos de mantenimiento y cambios de servicio de NÉMESIS CUBA.',
  ],
  [
    ROUTES.events,
    'Calendario de eventos de NÉMESIS CUBA: próximos, activos y finalizados, con territorio y requisitos.',
  ],
  [ROUTES.community, 'Comunidad de NÉMESIS CUBA: debates, sugerencias y canales de participación.'],
  [
    ROUTES.debates,
    'Debates públicos de la comunidad de NÉMESIS CUBA sobre el juego, el mundo y la economía ficticia.',
  ],
  [
    ROUTES.report,
    'Reporta errores, fallos de acceso o problemas de seguridad. Los reportes son privados y reciben seguimiento.',
  ],
  [
    ROUTES.suggestions,
    'Propón mejoras para NÉMESIS CUBA y consulta el estado de las sugerencias públicas.',
  ],
  [
    ROUTES.status,
    'Estado real del servicio: API, base de datos, migraciones y componentes del mundo.',
  ],
  [
    ROUTES.help,
    'Centro de ayuda de NÉMESIS CUBA: guías, solución de problemas, privacidad y contacto.',
  ],
  [
    ROUTES.tutorials,
    'Tutoriales paso a paso para crear tu cuenta, configurar tu personaje y entrar al mundo.',
  ],
  [
    ROUTES.documentation,
    'Manuales de las funciones reales de NÉMESIS CUBA, con requisitos, costes y errores frecuentes.',
  ],
  [
    ROUTES.faq,
    'Preguntas frecuentes sobre cuentas, personajes, mundo, economía ficticia y comunidad.',
  ],
  [ROUTES.rules, 'Reglas comunitarias, moderación y normas de convivencia de NÉMESIS CUBA.'],
  [ROUTES.login, 'Entra en NÉMESIS CUBA con tu usuario o correo.'],
  [ROUTES.register, 'Crea una cuenta en NÉMESIS CUBA con usuario, correo y contraseña.'],
  [
    ROUTES.onboarding,
    'Configura el nombre, la apariencia y el territorio de origen de tu personaje.',
  ],
];

export function descriptionFor(pathname: string): string {
  const exact = DESCRIPTIONS.find(([path]) => path === pathname);
  if (exact !== undefined) return exact[1];
  if (pathname.startsWith('/noticias/')) return 'Noticia publicada por el equipo de NÉMESIS CUBA.';
  if (pathname.startsWith('/anuncios/')) return 'Comunicado oficial de NÉMESIS CUBA.';
  if (pathname.startsWith('/eventos/')) return 'Ficha de un evento de NÉMESIS CUBA.';
  if (pathname.startsWith('/comunidad/debates/'))
    return 'Debate público de la comunidad de NÉMESIS CUBA.';
  return 'NÉMESIS CUBA: simulador de vida persistente inspirado en la Cuba contemporánea.';
}

/** Título por ruta, aplicado en el documento sin cargar metadatos externos. */
export function titleFor(pathname: string): string {
  const entries: ReadonlyArray<readonly [string, string]> = [
    ['/', 'Inicio'],
    [ROUTES.gameInfo, 'El juego'],
    [ROUTES.world, 'Mundo y territorios'],
    [ROUTES.releases, 'Novedades'],
    [ROUTES.news, 'Noticias'],
    [ROUTES.announcements, 'Anuncios oficiales'],
    [ROUTES.announcement, 'Anuncio'],
    [ROUTES.events, 'Eventos'],
    [ROUTES.event, 'Evento'],
    [ROUTES.community, 'Comunidad'],
    [ROUTES.debates, 'Debates'],
    [ROUTES.report, 'Reportar un problema'],
    [ROUTES.suggestions, 'Sugerencias'],
    [ROUTES.status, 'Estado del servicio'],
    [ROUTES.help, 'Centro de ayuda'],
    [ROUTES.tutorials, 'Tutoriales'],
    [ROUTES.documentation, 'Documentación'],
    [ROUTES.faq, 'Preguntas frecuentes'],
    [ROUTES.rules, 'Reglas comunitarias'],
    [ROUTES.login, 'Entrar'],
    [ROUTES.register, 'Crear cuenta'],
    [ROUTES.verify, 'Verificar correo'],
    [ROUTES.forgot, 'Recuperar contraseña'],
    [ROUTES.reset, 'Restablecer contraseña'],
    [ROUTES.onboarding, 'Crear personaje'],
    [ROUTES.play, 'Jugar'],
    [ROUTES.character, 'Mi personaje'],
    [ROUTES.admin, 'Administración'],
  ];
  const exact = entries.find(([path]) => path === pathname);
  if (exact !== undefined) return `${exact[1]} · NÉMESIS CUBA`;
  if (pathname.startsWith('/noticias/')) return 'Noticia · NÉMESIS CUBA';
  if (pathname.startsWith('/anuncios/')) return 'Anuncio · NÉMESIS CUBA';
  if (pathname.startsWith('/comunidad/debates/')) return 'Debate · NÉMESIS CUBA';
  if (pathname.startsWith('/eventos/')) return 'Evento · NÉMESIS CUBA';
  return 'NÉMESIS CUBA';
}
