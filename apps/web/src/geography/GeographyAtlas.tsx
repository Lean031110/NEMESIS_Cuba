/**
 * Atlas geográfico del mundo de NÉMESIS CUBA.
 *
 * Niveles: país, provincia, municipio y trama urbana. Toda la información sale
 * del mismo catálogo y de los mismos paquetes que usa el juego; el atlas no
 * inventa territorios ni presenta la silueta como cartografía oficial.
 */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent,
  type RefObject,
} from 'react';
import atlasData from '@nemesis/geography/data/atlas.json';
import type {
  ExportedScene,
  NationalAtlas,
  NationalMunicipalitySummary,
  SettlementSceneBundle,
} from '@nemesis/geography';
import { Badge, Spinner } from '../ui';
import { loadProvinceScenePack } from './scenePacks';
import './geography-atlas.css';

const ATLAS = atlasData as unknown as NationalAtlas;

type Level =
  | { readonly kind: 'national' }
  | { readonly kind: 'province'; readonly code: string }
  | { readonly kind: 'municipality'; readonly code: string };

const ENVIRONMENT_LABEL: Readonly<Record<string, string>> = Object.freeze({
  COASTAL: 'Costero',
  INLAND: 'Interior',
  RURAL: 'Rural',
  URBAN: 'Urbano',
  MOUNTAIN: 'Montañoso',
  INDUSTRIAL: 'Industrial',
  SPECIAL: 'Especial',
});

const SETTLEMENT_LABEL: Readonly<Record<string, string>> = Object.freeze({
  metropolis: 'Gran ciudad',
  'provincial-capital': 'Capital provincial',
  'municipal-seat': 'Cabecera municipal',
  'medium-city': 'Ciudad mediana',
  town: 'Pueblo',
  'rural-community': 'Comunidad rural',
  'coastal-resort': 'Asentamiento turístico',
  'industrial-zone': 'Zona industrial',
});

function polygonPath(points: readonly { readonly x: number; readonly y: number }[]): string {
  if (points.length === 0) return '';
  return `${points
    .map((item, index) => `${index === 0 ? 'M' : 'L'}${item.x} ${item.y}`)
    .join(' ')} Z`;
}

function polylinePath(points: readonly { readonly x: number; readonly y: number }[]): string {
  if (points.length === 0) return '';
  return points.map((item, index) => `${index === 0 ? 'M' : 'L'}${item.x} ${item.y}`).join(' ');
}

function boundsOfPoints(points: readonly { readonly x: number; readonly y: number }[]): {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
} {
  if (points.length === 0) return { x: 0, y: 0, width: 1, height: 1 };
  const xs = points.map((item) => item.x);
  const ys = points.map((item) => item.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    x: minX,
    y: minY,
    width: Math.max(1, Math.max(...xs) - minX),
    height: Math.max(1, Math.max(...ys) - minY),
  };
}

interface MapBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface MapPan {
  readonly x: number;
  readonly y: number;
}

function paddedBounds(box: MapBounds, ratio: number): MapBounds {
  const padding = Math.max(box.width, box.height) * ratio;
  return {
    x: box.x - padding,
    y: box.y - padding,
    width: box.width + padding * 2,
    height: box.height + padding * 2,
  };
}

function boundsToViewBox(box: MapBounds): string {
  return `${box.x} ${box.y} ${box.width} ${box.height}`;
}

/**
 * El contenido solo puede desplazarse hasta que su borde alcanza el borde del
 * viewport. En zoom 1 no hay desplazamiento posible.
 */
export function clampMapPan(pan: MapPan, bounds: MapBounds, zoom: number): MapPan {
  const maxX = Math.max(0, bounds.width * (zoom - 1));
  const maxY = Math.max(0, bounds.height * (zoom - 1));
  return {
    x: Math.min(0, Math.max(-maxX, pan.x)),
    y: Math.min(0, Math.max(-maxY, pan.y)),
  };
}

function municipalityOfProvince(code: string): readonly NationalMunicipalitySummary[] {
  return ATLAS.provinces.find((province) => province.code === code)?.municipalities ?? [];
}

function summaryOf(code: string): NationalMunicipalitySummary | null {
  for (const province of ATLAS.provinces) {
    const summary = province.municipalities.find((item) => item.municipalityCode === code);
    if (summary !== undefined) return summary;
  }
  return null;
}

