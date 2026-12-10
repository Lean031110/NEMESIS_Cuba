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
  if (pathname.startsWith('/comunidad/debates/')) return 'Debate · NÉMESIS CUBA';
  if (pathname.startsWith('/eventos/')) return 'Evento · NÉMESIS CUBA';
  return 'NÉMESIS CUBA';
}
