import { useEffect, useState, useId } from 'react';
import { Button, Field } from '../../../../packages/design-system';
import manifest from '../../../../tools/world-content/data/settlements/manifest.json';

const urls = import.meta.glob<string>(
  '../../../../tools/world-content/data/settlements/[0-9c]*.json',
  { query: '?url&no-inline', import: 'default', eager: true },
);
type Point = {
  id: string;
  name: string;
  kind: string;
  lat: number;
  lon: number;
  code: string | null;
  province: string;
};
const normalized = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export async function loadPoints(part: string, signal: AbortSignal): Promise<Point[]> {
  const url = urls['../../../../tools/world-content/data/settlements/' + part + '.json'];
  const expected = manifest.parts[part as keyof typeof manifest.parts];
  if (!url || !expected) throw new Error('Partición desconocida');
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('No disponible');
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength !== expected.bytes) throw new Error('Longitud inválida');
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
  if (Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') !== expected.sha256)
    throw new Error('Integridad inválida');
  return JSON.parse(new TextDecoder().decode(buffer)) as Point[];
}

// Encuadre local equirectangular para visualización, nunca para navegación P2.
function frame(points: Point[]) {
  const xs = points.map((p) => p.lon);
  const ys = points.map((p) => p.lat);
  const west = Math.min(...xs),
    east = Math.max(...xs);
  const south = Math.min(...ys),
    north = Math.max(...ys);
  const latitude = (north + south) / 2;
  const correction = Math.cos((latitude * Math.PI) / 180);
  const scale = Math.min(
    450 / Math.max(0.001, (east - west) * correction),
    200 / Math.max(0.001, north - south),
  );
  return points.map((point) => ({
    ...point,
    x: 260 + (point.lon - (west + east) / 2) * correction * scale,
    y: 130 + (latitude - point.lat) * scale,
  }));
}

export function SettlementAtlas({ code }: { code: string }) {
  const part = code === 'capitals' || code === '4001' ? code : code.slice(0, 2);
  const [data, setData] = useState<Point[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  const [query, search] = useState('');
  const [offset, page] = useState(0);
  const id = useId();
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    void loadPoints(part, controller.signal).then(
      (rows) => {
        if (!controller.signal.aborted) setData(rows);
      },
      () => {
        if (!controller.signal.aborted) setError(true);
      },
    );
    return () => controller.abort();
  }, [part, attempt]);
  if (error)
    return (
      <div role="alert">
        No se pudo verificar el mapa. <Button onClick={() => retry(attempt + 1)}>Reintentar</Button>
      </div>
    );
  if (!data) return <p role="status">Cargando referencias geográficas…</p>;
  const term = normalized(query.trim());
  const points = data
    .filter((p) => (part === code || p.code === code) && normalized(p.name).includes(term))
    .sort(
      (a, b) =>
        Number(!a.kind.startsWith('PPLA') && a.kind !== 'PPLC') -
          Number(!b.kind.startsWith('PPLA') && b.kind !== 'PPLC') ||
        a.name.localeCompare(b.name, 'es'),
    );
  const shown = points.slice(offset, offset + 16);
  return (
    <section>
      <h4>{code === 'capitals' ? 'Capitales y Nueva Gerona' : 'Localidades de referencia'}</h4>
      <p className="small">
        Puntos de referencia, sin límites ni rutas jugables. ©{' '}
        <a href="https://www.geonames.org/">GeoNames</a> · <a href={manifest.license}>CC BY 4.0</a>{' '}
        · selección adaptada {manifest.date}
      </p>
      <Field id={id} label="Buscar en este mapa">
        {(control) => (
          <input
            {...control}
            type="search"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              page(0);
            }}
          />
        )}
      </Field>
      <p role="status">
        {points.length} referencias
        {shown.length > 0 ? ' · ' + (offset + 1) + '–' + (offset + shown.length) : ''}
      </p>
      {shown.length > 0 && (
        <svg
          viewBox="0 0 550 260"
          width="100%"
          role="img"
          aria-label="Posición en Cuba de las localidades listadas, de oeste a este"
        >
          {frame(shown).map((p, i) => (
            <g key={p.id} transform={'translate(' + p.x + ' ' + p.y + ')'} fill="currentColor">
              <title>{p.name}</title>
              <circle r="7" />
              <text x="10" fontSize="23">
                {i + 1}
              </text>
            </g>
          ))}
        </svg>
      )}
      <ol>
        {shown.map((p) => (
          <li key={p.id}>
            <a href={'https://www.geonames.org/' + p.id + '/'}>{p.name}</a> · {p.lat}, {p.lon} ·{' '}
            {p.code ?? 'sin municipio confirmado'}{' '}
            {p.kind === 'PPLA2' ? '· cabecera según GeoNames' : ''}
          </li>
        ))}
      </ol>
      {offset > 0 && <Button onClick={() => page(offset - 16)}>Anteriores</Button>}
      {offset + 16 < points.length && <Button onClick={() => page(offset + 16)}>Siguientes</Button>}
    </section>
  );
}
