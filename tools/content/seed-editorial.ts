/**
 * Siembra idempotente del CMS editorial con el contenido verificado del
 * repositorio. No inventa entradas ni sobrescribe cambios editoriales.
 *
 * Uso:
 *   DATABASE_URL=postgres://... npm run content:seed
 */
import { createPgPool } from '@nemesis/runtime';
import { EditorialStore } from '../../services/api/dist/editorial.js';
import type { EditorialInput, EditorialKind } from '../../services/api/dist/editorial.js';
import { NEWS } from '../../apps/web/src/content/news.ts';
import { ANNOUNCEMENTS } from '../../apps/web/src/content/announcements.ts';
import { RELEASES } from '../../apps/web/src/content/releases.ts';

const DATABASE_URL = process.env['DATABASE_URL'];
if (DATABASE_URL === undefined || DATABASE_URL === '') {
  console.error('Falta DATABASE_URL.');
  process.exitCode = 1;
  throw new Error('DATABASE_URL requerida');
}

const pool = createPgPool({
  connectionString: DATABASE_URL,
  maxConnections: 2,
  applicationName: 'nemesis-content-seed',
});
const editorial = new EditorialStore(pool);
const actor = { id: 'seed-editorial', username: 'seed', role: 'superadmin' as const };

const NEWS_CATEGORY: Record<string, string> = {
  producto: 'anuncio',
  desarrollo: 'desarrollo',
  comunidad: 'comunidad',
};

const ANNOUNCEMENT_CATEGORY: Record<string, string> = {
  servicio: 'servicio',
  mantenimiento: 'mantenimiento',
  seguridad: 'seguridad',
  administracion: 'cuenta',
  alcance: 'general',
};

const ANNOUNCEMENT_PRIORITY: Record<string, string> = {
  alta: 'critical',
  media: 'important',
  baja: 'normal',
};

async function exists(kind: EditorialKind, slug: string): Promise<boolean> {
  const result = await pool.query('SELECT 1 FROM editorial_entry WHERE kind = $1 AND slug = $2', [
    kind,
    slug,
  ]);
  return result.rowCount !== null && result.rowCount > 0;
}

async function seed(
  kind: EditorialKind,
  slug: string,
  input: Omit<EditorialInput, 'slug'>,
): Promise<boolean> {
  if (await exists(kind, slug)) return false;
  await editorial.create(actor, kind, { ...input, slug });
  return true;
}

let created = 0;
try {
  for (const [index, article] of NEWS.entries()) {
    const inserted = await seed('news', article.slug, {
      title: article.title,
      summary: article.summary,
      bodyMarkdown: article.body.join('\n\n'),
      category: NEWS_CATEGORY[article.category] ?? 'anuncio',
      tags: [article.category],
      coverImageUrl: null,
      author: article.author,
      status: 'published',
      publishedAt: `${article.publishedAt}T12:00:00.000Z`,
      metadata: {
        featured: index === 0,
        readingMinutes: article.readingMinutes,
        source: article.source,
      },
    });
    if (inserted) created += 1;
  }

  for (const announcement of ANNOUNCEMENTS) {
    const inserted = await seed('announcement', announcement.id, {
      title: announcement.title,
      summary: announcement.summary,
      bodyMarkdown: announcement.body.join('\n\n'),
      category: ANNOUNCEMENT_CATEGORY[announcement.category] ?? 'general',
      tags: [announcement.category, announcement.priority],
      coverImageUrl: null,
      author: 'Equipo NÉMESIS CUBA',
      status: 'published',
      publishedAt: `${announcement.publishedAt}T12:00:00.000Z`,
      metadata: {
        priority: ANNOUNCEMENT_PRIORITY[announcement.priority] ?? 'normal',
        audience: 'all',
        expiresAt:
          announcement.validUntil === null ? null : `${announcement.validUntil}T23:59:59.000Z`,
      },
    });
    if (inserted) created += 1;
  }

  for (const release of RELEASES) {
    const slug = `version-${release.version.replace(/\./g, '-')}`;
    const inserted = await seed('release', slug, {
      title: release.title,
      summary: release.summary,
      bodyMarkdown: release.summary,
      category: 'version',
      tags: ['novedades'],
      coverImageUrl: null,
      author: 'Equipo NÉMESIS CUBA',
      status: 'published',
      publishedAt: `${release.date}T12:00:00.000Z`,
      metadata: {
        version: release.version,
        features: release.changes,
        fixes: release.fixes,
        known: release.pending,
        source: release.source,
      },
    });
    if (inserted) created += 1;
  }

  console.log(`Contenido editorial: ${created} entradas nuevas; el resto ya existía.`);
} finally {
  await pool.end();
}
