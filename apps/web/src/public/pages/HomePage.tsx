import { useCallback, type JSX } from 'react';
import { useApi } from '../../api/useApi';
import { publicApi, type EditorialEntry } from '../../api/publicApi';
import { ActionLink } from '../../app/components/ActionLink';
import { Link } from '../../app/router';
import { ROUTES } from '../../app/routes';
import { EVENTS_POLICY } from '../../content/events';
import { HELP_CATEGORIES, FAQ, TUTORIALS } from '../../content/help';
import { FEATURES, HOME_SECTIONS, HOW_TO_PLAY, PROJECT } from '../../content/site';
import { useSession } from '../../session/SessionProvider';
import { Badge, Card, Meter } from '../../ui';
import {
  ActionPair,
  Callout,
  EmptyBlock,
  ErrorBlock,
  formatContentDate,
  formatTimestamp,
  LoadingBlock,
  Section,
  StateBadge,
} from '../components/content';

function statusTone(status: string): 'success' | 'warning' | 'danger' | 'info' {
  switch (status) {
    case 'operational':
      return 'success';
    case 'degraded':
    case 'maintenance':
      return 'warning';
    case 'unavailable':
    case 'incident':
      return 'danger';
    default:
      return 'info';
  }
}

const STATUS_LABEL: Record<string, string> = {
  operational: 'Operativo',
  degraded: 'Degradado',
  maintenance: 'Mantenimiento',
  incident: 'Incidente',
  unavailable: 'No disponible',
};

function metadataString(entry: EditorialEntry, key: string): string | null {
  const value = entry.metadata[key];
  return typeof value === 'string' ? value : null;
}

function releaseVersion(entry: EditorialEntry): string {
  return metadataString(entry, 'version') ?? entry.slug;
}

const PRIORITY_LABEL: Record<string, string> = {
  critical: 'Crítico',
  important: 'Importante',
  normal: 'Informativo',
};

function priorityTone(priority: string | null): 'danger' | 'warning' | 'info' {
  if (priority === 'critical') return 'danger';
  if (priority === 'important') return 'warning';
  return 'info';
}

function isUpcoming(entry: EditorialEntry, now: number): boolean {
  const start = metadataString(entry, 'startsAt');
  if (start === null) return false;
  const parsed = Date.parse(start);
  return Number.isFinite(parsed) && parsed > now;
}

function isActiveAnnouncement(entry: EditorialEntry, now: number): boolean {
  const expires = metadataString(entry, 'expiresAt');
  if (expires === null) return true;
  const parsed = Date.parse(expires);
  return !Number.isFinite(parsed) || parsed > now;
}

