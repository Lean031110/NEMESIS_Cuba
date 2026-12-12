import { lazy, Suspense, useEffect, useMemo, type JSX, type ReactNode } from 'react';
import { characterApi } from './character/characterApi';
import { AuthLayout } from './app/layouts/AuthLayout';
import { ProtectedLayout as AppShell, SessionLoading } from './app/layouts/AppShell';
import { PublicLayout } from './app/layouts/PublicLayout';
import { matchPath, RouterProvider, useRouter } from './app/router';
import { descriptionFor, ROUTES, titleFor } from './app/routes';
import { SessionProvider, useSession } from './session/SessionProvider';
import { Section } from '../../../packages/design-system';
import { ErrorBoundary, Spinner } from './ui';
import { NotFoundPage } from './public/pages/NotFoundPage';
import { NotificationProvider } from './notifications/NotificationCenter';
import { PhoneShell } from './phone/PhoneShell';

const LoginPage = lazy(async () => {
  const module = await import('./auth/pages/AuthPages');
  return { default: module.LoginPage };
});
const RegisterPage = lazy(async () => {
  const module = await import('./auth/pages/AuthPages');
  return { default: module.RegisterPage };
});
const VerifyEmailPage = lazy(async () => {
  const module = await import('./auth/pages/AuthPages');
  return { default: module.VerifyEmailPage };
});
const ForgotPasswordPage = lazy(async () => {
  const module = await import('./auth/pages/AuthPages');
  return { default: module.ForgotPasswordPage };
});
const ResetPasswordPage = lazy(async () => {
  const module = await import('./auth/pages/AuthPages');
  return { default: module.ResetPasswordPage };
});
const CharacterOnboardingPage = lazy(async () => {
  const module = await import('./character/onboarding/CharacterOnboardingPage');
  return { default: module.CharacterOnboardingPage };
});

const HomePage = lazy(async () => {
  const module = await import('./public/pages/HomePage');
  return { default: module.HomePage };
});
const GameInfoPage = lazy(async () => {
  const module = await import('./public/pages/GameInfoPage');
  return { default: module.GameInfoPage };
});
const WorldPage = lazy(async () => {
  const module = await import('./public/pages/WorldPage');
  return { default: module.WorldPage };
});
const ReleasesPage = lazy(async () => {
  const module = await import('./public/pages/ReleasesPage');
  return { default: module.ReleasesPage };
});
const NewsListPage = lazy(async () => {
  const module = await import('./public/pages/NewsPages');
  return { default: module.NewsListPage };
});
const NewsArticlePage = lazy(async () => {
  const module = await import('./public/pages/NewsPages');
  return { default: module.NewsArticlePage };
});
const AnnouncementsPage = lazy(async () => {
  const module = await import('./public/pages/AnnouncementsPage');
  return { default: module.AnnouncementsPage };
});
const AnnouncementDetailPage = lazy(async () => {
  const module = await import('./public/pages/AnnouncementsPage');
  return { default: module.AnnouncementDetailPage };
});
const EventsPage = lazy(async () => {
  const module = await import('./public/pages/EventsPage');
  return { default: module.EventsPage };
});
const EventDetailPage = lazy(async () => {
  const module = await import('./public/pages/EventsPage');
  return { default: module.EventDetailPage };
});
const CommunityPage = lazy(async () => {
  const module = await import('./public/pages/CommunityPages');
  return { default: module.CommunityPage };
});
const DebatesPage = lazy(async () => {
  const module = await import('./public/pages/CommunityPages');
  return { default: module.DebatesPage };
});
const DebateDetailPage = lazy(async () => {
  const module = await import('./public/pages/CommunityPages');
  return { default: module.DebateDetailPage };
});
const SuggestionsPage = lazy(async () => {
  const module = await import('./public/pages/SuggestionsPage');
  return { default: module.SuggestionsPage };
});
const ReportPage = lazy(async () => {
  const module = await import('./public/pages/ReportPage');
  return { default: module.ReportPage };
});
const StatusPage = lazy(async () => {
  const module = await import('./public/pages/StatusPage');
  return { default: module.StatusPage };
});
const HelpPage = lazy(async () => {
  const module = await import('./public/pages/HelpPages');
  return { default: module.HelpPage };
});
const TutorialsPage = lazy(async () => {
  const module = await import('./public/pages/HelpPages');
  return { default: module.TutorialsPage };
});
const DocumentationPage = lazy(async () => {
  const module = await import('./public/pages/HelpPages');
  return { default: module.DocumentationPage };
});
const FaqPage = lazy(async () => {
  const module = await import('./public/pages/HelpPages');
  return { default: module.FaqPage };
});
const RulesPage = lazy(async () => {
  const module = await import('./public/pages/HelpPages');
  return { default: module.RulesPage };
});
const CharacterPage = lazy(async () => {
  const module = await import('./character/CharacterPage');
  return { default: module.CharacterPage };
});

