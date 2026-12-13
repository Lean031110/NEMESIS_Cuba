/**
 * Notas de versión del repositorio.
 *
 * Cada entrada se apoya en una entrega real y cita su fuente. No se inventan
 * versiones ni fechas: si una función no está verificada, aparece en
 * `pending`, no en `changes`.
 */

export interface Release {
  readonly version: string;
  readonly date: string;
  readonly title: string;
  readonly summary: string;
  readonly changes: readonly string[];
  readonly fixes: readonly string[];
  readonly pending: readonly string[];
  readonly source: string;
}

export const RELEASES: readonly Release[] = [
  {
    version: '0.1.0',
    date: '2026-12-08',
    title: 'Fundación ejecutable',
    summary:
      'Base verificable: API Fastify, migraciones de PostgreSQL, ledger endurecido y economía con contabilidad de doble entrada.',
    changes: [
      'API HTTP con comprobaciones de salud y preparación separadas.',
      'Migraciones versionadas con checksum y ejecución transaccional.',
      'Ledger de doble entrada, CADECA, mercado estatal y transferencias.',
      'Herramientas de laboratorio para ejecutar las pruebas con PostgreSQL real.',
    ],
    fixes: ['Recompensas, siesta y políticas endurecidas contra dobles aplicaciones.'],
    pending: [
      'Superficie de juego para operar la economía desde el navegador.',
      'Historial de movimientos del jugador.',
    ],
    source: 'PR #23 · docs/architecture/FRONTEND_CONTRACT.md',
  },
  {
    version: '0.2.0',
    date: '2026-12-08',
    title: 'Vida, NPC, misiones y red social',
    summary:
      'El núcleo lúdico incorpora vida, reloj del mundo, inventario, NPC, misiones, perfiles, amistad bilateral y chat con moderación.',
    changes: [
      'Energía, hambre, ánimo y siesta con reloj de Cuba.',
      'Inventario persistente por personaje y mundo.',
      'Misiones con recompensas idempotentes y registro de eventos.',
      'Perfiles públicos con visibilidad por campo, bloqueo y visitas.',
      'Chat multinivel con moderación y WebSocket.',
    ],
    fixes: ['Integridad de amistad bilateral y recuperación del kernel.'],
    pending: [
      'Teléfono y notificaciones en la interfaz.',
      'Experiencia de dos jugadores en el navegador.',
    ],
    source: 'PR #25, #31, #33, #34 · docs/status',
  },
  {
    version: '0.3.0',
    date: '2026-12-09',
    title: 'Identidad, HUD real y Mi personaje',
    summary:
      'El frontend deja de ser un formulario: sistema de diseño, capa HTTP única, HUD con datos reales, perfil e inventario.',
    changes: [
      'Tokens y primitivas visuales reutilizables.',
      'Cliente HTTP compartido con CSRF, cancelación y validación de respuestas.',
      'Phaser fuera del bundle inicial mediante carga diferida.',
      'Perfil editable con versión optimista e inventario de solo lectura.',
      'Navegación Mundo / Mi personaje y estados de carga, error y vacío.',
    ],
    fixes: ['Correo largo que desbordaba a 360 px.'],
    pending: ['Router con URLs profundas.', 'Auditoría axe y revisión con lector de pantalla.'],
    source: 'Rama feature/frontend-progressive-development · docs/frontend/PROGRESS.md',
  },
  {
    version: '0.4.0',
    date: '2026-12-10',
    title: 'Portal público y configuración inicial',
    summary:
      'El portal pasa a ser la puerta de entrada: rutas estables, Academia Némesis, comunidad, estado del servicio y creación del personaje con persistencia territorial.',
    changes: [
      'Router propio con URLs directas, recarga sin error y página 404.',
      'Portada, El juego, Mundo, Novedades, Noticias, Anuncios, Eventos, Comunidad, Estado, Ayuda, Tutoriales, Documentación, FAQ y Reglas.',
      'Catálogo territorial compartido por API y web con validación de origen.',
      'Configuración inicial del personaje: nombre, apariencia y origen persistidos.',
      'Debates públicos con respuestas y reacciones; sugerencias con consentimiento; reportes privados con código de seguimiento.',
      'Estado del servicio y estadísticas agregadas calculados en el servidor.',
    ],
    fixes: [
      'Los enlaces de verificación y recuperación ya no dependen de una única pantalla.',
      'El portal no descarga Phaser ni abre WebSocket antes de entrar al juego.',
    ],
    pending: [
      'Correo SMTP de producción: sin él, el registro público responde 503 email_unavailable.',
      'Mapa nacional con geometría verificada.',
      'Panel de administración con RBAC y MFA.',
    ],
    source: 'Esta entrega · docs/frontend/PROGRESS.md',
  },
];

export function releaseByVersion(version: string): Release | null {
  return RELEASES.find((release) => release.version === version) ?? null;
}
