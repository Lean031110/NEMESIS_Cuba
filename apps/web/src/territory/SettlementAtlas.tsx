import { useEffect, useState, useId } from 'react';
import { Button, Field } from '../../../../packages/design-system';
import corridor from '../../../../tools/world-content/data/camaguey-itineraries.json';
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

function Corridor() {
  const [id, select] = useState(corridor.routes[0]!.id);
  const field = useId();
  const route = corridor.routes.find((r) => r.id === id)!;
  const first = route.line[0]!;
  const last = route.line[route.line.length - 1]!;
  return (
    <section>
      <h5>Carretera regional desde {corridor.from}</h5>
      <Field id={field} label="Referencia de destino">
        {(control) => (
          <select {...control} value={id} onChange={(event) => select(event.target.value)}>
            {corridor.routes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.to}
              </option>
            ))}
          </select>
        )}
      </Field>
      <svg
        role="img"
        aria-label={'Trazado aproximado hacia ' + route.to}
        viewBox="0 0 500 220"
        width="100%"
      >
        <polyline
          points={route.line.map((p) => p.join(',')).join(' ')}
          stroke="currentColor"
          strokeWidth="5"
          fill="none"
        />
        <circle cx={first[0]} cy={first[1]} r="9" fill="currentColor" />
        <rect x={last[0]! - 9} y={last[1]! - 9} width="18" height="18" fill="currentColor" />
      </svg>
      <p role="status">
        {(route.meters / 1000).toFixed(1)} km entre vértices. Separación de las localidades:{' '}
        {corridor.gap} m en origen y {route.gap} m en destino.
      </p>
      <p className="small">
        Trazado generalizado de{' '}
        <a href="https://www.naturalearthdata.com/downloads/10m-cultural-vectors/roads/">
          Natural Earth
        </a>{' '}
        (1:10 000 000). No habilita viajes ni confirma accesos.
      </p>
    </section>
  );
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
      {(code === '30' || code === '3008') && <Corridor />}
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