const AdminPage = lazy(async () => {
  const module = await import('./admin/AdminPage');
  return { default: module.AdminPage };
});

function PageLoading({ label = 'Cargando la página…' }: { readonly label?: string }): JSX.Element {
  return (
    <Section className="page-loading" role="status" aria-live="polite">
      <Spinner label={label} />
      <p>{label}</p>
    </Section>
  );
}

function metaTag(attribute: 'name' | 'property', key: string): HTMLMetaElement {
  let element = document.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (element === null) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.append(element);
  }
  return element;
}

function applyDocumentMeta(pathname: string): void {
  document.title = titleFor(pathname);
  const description = descriptionFor(pathname);
  metaTag('name', 'description').content = description;
  metaTag('property', 'og:title').content = document.title;
  metaTag('property', 'og:description').content = description;
  metaTag('property', 'og:type').content =
    pathname.startsWith('/noticias/') || pathname.startsWith('/anuncios/') ? 'article' : 'website';
  const canonicalUrl = `${window.location.origin}${pathname}`;
  metaTag('property', 'og:url').content = canonicalUrl;
  metaTag('property', 'og:image').content = `${window.location.origin}/og-image.svg`;
  metaTag('name', 'twitter:title').content = document.title;
  metaTag('name', 'twitter:description').content = description;
  metaTag('name', 'twitter:image').content = `${window.location.origin}/og-image.svg`;
  let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical === null) {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    document.head.append(canonical);
  }
  canonical.href = canonicalUrl;
  const privateRoute =
    pathname.startsWith('/admin') ||
    pathname === ROUTES.play ||
    pathname === ROUTES.character ||
    pathname === ROUTES.onboarding ||
    pathname === ROUTES.login ||
    pathname === ROUTES.register ||
    pathname === ROUTES.forgot ||
    pathname === ROUTES.verify ||
    pathname === ROUTES.reset;
  metaTag('name', 'robots').content = privateRoute ? 'noindex, nofollow' : 'index, follow';
}

function Public({ children }: { readonly children: ReactNode }): JSX.Element {
  return (
    <PublicLayout>
      <Suspense fallback={<PageLoading />}>{children}</Suspense>
    </PublicLayout>
  );
}

function AuthRoute({
  children,
  allowAuthenticated = false,
}: {
  readonly children: ReactNode;
  readonly allowAuthenticated?: boolean;
}): JSX.Element {
  const { session } = useSession();
  const { navigate } = useRouter();
  useEffect(() => {
    if (!allowAuthenticated && session !== null && session !== undefined) {
      navigate(ROUTES.play, { replace: true });
    }
  }, [allowAuthenticated, session, navigate]);
  if (!allowAuthenticated && session !== null && session !== undefined) {
    return <SessionLoading />;
  }
  return (
    <AuthLayout>
      <Suspense fallback={<PageLoading label="Cargando el formulario…" />}>{children}</Suspense>
    </AuthLayout>
  );
}

function GameRoute({
  pendingMutations,
}: {
  readonly pendingMutations: Map<string, string>;
}): JSX.Element {
  const { session, signOut, signingOut, movementSignal, signOutError } = useSession();
  const { navigate } = useRouter();
  const hasOrigin =
    session?.character.originTerritoryId !== null &&
    session?.character.originTerritoryId !== undefined;

  useEffect(() => {
    if (session === null) {
      navigate(ROUTES.login, { replace: true });
      return;
    }
    if (session !== undefined && !hasOrigin) {
      navigate(ROUTES.onboarding, { replace: true });
    }
  }, [hasOrigin, navigate, session]);

  if (session === null || session === undefined || !hasOrigin) {
    return <SessionLoading />;
  }
  // El runtime canónico de #43: teléfono, notificaciones, chat, economía,
  // inventario, misiones y mundo comparten la misma sesión y el mismo cliente.
  return (
    <>
      {signOutError && <p role="alert">{signOutError}</p>}
      {signingOut && <SessionLoading />}
      <div hidden={signingOut} inert={signingOut} aria-busy={signingOut}>
        <NotificationProvider>
          <PhoneShell
            key={session.character.characterId}
            session={session}
            movementSignal={movementSignal}
            pendingMutations={pendingMutations}
            onSignOut={signOut}
            onUnauthorized={signOut}
          />
        </NotificationProvider>
      </div>
    </>
  );
}

function CharacterRoute(): JSX.Element {
  const { session, signOut } = useSession();
  const { navigate } = useRouter();
  useEffect(() => {
    if (session === null) navigate(ROUTES.login, { replace: true });
  }, [navigate, session]);
  if (session === null || session === undefined) {
    return <SessionLoading />;
  }
  return (
    <Suspense fallback={<PageLoading label="Cargando tu personaje…" />}>
      <CharacterPage
        profileApi={characterApi}
        inventoryApi={characterApi}
        worldId={session.character.worldId}
        onUnauthorized={() => void signOut()}
      />
    </Suspense>
  );
}