export function HomePage(): JSX.Element {
  const { session } = useSession();
  const statusLoad = useCallback((signal: AbortSignal) => publicApi.status(signal), []);
  const statsLoad = useCallback((signal: AbortSignal) => publicApi.stats(signal), []);
  const debatesLoad = useCallback(
    (signal: AbortSignal) => publicApi.debates({ sort: 'active', pageSize: 3 }, signal),
    [],
  );
  const newsLoad = useCallback(
    (signal: AbortSignal) => publicApi.editorial('news', { page: 1, pageSize: 2 }, signal),
    [],
  );
  const announcementsLoad = useCallback(
    (signal: AbortSignal) => publicApi.editorial('announcement', { page: 1, pageSize: 6 }, signal),
    [],
  );
  const releasesLoad = useCallback(
    (signal: AbortSignal) => publicApi.editorial('release', { page: 1, pageSize: 1 }, signal),
    [],
  );
  const eventsLoad = useCallback(
    (signal: AbortSignal) => publicApi.editorial('event', { page: 1, pageSize: 12 }, signal),
    [],
  );
  const status = useApi(statusLoad, []);
  const stats = useApi(statsLoad, []);
  const debates = useApi(debatesLoad, []);
  const news = useApi(newsLoad, []);
  const announcementsFeed = useApi(announcementsLoad, []);
  const releases = useApi(releasesLoad, []);
  const events = useApi(eventsLoad, []);

  const latestRelease =
    releases.state.status === 'ready' ? releases.state.data.items[0] : undefined;
  const featuredNews = news.state.status === 'ready' ? news.state.data.items : [];
  const announcements =
    announcementsFeed.state.status === 'ready'
      ? announcementsFeed.state.data.items
          .filter((entry) => isActiveAnnouncement(entry, Date.now()))
          .slice(0, 2)
      : [];
  const upcomingEvents =
    events.state.status === 'ready'
      ? events.state.data.items.filter((entry) => isUpcoming(entry, Date.now())).slice(0, 3)
      : [];
  const authenticated = session !== null && session !== undefined;

  return (
    <div className="portal-page">
      <section className="home-hero">
        <div className="home-hero__copy">
          <div className="home-hero__status">
            <Badge tone="warning">{PROJECT.phase}</Badge>
            <span>{PROJECT.phaseDetail}</span>
          </div>
          <h1 className="home-hero__title">{PROJECT.tagline}</h1>
          <p className="home-hero__lead">{PROJECT.description}</p>
          <ActionPair
            primary={
              authenticated
                ? { to: ROUTES.play, label: 'Entrar al mundo' }
                : { to: ROUTES.register, label: 'Crear personaje' }
            }
            secondary={{ to: ROUTES.world, label: 'Conocer el mundo' }}
          />
          <p className="home-hero__note">
            {PROJECT.fictionalEconomy} {PROJECT.oneCharacterPerAccount}
          </p>
          <p className="home-hero__login">
            ¿Ya tienes cuenta? <Link to={ROUTES.login}>Inicia sesión</Link>.
          </p>
        </div>

        <figure className="home-hero__art">
          <div className="pixel-barrio" aria-hidden="true">
            <span className="pixel-barrio__sky" />
            <span className="pixel-barrio__sun" />
            <span className="pixel-barrio__block pixel-barrio__block--a" />
            <span className="pixel-barrio__block pixel-barrio__block--b" />
            <span className="pixel-barrio__block pixel-barrio__block--c" />
            <span className="pixel-barrio__ground" />
            <span className="pixel-barrio__person" />
          </div>
          <figcaption>
            Ilustración conceptual del barrio de prueba. No es una captura de gameplay ni representa
            un lugar real de Cuba.
          </figcaption>
        </figure>
      </section>

      <Section
        id="que-es"
        eyebrow="Presentación"
        title="Un mundo que recuerda"
        description="NÉMESIS CUBA no es una colección de pantallas: es un mundo persistente donde las decisiones dejan rastro. El servidor conserva tu posición, tu energía, tu inventario y tus relaciones."
        actions={<ActionLink to={ROUTES.gameInfo}>El juego en detalle</ActionLink>}
      >
        <div className="home-intro-grid">
          <Card>
            <h3>Qué encontrarás</h3>
            <p>
              Una Cuba contemporánea representada como ficción, con barrios, trabajos, servicios,
              economía ficticia y vida social. La dirección artística es «Costumbrismo Pixel
              Caribeño».
            </p>
          </Card>
          <Card>
            <h3>Qué no es</h3>
            <p>
              No es un mapa turístico, ni una representación oficial, ni un servicio con dinero
              real. Tampoco promete funciones que todavía no existen: cada sistema declara su
              estado.
            </p>
          </Card>
          <Card>
            <h3>Qué está disponible</h3>
            <p>
              Identidad, movimiento autoritativo en una zona de prueba, estado del jugador, perfil,
              inventario, comunidad y este portal. El resto se muestra como planificado.
            </p>
          </Card>
        </div>
      </Section>

      <Section
        id="como-funciona"
        eyebrow="Cómo funciona"
        title="De la cuenta al barrio en cuatro pasos"
        tone="sunken"
      >
        <ol className="step-grid">
          {HOW_TO_PLAY.map((step) => (
            <li className="step-card" key={step.step}>
              <span className="step-card__number" aria-hidden="true">
                {step.step}
              </span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section
        id="mundo"
        eyebrow="Explora el mundo"
        title="Cuba, provincia a provincia"
        description="El catálogo administrativo reúne 184 registros. Estar registrado no significa ser jugable: la disponibilidad se declara por escena y hoy solo existe una zona de prueba."
        actions={<ActionLink to={ROUTES.world}>Abrir el explorador</ActionLink>}
      >
        <div className="summary-grid">
          {HOME_SECTIONS.map((section) => (
            <Card key={section.id} className="summary-card">
              <p className="summary-card__eyebrow">{section.eyebrow}</p>
              <h3>{section.title}</h3>
              <p>{section.text}</p>
              <Link to={section.to}>{section.linkLabel} →</Link>
            </Card>
          ))}
        </div>
      </Section>

      <Section
        id="sistemas"
        eyebrow="Vida, trabajo y economía"
        title="Sistemas con estado explícito"
        description="La interfaz distingue lo disponible de lo planificado. No hay botones que simulen funciones inexistentes."
        actions={<ActionLink to={ROUTES.gameInfo}>Ver todos los sistemas</ActionLink>}
      >
        <ul className="feature-grid">
          {FEATURES.slice(0, 6).map((feature) => (
            <li className="feature-card" key={feature.id}>
              <div className="feature-card__head">
                <h3>{feature.title}</h3>
                <StateBadge state={feature.state} />
              </div>
              <p>{feature.summary}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        id="comunidad"
        eyebrow="Comunidad y vida social"
        title="La calle también opina"
        description="Debates públicos, sugerencias con consentimiento y reportes privados. Leer es libre; publicar requiere una cuenta verificada."
        actions={<ActionLink to={ROUTES.community}>Entrar a la comunidad</ActionLink>}
        tone="sunken"
      >
        {debates.state.status === 'loading' && <LoadingBlock label="Cargando debates recientes…" />}
        {debates.state.status === 'error' && (
          <ErrorBlock failure={debates.state.failure} onRetry={debates.reload} />
        )}
        {debates.state.status === 'ready' &&
          (debates.state.data.items.length === 0 ? (
            <EmptyBlock
              title="Todavía no hay debates publicados"
              text="El primer debate lo puede abrir cualquier jugador con sesión. Los debates son públicos después de pasar las reglas de publicación."
              action={<ActionLink to={ROUTES.debates}>Ir a debates</ActionLink>}
            />
          ) : (
            <ul className="debate-list">
              {debates.state.data.items.map((debate) => (
                <li key={debate.slug} className="debate-row">
                  <div>
                    <h3>
                      <Link to={`/comunidad/debates/${debate.slug}`}>{debate.title}</Link>
                    </h3>
                    <p>{debate.excerpt}</p>
                  </div>
                  <div className="debate-row__meta">
                    <Badge tone="info">{debate.category}</Badge>
                    <span>
                      {debate.replyCount} respuestas · {debate.reactionCount} apoyos
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ))}
      </Section>

      <Section
        id="novedades"
        eyebrow="Últimas novedades"
        title="Lo que acaba de cambiar"
        actions={<ActionLink to={ROUTES.releases}>Historial de versiones</ActionLink>}
      >
        <div className="two-column">
          <div className="stack">
            {releases.state.status === 'loading' && (
              <LoadingBlock label="Cargando la última versión…" />
            )}
            {releases.state.status === 'error' && (
              <ErrorBlock failure={releases.state.failure} onRetry={releases.reload} />
            )}
            {releases.state.status === 'ready' &&
              (latestRelease === undefined ? (
                <EmptyBlock
                  title="Sin notas de versión publicadas"
                  text="El historial aparecerá aquí cuando se publique la primera entrega."
                  action={<ActionLink to={ROUTES.releases}>Ver historial de versiones</ActionLink>}
                />
              ) : (
                <Card className="release-highlight">
                  <p className="summary-card__eyebrow">Versión {releaseVersion(latestRelease)}</p>
                  <h3>{latestRelease.title}</h3>
                  <p>{latestRelease.summary}</p>
                  <p className="muted">
                    {formatContentDate(latestRelease.publishedAt ?? latestRelease.createdAt)}
                  </p>
                  <Link to={ROUTES.releases}>Ver historial de versiones →</Link>
                </Card>
              ))}
          </div>
          <div className="stack">
            <p>
              <Link to={ROUTES.news}>Ver todas las noticias →</Link>
            </p>
            {news.state.status === 'loading' && <LoadingBlock label="Cargando noticias…" />}
            {news.state.status === 'error' && (
              <ErrorBlock failure={news.state.failure} onRetry={news.reload} />
            )}
            {news.state.status === 'ready' &&
              (featuredNews.length === 0 ? (
                <EmptyBlock
                  title="Sin noticias publicadas"
                  text="Las noticias editoriales aparecerán aquí."
                />
              ) : (
                featuredNews.map((article) => (
                  <Card key={article.slug}>
                    <p className="summary-card__eyebrow">{article.category}</p>
                    <h3>
                      <Link to={`/noticias/${article.slug}`}>{article.title}</Link>
                    </h3>
                    <p>{article.summary}</p>
                    <p className="muted">
                      {formatContentDate(article.publishedAt ?? article.createdAt)}
                    </p>
                  </Card>
                ))
              ))}
          </div>
        </div>
      </Section>

      <Section
        id="anuncios"
        eyebrow="Anuncios importantes"
        title="Comunicados oficiales"
        actions={<ActionLink to={ROUTES.announcements}>Todos los anuncios</ActionLink>}
        tone="sunken"
      >
        {announcementsFeed.state.status === 'loading' && (
          <LoadingBlock label="Cargando anuncios…" />
        )}
        {announcementsFeed.state.status === 'error' && (
          <ErrorBlock
            failure={announcementsFeed.state.failure}
            onRetry={announcementsFeed.reload}
          />
        )}
        {announcementsFeed.state.status === 'ready' &&
          (announcements.length === 0 ? (
            <EmptyBlock
              title="Sin anuncios vigentes"
              text="Los comunicados oficiales publicados aparecerán aquí."
            />
          ) : (
            <div className="two-column">
              {announcements.map((announcement) => {
                const priority = metadataString(announcement, 'priority');
                return (
                  <Card key={announcement.slug}>
                    <div className="feature-card__head">
                      <h3>{announcement.title}</h3>
                      <Badge tone={priorityTone(priority)}>
                        {PRIORITY_LABEL[priority ?? 'normal'] ?? 'Informativo'}
                      </Badge>
                    </div>
                    <p>{announcement.summary}</p>
                    <Link to={`${ROUTES.announcements}/${announcement.slug}`}>
                      Leer el comunicado →
                    </Link>
                  </Card>
                );
              })}
            </div>
          ))}
      </Section>

      <Section
        id="eventos"
        eyebrow="Próximos eventos"
        title="Calendario público"
        actions={<ActionLink to={ROUTES.events}>Ver eventos</ActionLink>}
      >
        {events.state.status === 'loading' && <LoadingBlock label="Cargando eventos…" />}
        {events.state.status === 'error' && (
          <ErrorBlock failure={events.state.failure} onRetry={events.reload} />
        )}
        {events.state.status === 'ready' &&
          (upcomingEvents.length === 0 ? (
            <EmptyBlock title={EVENTS_POLICY.title} text={EVENTS_POLICY.text} />
          ) : (
            <ul className="event-list">
              {upcomingEvents.map((event) => (
                <li key={event.slug}>
                  <Card>
                    <Badge tone="info">{event.category}</Badge>
                    <h3>
                      <Link to={`${ROUTES.events}/${event.slug}`}>{event.title}</Link>
                    </h3>
                    <p>{event.summary}</p>
                    <p className="muted">
                      {formatTimestamp(metadataString(event, 'startsAt') ?? '')} · America/Havana
                    </p>
                  </Card>
                </li>
              ))}
            </ul>
          ))}
      </Section>

      <Section
        id="estado"
        eyebrow="Estado del servidor"
        title="Comprobación en vivo"
        description="Disponibilidad de la API, la base de datos, las migraciones y los servicios del mundo. Una respuesta HTTP positiva no implica que todo el juego esté disponible."
        actions={<ActionLink to={ROUTES.status}>Historial y componentes</ActionLink>}
        tone="sunken"
      >
        {status.state.status === 'loading' && <LoadingBlock label="Consultando estado…" />}
        {status.state.status === 'error' && (
          <ErrorBlock failure={status.state.failure} onRetry={status.reload} />
        )}
        {status.state.status === 'ready' && (
          <div className="status-summary">
            <Badge tone={statusTone(status.state.data.status)}>
              {STATUS_LABEL[status.state.data.status] ?? status.state.data.status}
            </Badge>
            <span>Última comprobación: {formatTimestamp(status.state.data.checkedAt)}</span>
            <ul className="component-list">
              {status.state.data.components.map((component) => (
                <li key={component.id}>
                  <Badge tone={statusTone(component.status)}>
                    {STATUS_LABEL[component.status] ?? component.status}
                  </Badge>
                  <span>{component.name}</span>
                  {component.detail !== null && <span className="muted">{component.detail}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section
        id="estadisticas"
        eyebrow="Estadísticas públicas"
        title="El mundo en cifras"
        description="Agregados calculados en el servidor. No se exponen cuentas, correos ni identificadores."
      >
        {stats.state.status === 'loading' && <LoadingBlock label="Cargando estadísticas…" />}
        {stats.state.status === 'error' && (
          <ErrorBlock failure={stats.state.failure} onRetry={stats.reload} />
        )}
        {stats.state.status === 'ready' && (
          <>
            <dl className="stat-grid">
              <div>
                <dt>Cuentas registradas</dt>
                <dd>{stats.state.data.accounts}</dd>
              </div>
              <div>
                <dt>Personajes</dt>
                <dd>{stats.state.data.characters}</dd>
              </div>
              <div>
                <dt>Activos 24 h</dt>
                <dd>{stats.state.data.active24h}</dd>
              </div>
              <div>
                <dt>En línea</dt>
                <dd>{stats.state.data.onlineNow}</dd>
              </div>
              <div>
                <dt>Territorios registrados</dt>
                <dd>{stats.state.data.territoriesRegistered}</dd>
              </div>
              <div>
                <dt>Debates publicados</dt>
                <dd>{stats.state.data.threads}</dd>
              </div>
            </dl>
            <p className="muted">{stats.state.data.presenceRule}</p>
            <Meter
              label="Escenas verificadas"
              value={stats.state.data.playableScenes}
              max={Math.max(1, stats.state.data.territoriesFirstLevel)}
              hint={`${stats.state.data.playableScenes} verificadas · ${stats.state.data.inDevelopmentScenes} en desarrollo`}
            />
          </>
        )}
      </Section>

      <Section
        id="ayuda"
        eyebrow="Centro de ayuda"
        title="Academia Némesis"
        description="Tutoriales por capítulos, manuales de las funciones reales y preguntas frecuentes."
        actions={<ActionLink to={ROUTES.help}>Abrir la Academia</ActionLink>}
        tone="sunken"
      >
        <ul className="link-grid">
          {HELP_CATEGORIES.map((category) => (
            <li key={category.id}>
              <Link to={category.to}>
                <strong>{category.title}</strong>
                <span>{category.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        id="proyecto"
        eyebrow="Información del proyecto"
        title="Qué se está construyendo y con qué reglas"
      >
        <div className="two-column">
          <div>
            <h3>Transparencia</h3>
            <p>
              El repositorio contiene la implementación, las migraciones y las pruebas. Las notas de
              versión citan su fuente y los sistemas no implementados se marcan como planificados.
            </p>
            <ul className="plain-list">
              <li>Una cuenta, un personaje activo en esta fase.</li>
              <li>Economía ficticia sin valor monetario.</li>
              <li>Contenido público moderado; reportes privados.</li>
            </ul>
          </div>
          <div>
            <h3>Preguntas rápidas</h3>
            <ul className="faq-mini">
              {FAQ.slice(0, 3).map((entry) => (
                <li key={entry.id}>
                  <strong>{entry.question}</strong>
                  <p>{entry.answer}</p>
                </li>
              ))}
            </ul>
            <Link to={ROUTES.faq}>Todas las preguntas frecuentes →</Link>
          </div>
        </div>
        <Callout tone="info" title="Tutoriales disponibles:">
          {TUTORIALS.filter((tutorial) => tutorial.status === 'disponible').length} capítulos
          publicados de {TUTORIALS.length}. El teléfono figura como planificado.
        </Callout>
      </Section>
    </div>
  );
}
