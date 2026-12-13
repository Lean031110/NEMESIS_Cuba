/**
 * Comunicados oficiales.
 *
 * No son noticias editoriales: informan de servicios, mantenimiento, seguridad
 * o cambios administrativos. Cada anuncio declara vigencia y prioridad.
 */

export type AnnouncementPriority = 'alta' | 'media' | 'baja';

export interface Announcement {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly body: readonly string[];
  readonly category: 'servicio' | 'mantenimiento' | 'seguridad' | 'administracion' | 'alcance';
  readonly priority: AnnouncementPriority;
  readonly publishedAt: string;
  readonly validUntil: string | null;
  readonly status: 'vigente' | 'historico';
}

export const ANNOUNCEMENTS: readonly Announcement[] = [
  {
    id: 'correo-de-produccion',
    title: 'El registro público depende del correo configurado',
    summary:
      'Si el despliegue no tiene un transporte SMTP, el registro y la recuperación responden que el correo no está disponible. No se crea una cuenta que no pueda verificarse.',
    body: [
      'La verificación por correo es obligatoria para entrar. En desarrollo se usa un capturador de mensajes; en producción se exige un servidor SMTP configurado por el propietario del despliegue.',
      'Cuando el transporte está deshabilitado, la API responde con el error email_unavailable y no descarta el mensaje en silencio. El portal muestra ese estado de forma explícita.',
      'Esta nota se actualizará cuando el correo de producción esté verificado de extremo a extremo.',
    ],
    category: 'servicio',
    priority: 'alta',
    publishedAt: '2026-12-10',
    validUntil: null,
    status: 'vigente',
  },
  {
    id: 'zona-de-prueba',
    title: 'La zona de prueba no es el mapa de Cuba',
    summary:
      'El mundo jugable actual es un barrio ficticio. El catálogo territorial es administrativo y no contiene geometría ni límites.',
    body: [
      'El barrio «Primer Encuentro» existe para validar movimiento autoritativo, estado del jugador y persistencia. Su geometría no representa ningún lugar real de Cuba.',
      'El catálogo territorial reúne 184 registros administrativos validados contra la referencia de la ONEI. Estar registrado no significa ser jugable.',
      'No se publicarán límites geográficos ni ciudades jugables hasta que exista una fuente gráfica verificada.',
    ],
    category: 'alcance',
    priority: 'media',
    publishedAt: '2026-12-10',
    validUntil: null,
    status: 'vigente',
  },
  {
    id: 'un-personaje-por-cuenta',
    title: 'Un personaje por cuenta en esta fase',
    summary:
      'El registro crea un personaje inicial. La configuración inicial lo completa; no se pueden crear personajes adicionales.',
    body: [
      'El modelo de identidad impone una restricción única por cuenta. La pantalla «Crear personaje» configura el personaje existente, no crea otro.',
      'Después de la primera confirmación, el nombre visible, la apariencia y el origen quedan bloqueados. Un cambio futuro requerirá un contrato específico y una decisión de producto.',
    ],
    category: 'administracion',
    priority: 'media',
    publishedAt: '2026-12-10',
    validUntil: null,
    status: 'vigente',
  },
  {
    id: 'moderacion-y-reportes',
    title: 'Cómo se moderan los contenidos',
    summary:
      'Los debates son públicos con reglas automáticas y moderación posterior. Las sugerencias solo se publican con consentimiento. Los reportes son privados.',
    body: [
      'Los debates se publican tras validar longitud, categoría, número de enlaces y límites de frecuencia. La moderación puede ocultar, bloquear o fijar un debate.',
      'Las sugerencias nacen privadas. Solo aparecen en el listado público si el autor marca el consentimiento explícito.',
      'Los reportes nunca se publican. Reciben un código de seguimiento opaco y solo el equipo autorizado puede cambiar su estado.',
    ],
    category: 'seguridad',
    priority: 'media',
    publishedAt: '2026-12-10',
    validUntil: null,
    status: 'vigente',
  },
];

export function activeAnnouncements(): readonly Announcement[] {
  return ANNOUNCEMENTS.filter((announcement) => announcement.status === 'vigente');
}

export function announcementById(id: string): Announcement | null {
  return ANNOUNCEMENTS.find((announcement) => announcement.id === id) ?? null;
}