function Routes(): JSX.Element {
  const { session } = useSession();
  const pendingMutations = useMemo(
    () => new Map<string, string>(),
    [session?.character.characterId, session?.character.worldId],
  );

  const { pathname, search, navigate } = useRouter();

  useEffect(() => {
    applyDocumentMeta(pathname);
  }, [pathname]);

  useEffect(() => {
    const params = new URLSearchParams(search);
    const legacy = params.get('reset');
    if (legacy !== null && legacy.length > 20 && !params.has('token')) {
      navigate(`${ROUTES.reset}?token=${encodeURIComponent(legacy)}`, { replace: true });
    }
  }, [search, navigate]);

  const newsArticle = matchPath(ROUTES.newsArticle, pathname);
  if (newsArticle !== null) {
    return (
      <Public>
        <NewsArticlePage slug={newsArticle.params['slug'] ?? ''} />
      </Public>
    );
  }

  const announcement = matchPath(ROUTES.announcement, pathname);
  if (announcement !== null) {
    return (
      <Public>
        <AnnouncementDetailPage slug={announcement.params['slug'] ?? ''} />
      </Public>
    );
  }

  const event = matchPath(ROUTES.event, pathname);
  if (event !== null) {
    return (
      <Public>
        <EventDetailPage slug={event.params['slug'] ?? ''} />
      </Public>
    );
  }

  const debate = matchPath(ROUTES.debate, pathname);
  if (debate !== null) {
    return (
      <Public>
        <DebateDetailPage slug={debate.params['slug'] ?? ''} />
      </Public>
    );
  }

  if (pathname === ROUTES.admin) {
    return (
      <Suspense fallback={<PageLoading label="Cargando administración…" />}>
        <AdminPage />
      </Suspense>
    );
  }

  switch (pathname) {
    case ROUTES.home:
      return (
        <Public>
          <HomePage />
        </Public>
      );
    case ROUTES.gameInfo:
      return (
        <Public>
          <GameInfoPage />
        </Public>
      );
    case ROUTES.world:
      return (
        <Public>
          <WorldPage />
        </Public>
      );
    case ROUTES.releases:
      return (
        <Public>
          <ReleasesPage />
        </Public>
      );
    case ROUTES.news:
      return (
        <Public>
          <NewsListPage />
        </Public>
      );
    case ROUTES.announcements:
      return (
        <Public>
          <AnnouncementsPage />
        </Public>
      );
    case ROUTES.events:
      return (
        <Public>
          <EventsPage />
        </Public>
      );
    case ROUTES.community:
      return (
        <Public>
          <CommunityPage />
        </Public>
      );
    case ROUTES.debates:
      return (
        <Public>
          <DebatesPage />
        </Public>
      );
    case ROUTES.suggestions:
      return (
        <Public>
          <SuggestionsPage />
        </Public>
      );
    case ROUTES.report:
      return (
        <Public>
          <ReportPage />
        </Public>
      );
    case ROUTES.status:
      return (
        <Public>
          <StatusPage />
        </Public>
      );
    case ROUTES.help:
      return (
        <Public>
          <HelpPage />
        </Public>
      );
    case ROUTES.tutorials:
      return (
        <Public>
          <TutorialsPage />
        </Public>
      );
    case ROUTES.documentation:
      return (
        <Public>
          <DocumentationPage />
        </Public>
      );
    case ROUTES.faq:
      return (
        <Public>
          <FaqPage />
        </Public>
      );
    case ROUTES.rules:
      return (
        <Public>
          <RulesPage />
        </Public>
      );
    case ROUTES.login:
      return (
        <AuthRoute>
          <LoginPage />
        </AuthRoute>
      );
    case ROUTES.register:
      return (
        <AuthRoute>
          <RegisterPage />
        </AuthRoute>
      );
    case ROUTES.verify:
      return (
        <AuthRoute allowAuthenticated>
          <VerifyEmailPage />
        </AuthRoute>
      );
    case ROUTES.forgot:
      return (
        <AuthRoute>
          <ForgotPasswordPage />
        </AuthRoute>
      );
    case ROUTES.reset:
      return (
        <AuthRoute allowAuthenticated>
          <ResetPasswordPage />
        </AuthRoute>
      );
    case ROUTES.onboarding:
      return (
        <AppShell>
          <Suspense fallback={<PageLoading label="Cargando la configuración…" />}>
            <CharacterOnboardingPage />
          </Suspense>
        </AppShell>
      );
    case ROUTES.play:
      return <GameRoute pendingMutations={pendingMutations} />;
    case ROUTES.character:
      return (
        <AppShell>
          <CharacterRoute />
        </AppShell>
      );
    default:
      return (
        <Public>
          <NotFoundPage />
        </Public>
      );
  }
}

export default function App(): JSX.Element {
  return (
    <ErrorBoundary title="La aplicación no pudo iniciarse">
      <RouterProvider>
        <SessionProvider>
          <Routes />
        </SessionProvider>
      </RouterProvider>
    </ErrorBoundary>
  );
}
