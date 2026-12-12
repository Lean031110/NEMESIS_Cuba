/**
 * Noticias editoriales.
 *
 * Fuente: entregas reales del repositorio. Cada noticia declara su origen para
 * que pueda contrastarse; no hay contenido de demostración en producción.
 */

export interface NewsArticle {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly category: 'producto' | 'desarrollo' | 'comunidad';
  readonly publishedAt: string;
  readonly author: string;
  readonly source: string;
  readonly readingMinutes: number;
  readonly body: readonly string[];
}

export const NEWS: readonly NewsArticle[] = [
  {
    slug: 'el-portal-publico-abre-sus-puertas',
    title: 'El portal público abre sus puertas',
    summary:
      'NÉMESIS CUBA estrena portada, mundo, novedades, comunidad y Academia Némesis. El juego sigue cargándose solo después de entrar.',
    category: 'producto',
    publishedAt: '2026-12-10',
    author: 'Equipo NÉMESIS CUBA',
    source: 'Esta entrega · apps/web/src/public',
    readingMinutes: 4,
    body: [
      'Hasta ahora, la web de NÉMESIS CUBA era una pantalla de acceso con un mundo de prueba detrás. A partir de hoy el portal público es la puerta de entrada oficial: explica qué es el proyecto, qué puede hacer un jugador y qué está todavía en desarrollo.',
      'La portada no carga el motor del juego. Phaser, los atlas de sprites y las conexiones del mundo se descargan únicamente cuando el jugador entra a jugar. El portal es ligero a propósito: se puede leer desde un móvil modesto y con una conexión lenta.',
      'También estrena la Academia Némesis: centro de ayuda, tutoriales por capítulos, manuales de las funciones reales, preguntas frecuentes y reglas comunitarias. La documentación distingue lo disponible de lo planificado.',
      'El siguiente paso es ampliar la experiencia jugable y conectar el correo de producción, sin el cual el registro público no puede completar la verificación.',
    ],
  },
  {
    slug: 'tu-personaje-ya-tiene-perfil-e-inventario',
    title: 'Tu personaje ya tiene perfil e inventario',
    summary:
      'El perfil público permite decidir qué se muestra y el inventario refleja las unidades que el servidor reconoce.',
    category: 'desarrollo',
    publishedAt: '2026-12-09',
    author: 'Equipo de frontend',
    source: 'Rama feature/frontend-progressive-development · docs/frontend/PROGRESS.md',
    readingMinutes: 3,
    body: [
      'La pantalla «Mi personaje» incorpora dos pestañas accesibles: perfil e inventario. El perfil se edita con versión optimista: si otra sesión guardó cambios antes, el servidor responde con un conflicto explícito en lugar de sobrescribir.',
      'Cada campo del perfil tiene su propio control de visibilidad. El correo de la cuenta, el nombre legal y el teléfono nunca forman parte del perfil público; si existen, viven en una tabla privada separada.',
      'El inventario es de solo lectura en esta fase. Muestra nombre, categoría, unidad y cantidad de cada producto, con estados de carga, error y vacío. Las operaciones de compra o transferencia tendrán su propio flujo de confirmación cuando exista un historial de movimientos.',
      'La validación de las respuestas se hace en tiempo de ejecución: si el servidor devuelve una forma inesperada, la interfaz muestra un error controlado en lugar de datos inventados.',
    ],
  },
  {
    slug: 'el-mundo-recuerda-como-funciona-la-identidad',
    title: 'El mundo recuerda: así funciona la identidad de jugador',
    summary:
      'Cuenta y personaje son entidades distintas. El servidor decide quién eres en el mundo y nunca acepta un identificador enviado por el cliente.',
    category: 'desarrollo',
    publishedAt: '2026-12-08',
    author: 'Equipo de plataforma',
    source: 'docs/architecture/73_PLAYER_SESSION_IDENTITY.md',
    readingMinutes: 5,
    body: [
      'En NÉMESIS CUBA la cuenta guarda las credenciales y el personaje es la identidad dentro del mundo. El servidor deriva el identificador del personaje de la sesión autenticada; ningún endpoint público acepta un identificador de personaje enviado por el navegador.',
      'La sesión viaja en una cookie HttpOnly con el prefijo __Host-. JavaScript nunca ve el token. Las mutaciones exigen un token CSRF y comprobación de origen. Los tokens de verificación y recuperación son de un solo uso, con expiración y guardados como hash.',
      'Las contraseñas se almacenan con Argon2id y parámetros recomendados por OWASP. El inicio de sesión verifica contra un hash de relleno cuando la cuenta no existe, para no revelar por tiempo si un usuario está registrado.',
      'El registro crea un personaje inicial con el nombre de usuario. La configuración inicial permite ajustar el nombre visible, la apariencia y la provincia de origen una sola vez; después queda bloqueada para evitar cambios silenciosos.',
    ],
  },
];

export const NEWS_CATEGORIES = ['producto', 'desarrollo', 'comunidad'] as const;

export function newsBySlug(slug: string): NewsArticle | null {
  return NEWS.find((article) => article.slug === slug) ?? null;
}

export function relatedNews(slug: string, limit = 2): readonly NewsArticle[] {
  const article = newsBySlug(slug);
  if (article === null) return [];
  return NEWS.filter((entry) => entry.slug !== slug)
    .sort((a, b) => {
      const sameA = a.category === article.category ? 0 : 1;
      const sameB = b.category === article.category ? 0 : 1;
      return sameA - sameB || b.publishedAt.localeCompare(a.publishedAt);
    })
    .slice(0, limit);
}
