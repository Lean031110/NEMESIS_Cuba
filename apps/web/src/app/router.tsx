/**
 * Router mínimo basado en History API.
 *
 * No añade una dependencia: la aplicación necesita URLs estables, enlaces
 * directos y recarga sin error, no un framework de rutas. El matcher es puro y
 * probado; el resto es un contexto de React con `navigate`, `params` y
 * `search`.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type AnchorHTMLAttributes,
  type JSX,
  type MouseEvent,
  type ReactNode,
} from 'react';

export interface RouteMatch {
  readonly params: Readonly<Record<string, string>>;
}

/** Compara un patrón con segmentos `:nombre` contra una ruta real. */
export function matchPath(pattern: string, pathname: string): RouteMatch | null {
  const patternParts = pattern.split('/').filter((part) => part !== '');
  const pathParts = pathname.split('/').filter((part) => part !== '');
  if (patternParts.length !== pathParts.length) {
    return null;
  }
  const params: Record<string, string> = {};
  for (let index = 0; index < patternParts.length; index += 1) {
    const expected = patternParts[index]!;
    const actual = pathParts[index]!;
    if (expected.startsWith(':')) {
      if (actual === '') return null;
      try {
        params[expected.slice(1)] = decodeURIComponent(actual);
      } catch {
        return null;
      }
    } else if (expected !== actual) {
      return null;
    }
  }
  return { params };
}

export function buildSearch(
  query: Readonly<Record<string, string | number | null | undefined>>,
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined || value === '') continue;
    params.set(key, String(value));
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

export function parseSearch(search: string): URLSearchParams {
  return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
}

interface RouterValue {
  readonly pathname: string;
  readonly search: string;
  readonly navigate: (to: string, options?: { readonly replace?: boolean }) => void;
}

const RouterContext = createContext<RouterValue | null>(null);

function currentLocation(): { pathname: string; search: string } {
  if (typeof window === 'undefined') {
    return { pathname: '/', search: '' };
  }
  return { pathname: window.location.pathname, search: window.location.search };
}

export function RouterProvider({ children }: { readonly children: ReactNode }): JSX.Element {
  const [location, setLocation] = useState(currentLocation);

  useEffect(() => {
    const onPopState = (): void => setLocation(currentLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((to: string, options?: { readonly replace?: boolean }): void => {
    const target = new URL(to, window.location.origin);
    const next = `${target.pathname}${target.search}${target.hash}`;
    if (options?.replace === true) {
      window.history.replaceState({}, '', next);
    } else {
      window.history.pushState({}, '', next);
    }
    setLocation({ pathname: target.pathname, search: target.search });
    if (target.hash !== '') {
      const element = document.getElementById(target.hash.slice(1));
      element?.scrollIntoView?.({ block: 'start' });
    } else if (import.meta.env.MODE !== 'test') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const value = useMemo<RouterValue>(
    () => ({ pathname: location.pathname, search: location.search, navigate }),
    [location.pathname, location.search, navigate],
  );

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function useRouter(): RouterValue {
  const context = useContext(RouterContext);
  if (context === null) {
    throw new Error('useRouter debe usarse dentro de RouterProvider');
  }
  return context;
}

export function useQuery(): URLSearchParams {
  const { search } = useRouter();
  return useMemo(() => parseSearch(search), [search]);
}

export function useMatch(pattern: string): RouteMatch | null {
  const { pathname } = useRouter();
  return useMemo(() => matchPath(pattern, pathname), [pattern, pathname]);
}

export interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  readonly to: string;
  readonly replace?: boolean;
}

/**
 * Enlace interno. Conserva el comportamiento nativo (abrir en pestaña nueva,
 * copiar dirección, botón central) y solo intercepta el clic simple.
 */
export function Link({ to, replace, onClick, children, ...rest }: LinkProps): JSX.Element {
  const { navigate } = useRouter();
  function handleClick(event: MouseEvent<HTMLAnchorElement>): void {
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    if (rest.target !== undefined && rest.target !== '_self') return;
    event.preventDefault();
    navigate(to, replace === undefined ? undefined : { replace });
  }
  return (
    <a href={to} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