function SceneMap({
  scene,
  zoom,
  pan,
  svgRef,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onKeyDown,
}: {
  readonly scene: ExportedScene;
  readonly zoom: number;
  readonly pan: MapPan;
  readonly svgRef: RefObject<SVGSVGElement | null>;
  readonly onPointerDown: (event: PointerEvent<SVGSVGElement>) => void;
  readonly onPointerMove: (event: PointerEvent<SVGSVGElement>) => void;
  readonly onPointerUp: (event: PointerEvent<SVGSVGElement>) => void;
  readonly onKeyDown: (event: ReactKeyboardEvent<SVGSVGElement>) => void;
}): JSX.Element {
  const interactive = useMemo(
    () => new Set(scene.interactionPoints.map((point) => point.locationId)),
    [scene],
  );
  return (
    <svg
      ref={svgRef}
      className="atlas-map atlas-map--interactive"
      viewBox={`0 0 ${scene.size.width} ${scene.size.height}`}
      role="application"
      tabIndex={0}
      aria-label={`Trama urbana de ${scene.sceneId}. Usa las flechas para desplazar y más o menos para acercar y alejar.`}
      aria-describedby="atlas-map-help"
      data-testid="atlas-scene"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
    >
      <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
        <rect
          className="atlas-scene-ground"
          x={0}
          y={0}
          width={scene.size.width}
          height={scene.size.height}
        />
        {scene.coastal.map((feature, index) =>
          feature.kind === 'sea' ? (
            <rect
              key={`sea-${index}`}
              className="atlas-sea"
              x={feature.x}
              y={feature.y}
              width={feature.width}
              height={feature.height}
            />
          ) : (
            <rect
              key={`beach-${index}`}
              className="atlas-beach"
              x={feature.x}
              y={feature.y}
              width={feature.width}
              height={feature.height}
            />
          ),
        )}
        {scene.roads.map((road) => (
          <rect
            key={road.id}
            className={`atlas-road atlas-road--${road.orientation}`}
            x={road.orientation === 'vertical' ? road.at : 0}
            y={road.orientation === 'horizontal' ? road.at : 0}
            width={road.orientation === 'vertical' ? road.width : scene.size.width}
            height={road.orientation === 'horizontal' ? road.width : scene.size.height}
          >
            <title>{road.id}</title>
          </rect>
        ))}
        {scene.parks.map((park) => (
          <circle key={park.id} className="atlas-park" cx={park.x} cy={park.y} r={9}>
            <title>{park.id}</title>
          </circle>
        ))}
        {scene.buildings.map((building) => (
          <g key={building.id}>
            <rect
              className={
                interactive.has(building.id)
                  ? 'atlas-building atlas-building--interactive'
                  : 'atlas-building'
              }
              x={building.x}
              y={building.y}
              width={building.width}
              height={building.height}
              data-testid={`atlas-building-${building.id}`}
            >
              <title>{`${building.archetype} · ${building.id}`}</title>
            </rect>
          </g>
        ))}
        {scene.interactionPoints.map((point) => (
          <g key={point.id}>
            <circle className="atlas-interaction" cx={point.x} cy={point.y} r={12}>
              <title>{point.label}</title>
            </circle>
            <text className="atlas-scene-label" x={point.x} y={point.y - 16}>
              {point.label}
            </text>
          </g>
        ))}
        <text className="atlas-scale-label" x={12} y={scene.size.height - 12}>
          {`${scene.size.width} × ${scene.size.height} unidades · zoom ${zoom}×`}
        </text>
      </g>
    </svg>
  );
}

