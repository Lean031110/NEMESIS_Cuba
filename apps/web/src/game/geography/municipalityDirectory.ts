/** Directorio ligero de municipios para el buscador de viaje. */
export interface MunicipalityDirectoryEntry {
  readonly code: string;
  readonly name: string;
  readonly locality: string;
  readonly provinceCode: string;
  readonly provinceName: string;
}

interface DirectoryResponse {
  readonly municipalities: readonly MunicipalityDirectoryEntry[];
}

export interface MunicipalityDirectoryOptions {
  readonly baseUrl?: string;
  readonly fetcher?: typeof fetch;
}

function apiBase(): string {
  return (
    (import.meta.env.VITE_API_URL as string | undefined) ??
    (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
    ''
  ).replace(/\/$/, '');
}

export async function loadMunicipalityDirectory(
  options: MunicipalityDirectoryOptions = {},
): Promise<readonly MunicipalityDirectoryEntry[]> {
  const fetcher = options.fetcher ?? fetch;
  const baseUrl = (options.baseUrl ?? apiBase()).replace(/\/$/, '');
  const response = await fetcher(`${baseUrl}/public/geography/municipalities`, {
    headers: { accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`directorio municipal no disponible (${response.status})`);
  }
  const payload = (await response.json()) as DirectoryResponse;
  if (!Array.isArray(payload.municipalities)) {
    throw new Error('directorio municipal inválido');
  }
  return payload.municipalities
    .filter(
      (entry) =>
        typeof entry.code === 'string' &&
        /^[0-9]{4}$/.test(entry.code) &&
        typeof entry.name === 'string' &&
        entry.name.length > 0,
    )
    .sort(
      (a, b) =>
        a.provinceName.localeCompare(b.provinceName, 'es') || a.name.localeCompare(b.name, 'es'),
    );
}

/** Acepta un código o un nombre; devuelve el código canónico o `null`. */
export function resolveMunicipalityCode(
  input: string,
  directory: readonly MunicipalityDirectoryEntry[],
): string | null {
  const value = input.trim();
  if (/^[0-9]{4}$/.test(value)) return value;
  const normalized = value.toLocaleLowerCase('es');
  if (normalized === '') return null;
  const exact = directory.find((entry) => entry.name.toLocaleLowerCase('es') === normalized);
  if (exact !== undefined) return exact.code;
  const matches = directory.filter((entry) =>
    entry.name.toLocaleLowerCase('es').includes(normalized),
  );
  return matches.length === 1 ? matches[0]!.code : null;
}