export function GeographyAtlas(): JSX.Element {
  const [level, setLevel] = useState<Level>({ kind: 'national' });
  const [query, setQuery] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [scene, setScene] = useState<ExportedScene | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const drag = useRef<{ readonly x: number; readonly y: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const selectedProvince =
    level.kind === 'national'
      ? null
      : (ATLAS.provinces.find((province) => province.code === level.code) ??
        ATLAS.provinces.find((province) =>
          province.municipalities.some((item) => item.municipalityCode === level.code),
        ) ??
        null);
  const selectedSummary = level.kind === 'municipality' ? summaryOf(level.code) : null;

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    if (level.kind !== 'municipality') {
      setScene(null);
      setLoadError(null);
      return;
    }
    let active = true;
    setLoading(true);
    setLoadError(null);
    const summary = summaryOf(level.code);
    if (summary === null) {
      setLoading(false);
      setLoadError('El municipio no está en el atlas.');
      return;
    }
    void loadProvinceScenePack(summary.provinceCode)
      .then((bundle: SettlementSceneBundle) => {
        if (!active) return;
        const found = bundle.scenes.find((item) => item.sceneId === summary.sceneId) ?? null;
        if (found === null)
          setLoadError('La escena del municipio no está en el paquete provincial.');
        setScene(found);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadError(error instanceof Error ? error.message : 'No se pudo cargar la escena.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [level]);

  const baseBounds = useMemo<MapBounds>(() => {
    if (level.kind === 'municipality' && scene !== null) {
      return { x: 0, y: 0, width: scene.size.width, height: scene.size.height };
    }
    if (level.kind !== 'national' && selectedProvince !== null) {
      return paddedBounds(boundsOfPoints(selectedProvince.polygon.points), 0.06);
    }
    const all = [
      ...ATLAS.country.points,
      ...ATLAS.provinces.flatMap((province) => province.polygon.points),
    ];
    return paddedBounds(boundsOfPoints(all), 0.04);
  }, [level, scene, selectedProvince]);
  const viewBox = boundsToViewBox(baseBounds);

  useEffect(() => {
    setPan((current) => clampMapPan(current, baseBounds, zoom));
  }, [baseBounds, zoom]);

  const searchResults = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (term.length < 2) return [];
    const provinceMatches = ATLAS.provinces
      .filter((province) => province.name.toLowerCase().includes(term))
      .map((province) => ({
        key: `province-${province.code}`,
        label: province.name,
        detail: 'Provincia',
        code: province.code,
        kind: 'province' as const,
      }));
    const municipalityMatches = ATLAS.provinces.flatMap((province) =>
      province.municipalities
        .filter(
          (municipality) =>
            municipality.municipalityName.toLowerCase().includes(term) ||
            municipality.localityName.toLowerCase().includes(term),
        )
        .map((municipality) => ({
          key: `municipality-${municipality.municipalityCode}`,
          label: municipality.municipalityName,
          detail: `${province.name} · ${SETTLEMENT_LABEL[municipality.settlementType] ?? municipality.settlementType}`,
          code: municipality.municipalityCode,
          kind: 'municipality' as const,
        })),
    );
    return [...provinceMatches, ...municipalityMatches].slice(0, 8);
  }, [query]);

  const onPointerDown = (event: PointerEvent<SVGSVGElement>): void => {
    drag.current = { x: event.clientX, y: event.clientY };
    svgRef.current?.setPointerCapture?.(event.pointerId);
  };
  const onPointerUp = (event: PointerEvent<SVGSVGElement>): void => {
    drag.current = null;
    svgRef.current?.releasePointerCapture?.(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<SVGSVGElement>): void => {
    const start = drag.current;
    if (start === null || svgRef.current === null) return;
    const rect = svgRef.current.getBoundingClientRect();
    const dx = ((event.clientX - start.x) / Math.max(1, rect.width)) * baseBounds.width;
    const dy = ((event.clientY - start.y) / Math.max(1, rect.height)) * baseBounds.height;
    drag.current = { x: event.clientX, y: event.clientY };
    setPan((current) => clampMapPan({ x: current.x + dx, y: current.y + dy }, baseBounds, zoom));
  };
  const onKeyDown = (event: ReactKeyboardEvent<SVGSVGElement>): void => {
    const step = Math.max(baseBounds.width, baseBounds.height) * 0.08;
    const key = event.key;
    if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
      event.preventDefault();
      setPan((current) => {
        const next = {
          x: current.x + (key === 'ArrowLeft' ? step : key === 'ArrowRight' ? -step : 0),
          y: current.y + (key === 'ArrowUp' ? step : key === 'ArrowDown' ? -step : 0),
        };
        return clampMapPan(next, baseBounds, zoom);
      });
    } else if (key === '+' || key === '=') {
      event.preventDefault();
      setZoom((current) => Math.min(6, Number((current + 0.5).toFixed(1))));
    } else if (key === '-' || key === '_') {
      event.preventDefault();
      setZoom((current) => Math.max(1, Number((current - 0.5).toFixed(1))));
    } else if (key === '0' || key === 'Home') {
      event.preventDefault();
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  };

  const openProvince = (code: string): void => {
    setLevel({ kind: 'province', code });
  };
  const openMunicipality = (code: string): void => {
    setLevel({ kind: 'municipality', code });
  };

  return (
    <div className="geography-atlas" data-testid="geography-atlas">
      <p className="atlas-notice" data-testid="atlas-notice">
        {ATLAS.notice}
      </p>

      <div className="atlas-toolbar">
        <nav className="atlas-breadcrumb" aria-label="Niveles del mapa">
          <button
            type="button"
            className="link-action"
            onClick={() => setLevel({ kind: 'national' })}
          >
            Cuba
          </button>
          {selectedProvince !== null && (
            <>
              <span aria-hidden="true">›</span>
              <button
                type="button"
                className="link-action"
                onClick={() => openProvince(selectedProvince.code)}
              >
                {selectedProvince.name}
              </button>
            </>
          )}
          {selectedSummary !== null && (
            <>
              <span aria-hidden="true">›</span>
              <span>{selectedSummary.municipalityName}</span>
            </>
          )}
        </nav>
        <div className="atlas-zoom" role="group" aria-label="Zoom del mapa">
          <button
            type="button"
            className="atlas-zoom__button"
            onClick={() => setZoom((current) => Math.max(1, Number((current - 0.5).toFixed(1))))}
            aria-label="Alejar"
          >
            −
          </button>
          <output aria-live="polite">{`${zoom}×`}</output>
          <button
            type="button"
            className="atlas-zoom__button"
            onClick={() => setZoom((current) => Math.min(6, Number((current + 0.5).toFixed(1))))}
            aria-label="Acercar"
          >
            +
          </button>
          <button
            type="button"
            className="atlas-zoom__button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
          >
            Centrar
          </button>
        </div>
      </div>

      <div className="atlas-search">
        <label htmlFor="atlas-search-input">Buscar provincia o municipio</label>
        <input
          id="atlas-search-input"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Camagüey, Baracoa, Santa Clara…"
        />
        {searchResults.length > 0 && (
          <ul className="atlas-search__results" aria-label="Resultados de búsqueda">
            {searchResults.map((result) => (
              <li key={result.key}>
                <button
                  type="button"
                  onClick={() =>
                    result.kind === 'province'
                      ? openProvince(result.code)
                      : openMunicipality(result.code)
                  }
                >
                  <strong>{result.label}</strong>
                  <span>{result.detail}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="muted small" id="atlas-map-help">
        Arrastra con el puntero o usa las flechas. Las teclas más, menos y cero también controlan el
        zoom y el centrado. El desplazamiento se limita a los bordes del territorio.
      </p>
      <output className="nc-sr-only" aria-live="polite" data-testid="atlas-viewport-status">
        {`Zoom ${zoom}×; desplazamiento ${Math.round(pan.x)}, ${Math.round(pan.y)}`}
      </output>

      <div className="atlas-canvas">
        {level.kind === 'municipality' && scene !== null ? (
          <SceneMap
            scene={scene}
            zoom={zoom}
            pan={pan}
            svgRef={svgRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onKeyDown={onKeyDown}
          />
        ) : (
          <svg
            ref={svgRef}
            className="atlas-map"
            viewBox={viewBox}
            role="application"
            tabIndex={0}
            aria-label={
              level.kind === 'national'
                ? 'Mapa nacional del mundo de NÉMESIS CUBA. Usa las flechas para desplazar y más o menos para acercar y alejar.'
                : `Provincia de ${selectedProvince?.name ?? ''}. Usa las flechas para desplazar y más o menos para acercar y alejar.`
            }
            aria-describedby="atlas-map-help"
            data-testid="atlas-map"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={onKeyDown}
          >
            <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
              {level.kind === 'national' ? (
                <>
                  {ATLAS.features.map((feature) =>
                    'points' in feature.geometry ? (
                      <path
                        key={feature.id}
                        className={`atlas-feature atlas-feature--${feature.kind}`}
                        d={polygonPath(feature.geometry.points)}
                      >
                        <title>{feature.name}</title>
                      </path>
                    ) : (
                      <path
                        key={feature.id}
                        className="atlas-river"
                        d={polylinePath(feature.geometry)}
                      >
                        <title>{feature.name}</title>
                      </path>
                    ),
                  )}
                  {ATLAS.provinces.map((province) => (
                    <path
                      key={province.id}
                      className="atlas-province"
                      d={polygonPath(province.polygon.points)}
                      role="button"
                      tabIndex={0}
                      aria-label={`Abrir provincia ${province.name}`}
                      data-testid={`atlas-province-${province.code}`}
                      onClick={() => openProvince(province.code)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') openProvince(province.code);
                      }}
                    >
                      <title>{province.name}</title>
                    </path>
                  ))}
                  {ATLAS.routes.map((route) => {
                    const from = ATLAS.provinces
                      .flatMap((province) => province.municipalities)
                      .find(
                        (municipality) => municipality.municipalityId === route.fromMunicipalityId,
                      );
                    const to = ATLAS.provinces
                      .flatMap((province) => province.municipalities)
                      .find(
                        (municipality) => municipality.municipalityId === route.toMunicipalityId,
                      );
                    if (from === undefined || to === undefined) return null;
                    return (
                      <line
                        key={route.id}
                        className={`atlas-route atlas-route--${route.kind}`}
                        x1={from.anchor.x}
                        y1={from.anchor.y}
                        x2={to.anchor.x}
                        y2={to.anchor.y}
                      />
                    );
                  })}
                  {ATLAS.provinces.map((province) => (
                    <text
                      key={`label-${province.id}`}
                      className="atlas-province-label"
                      x={province.anchor.x}
                      y={province.anchor.y}
                    >
                      {province.name}
                    </text>
                  ))}
                </>
              ) : (
                <>
                  {selectedProvince !== null && (
                    <path
                      className="atlas-province atlas-province--selected"
                      d={polygonPath(selectedProvince.polygon.points)}
                    />
                  )}
                  {municipalityOfProvince(selectedProvince?.code ?? '').map((municipality) => (
                    <g key={municipality.municipalityCode}>
                      <circle
                        className="atlas-municipality"
                        cx={municipality.anchor.x}
                        cy={municipality.anchor.y}
                        r={2_400}
                        role="button"
                        tabIndex={0}
                        aria-label={`Abrir municipio ${municipality.municipalityName}`}
                        data-testid={`atlas-municipality-${municipality.municipalityCode}`}
                        onClick={() => openMunicipality(municipality.municipalityCode)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            openMunicipality(municipality.municipalityCode);
                          }
                        }}
                      >
                        <title>{municipality.municipalityName}</title>
                      </circle>
                      <text
                        className="atlas-municipality-label"
                        x={municipality.anchor.x + 3_500}
                        y={municipality.anchor.y}
                      >
                        {municipality.municipalityName}
                      </text>
                    </g>
                  ))}
                </>
              )}
            </g>
          </svg>
        )}
        {loading && (
          <div className="atlas-loading" role="status">
            <Spinner label="Cargando escena del municipio" />
          </div>
        )}
      </div>

      <ul className="atlas-legend" aria-label="Leyenda del mapa">
        <li>
          <span
            className="atlas-legend__swatch atlas-legend__swatch--province"
            aria-hidden="true"
          />
          Provincia
        </li>
        <li>
          <span className="atlas-legend__swatch atlas-legend__swatch--road" aria-hidden="true" />
          Carretera nacional
        </li>
        <li>
          <span className="atlas-legend__swatch atlas-legend__swatch--ferry" aria-hidden="true" />
          Ferri
        </li>
        <li>
          <span className="atlas-legend__swatch atlas-legend__swatch--air" aria-hidden="true" />
          Aviación
        </li>
        <li>
          <span
            className="atlas-legend__swatch atlas-legend__swatch--building"
            aria-hidden="true"
          />
          Edificio interactivo
        </li>
      </ul>

      {loadError !== null && (
        <p className="atlas-error" role="alert" data-testid="atlas-error">
          {loadError}
        </p>
      )}

      {selectedSummary !== null ? (
        <article className="atlas-detail" data-testid="atlas-detail">
          <header>
            <p className="muted small">{selectedSummary.localityName}</p>
            <h3>{selectedSummary.municipalityName}</h3>
          </header>
          <dl className="atlas-detail__facts">
            <div>
              <dt>Provincia</dt>
              <dd>{selectedSummary.provinceName}</dd>
            </div>
            <div>
              <dt>Tipo de asentamiento</dt>
              <dd>
                {SETTLEMENT_LABEL[selectedSummary.settlementType] ?? selectedSummary.settlementType}
              </dd>
            </div>
            <div>
              <dt>Código administrativo</dt>
              <dd>{selectedSummary.municipalityCode}</dd>
            </div>
            <div>
              <dt>Edificios</dt>
              <dd>{selectedSummary.counts.buildings}</dd>
            </div>
            <div>
              <dt>Interiores</dt>
              <dd>{selectedSummary.counts.interiorBuildings}</dd>
            </div>
            <div>
              <dt>Hash</dt>
              <dd>
                <code>{selectedSummary.contentHash.slice(0, 12)}</code>
              </dd>
            </div>
          </dl>
          <div className="atlas-detail__tags">
            {selectedSummary.environmentTags.map((tag) => (
              <Badge key={tag} tone="info">
                {ENVIRONMENT_LABEL[tag] ?? tag}
              </Badge>
            ))}
            <Badge tone="success">Mundo generado</Badge>
          </div>
        </article>
      ) : (
        <p className="muted small">
          Selecciona una provincia y después un municipio para ver su trama urbana.
        </p>
      )}
    </div>
  );
}
