import { SettlementAtlas } from './SettlementAtlas';
import { useEffect, useMemo, useState, type JSX } from 'react';
import { errorLabel } from '../api/client';
import {
  availabilityLabels,
  availabilityOfId,
  countryTerritory,
  fichaOf,
  firstLevelTerritories,
  getTerritory,
  listMunicipalities,
  territoryPath,
  typeLabel,
  TERRITORY_CATALOG,
} from './catalog';
import { getCharacterOrigin } from './originApi';
import type { TerritoryFicha, TerritoryRecord } from './types';
import './territory.css';

type View =
  | { readonly kind: 'country' }
  | { readonly kind: 'province'; readonly id: string }
  | { readonly kind: 'special'; readonly id: string }
  | { readonly kind: 'municipality'; readonly id: string };

const SPECIAL_NOTE =
  'No es una provincia: pertenece directamente al país y cuenta como uno de los 168 municipios.';

function codeLabel(territory: TerritoryRecord): string {
  return territory.administrativeCode ?? '—';
}

function AvailabilityList({ ficha }: { readonly ficha: TerritoryFicha }): JSX.Element {
  const { availability } = ficha;
  const rows: { label: string; value: boolean; note: string }[] = [
    {
      label: 'Registrado en el catálogo',
      value: availability.registered,
      note: 'Nombre, código y jerarquía verificados contra la fuente administrativa. No implica contenido jugable.',
    },
    {
      label: 'Seleccionable como origen',
      value: availability.selectableAsOrigin,
      note: 'Doc 47: el origen se elige entre los 15 territorios provinciales y el municipio especial.',
    },
    {
      label: 'Contenido en desarrollo',
      value: availability.contentInDevelopment,
      note: 'Existe una escena o zona en construcción, todavía sin publicar ni verificar.',
    },
    {
      label: 'Contenido publicado',
      value: availability.publishedContent,
      note: 'Contenido cargable por el juego.',
    },
    {
      label: 'Escena jugable verificada',
      value: availability.verifiedPlayableScene,
      note: 'Solo se marca con pruebas reproducibles de navegación dentro del juego.',
    },
    {
      label: 'Retirado',
      value: availability.retired,
      note: 'Se conserva por historial; no se puede recorrer.',
    },
  ];
  return (
    <ul className="territory-availability" data-testid="territory-availability">
      {rows.map((row) => (
        <li key={row.label} className={row.value ? 'is-on' : 'is-off'}>
          <span aria-hidden="true">{row.value ? '✓' : '○'}</span>
          <div>
            <strong>{row.label}</strong>
            <small>{row.note}</small>
          </div>
        </li>
      ))}
    </ul>
  );
}

function FichaCard({
  ficha,
  onOpenTerritory,
}: {
  readonly ficha: TerritoryFicha;
  readonly onOpenTerritory: (id: string) => void;
}): JSX.Element {
  const isSpecial = ficha.territory.type === 'special-municipality';
  const isProvince = ficha.territory.type === 'province';
  return (
    <article className="panel territory-ficha" data-testid={`ficha-${ficha.territory.id}`}>
      <header className="territory-ficha__head">
        <span className="tag">{ficha.typeLabel}</span>
        <h3>{ficha.territory.name}</h3>
        <p className="muted small">
          Código administrativo <strong>{codeLabel(ficha.territory)}</strong> ·{' '}
          {ficha.path.map((step) => step.name).join(' › ')}
        </p>
      </header>

      {ficha.description !== null && <p className="small">{ficha.description}</p>}

      <dl className="territory-facts">
        <div>
          <dt>{isSpecial ? 'Relación administrativa' : 'Territorio superior'}</dt>
          <dd>
            {ficha.parent === null ? (
              '—'
            ) : isSpecial ? (
              'Depende directamente de Cuba; no pertenece a ninguna provincia'
            ) : (
              <button
                type="button"
                className="link-action"
                onClick={() => onOpenTerritory(ficha.parent?.id ?? '')}
              >
                {ficha.parent.name}
              </button>
            )}
          </dd>
        </div>
        {isSpecial && (
          <div>
            <dt>Lugar en el total nacional</dt>
            <dd>1 de los 168 municipios de Cuba</dd>
          </div>
        )}
        {isProvince && (
          <div>
            <dt>Municipios registrados</dt>
            <dd>{ficha.municipalityCount === null ? '—' : ficha.municipalityCount}</dd>
          </div>
        )}
        <div>
          <dt>Escenas vinculadas</dt>
          <dd>{ficha.scenes.length === 0 ? 'Ninguna todavía' : ficha.scenes.length}</dd>
        </div>
        <div>
          <dt>Contenido</dt>
          <dd>{availabilityLabels(ficha.availability).join(' · ')}</dd>
        </div>
      </dl>

      {ficha.territory.nameNote !== undefined && (
        <p className="territory-note">Nota de la fuente: {ficha.territory.nameNote}</p>
      )}

      {ficha.territory.administrativeCode && (
        <SettlementAtlas key={ficha.territory.id} code={ficha.territory.administrativeCode} />
      )}
      <h4 className="territory-subtitle">Escenas y disponibilidad</h4>
      {ficha.scenes.length === 0 ? (
        <p className="muted small">
          Este territorio está registrado en el catálogo, pero todavía no tiene una escena jugable.
          Estar registrado no significa poder entrar.
        </p>
      ) : (
        <ul className="territory-scenes">
          {ficha.scenes.map((scene) => (
            <li key={scene.sceneId} data-testid={`scene-${scene.sceneId}`}>
              <div className="territory-scenes__title">
                <strong>{scene.label}</strong>
                <span className="tag">{scene.environmentProfile}</span>
              </div>
              <small>{scene.note}</small>
              <span className="territory-scene-state">
                {scene.verified
                  ? 'Escena verificada'
                  : scene.published
                    ? 'Contenido publicado'
                    : scene.inDevelopment
                      ? 'En desarrollo'
                      : 'Sin publicar'}
                {scene.synthetic ? ' · geometría sintética' : ''}
              </span>
            </li>
          ))}
        </ul>
      )}

      <AvailabilityList ficha={ficha} />
    </article>
  );
}

/**
 * Ficha de consulta del origen guardado.
 *
 * El origen es un dato histórico e inmutable para el jugador. El único lugar
 * donde se elige es el onboarding de personaje; aquí solo se muestra lo que ya
 * está guardado y no se ofrece ninguna forma de cambiarlo.
 */
function OriginFicha(): JSX.Element {
  const [originId, setOriginId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadNote, setLoadNote] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getCharacterOrigin()
      .then((view) => {
        if (!active) return;
        setOriginId(view.originTerritoryId);
        setLoaded(true);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadNote(`No se pudo leer el origen guardado: ${errorLabel(error)}`);
        setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const territory = originId === null ? null : getTerritory(originId);

  return (
    <div data-testid="origin-ficha">
      <p className="muted small">
        El origen describe de dónde procede tu personaje. No es tu ubicación actual. Se elige una
        sola vez al crear el personaje y no se puede cambiar desde el juego.
      </p>
      {!loaded && <p className="muted small">Leyendo el origen guardado…</p>}
      {loadNote !== null && (
        <p className="muted small" data-testid="origin-load-note">
          {loadNote}
        </p>
      )}
      {loaded && loadNote === null && (
        <p className="small" data-testid="origin-saved">
          {territory === null ? (
            'Tu personaje todavía no tiene un territorio de origen.'
          ) : (
            <>
              Origen guardado: <strong>{territory.name}</strong> (
              {typeLabel(territory.type).toLowerCase()}).
            </>
          )}
        </p>
      )}
    </div>
  );
}

function CountryView({ onOpen }: { readonly onOpen: (id: string) => void }): JSX.Element {
  const firstLevel = firstLevelTerritories();
  const provinces = firstLevel.filter((territory) => territory.type === 'province');
  const special = firstLevel.find((territory) => territory.type === 'special-municipality') ?? null;
  const country = countryTerritory();
  const { counts } = TERRITORY_CATALOG;

  return (
    <div data-testid="territory-national">
      <section className="page-heading">
        <p className="eyebrow">Catálogo territorial · {TERRITORY_CATALOG.contentVersion}</p>
        <h2>{country?.name ?? 'Cuba'}</h2>
        <SettlementAtlas code="capitals" />
        <p className="muted small">
          {counts.provinces} provincias y 1 municipio especial. {counts.municipalities} municipios
          provinciales más el municipio especial: {counts.municipalitiesIncludingSpecial} en total.
        </p>
      </section>

      <p className="territory-notice" role="note">
        {TERRITORY_CATALOG.notice} Estar registrado en el catálogo no equivale a tener contenido en
        desarrollo ni a disponer de una zona jugable verificada.
      </p>

      <section className="panel">
        <div className="panel-heading">
          <h3>Provincias</h3>
          <span className="tag" data-testid="province-count">
            {provinces.length} provincias
          </span>
        </div>
        <ul className="territory-grid">
          {provinces.map((province) => {
            const ficha = fichaOf(province.id);
            return (
              <li key={province.id}>
                <button
                  type="button"
                  className="territory-card"
                  data-testid={`province-${province.id}`}
                  onClick={() => onOpen(province.id)}
                >
                  <span className="territory-card__code">{codeLabel(province)}</span>
                  <strong>{province.name}</strong>
                  <small>
                    {ficha?.municipalityCount ?? 0} municipios ·{' '}
                    {ficha === null ? '' : availabilityLabels(ficha.availability).join(' · ')}
                  </small>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {special !== null && (
        <section className="panel territory-special" data-testid="special-municipality-card">
          <div className="panel-heading">
            <h3>Municipio especial</h3>
            <span className="tag">{codeLabel(special)}</span>
          </div>
          <p className="muted small">
            El municipio especial no se agrupa con las provincias: depende directamente de Cuba y
            cuenta como uno de los 168 municipios.
          </p>
          <button
            type="button"
            className="territory-card territory-card--special"
            data-testid={`special-${special.id}`}
            onClick={() => onOpen(special.id)}
          >
            <span className="territory-card__code">{codeLabel(special)}</span>
            <strong>{special.name}</strong>
            <small>{SPECIAL_NOTE}</small>
          </button>
        </section>
      )}

      <details className="panel territory-origin-preview">
        <summary>Territorio de origen del personaje</summary>
        <OriginFicha />
      </details>
    </div>
  );
}

function TerritoryNotFound({
  id,
  onBack,
}: {
  readonly id: string;
  readonly onBack: () => void;
}): JSX.Element {
  return (
    <section className="panel">
      <p className="inline-error">No se encontró el territorio {id} en el catálogo.</p>
      <button type="button" className="ghost small" onClick={onBack}>
        Volver a Cuba
      </button>
    </section>
  );
}

/**
 * Ficha específica del municipio especial: ni provincia ni contenedor de
 * municipios subordinados. Su relación con Cuba es directa y cuenta como uno
 * de los 168 municipios del país.
 */
function SpecialMunicipalityView({
  id,
  onOpen,
  onBackToCountry,
}: {
  readonly id: string;
  readonly onOpen: (id: string) => void;
  readonly onBackToCountry: () => void;
}): JSX.Element {
  const ficha = fichaOf(id);
  if (ficha === null || ficha.territory.type !== 'special-municipality') {
    return <TerritoryNotFound id={id} onBack={onBackToCountry} />;
  }
  return (
    <div data-testid="territory-special">
      <button
        type="button"
        className="ghost small"
        data-testid="territory-back"
        onClick={onBackToCountry}
      >
        ‹ Cuba
      </button>

      <section className="panel territory-special-intro">
        <span className="tag">Municipio especial</span>
        <h2>{ficha.territory.name}</h2>
        <p className="small">
          Es un <strong>municipio especial</strong> de Cuba. No es una provincia.
        </p>
        <p className="small">
          Su relación con el país es directa: depende de Cuba y no de ninguna provincia.
        </p>
        <p className="small">
          Cuenta como <strong>uno de los 168 municipios</strong> del país: 167 municipios
          provinciales más este municipio especial. No contiene municipios subordinados.
        </p>
      </section>

      <FichaCard ficha={ficha} onOpenTerritory={onOpen} />
    </div>
  );
}

function ProvinceView({
  id,
  onOpen,
  onBackToCountry,
}: {
  readonly id: string;
  readonly onOpen: (id: string) => void;
  readonly onBackToCountry: () => void;
}): JSX.Element {
  const ficha = fichaOf(id);
  if (ficha === null || ficha.territory.type !== 'province') {
    return <TerritoryNotFound id={id} onBack={onBackToCountry} />;
  }
  const municipalities = listMunicipalities(id);
  return (
    <div data-testid="territory-province">
      <button
        type="button"
        className="ghost small"
        data-testid="territory-back"
        onClick={onBackToCountry}
      >
        ‹ Cuba
      </button>
      <FichaCard ficha={ficha} onOpenTerritory={onOpen} />
      <section className="panel">
        <div className="panel-heading">
          <h3>Municipios</h3>
          <span className="tag" data-testid="municipality-count">
            {municipalities.length}
          </span>
        </div>
        {municipalities.length === 0 ? (
          <p className="muted small">La provincia no tiene municipios registrados.</p>
        ) : (
          <ul className="territory-grid">
            {municipalities.map((municipality) => (
              <li key={municipality.id}>
                <button
                  type="button"
                  className="territory-card"
                  data-testid={`municipality-${municipality.id}`}
                  onClick={() => onOpen(municipality.id)}
                >
                  <span className="territory-card__code">{codeLabel(municipality)}</span>
                  <strong>{municipality.name}</strong>
                  <small>{availabilityLabels(availabilityOfId(municipality.id)).join(' · ')}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function MunicipalityView({
  id,
  onOpen,
  onBack,
}: {
  readonly id: string;
  readonly onOpen: (id: string) => void;
  readonly onBack: () => void;
}): JSX.Element {
  const ficha = fichaOf(id);
  if (ficha === null || ficha.territory.type !== 'municipality') {
    return <TerritoryNotFound id={id} onBack={onBack} />;
  }
  return (
    <div data-testid="territory-municipality">
      <button type="button" className="ghost small" data-testid="territory-back" onClick={onBack}>
        ‹ {ficha.parent?.name ?? 'Atrás'}
      </button>
      <FichaCard ficha={ficha} onOpenTerritory={onOpen} />
    </div>
  );
}

/**
 * Explorador nacional: país, provincias, municipio especial y municipios.
 * Reutilizable en móvil y escritorio; no usa polígonos porque el catálogo no
 * tiene geometría administrativa y no se inventa.
 */
export function TerritoryExplorer(): JSX.Element {
  const [view, setView] = useState<View>({ kind: 'country' });

  const openTerritory = useMemo(
    () => (id: string) => {
      const territory = getTerritory(id);
      if (territory === null) return;
      if (territory.type === 'municipality') setView({ kind: 'municipality', id });
      else if (territory.type === 'country') setView({ kind: 'country' });
      else if (territory.type === 'special-municipality') setView({ kind: 'special', id });
      else setView({ kind: 'province', id });
    },
    [],
  );

  const backToCountry = useMemo(() => () => setView({ kind: 'country' }), []);
  const backToProvince = useMemo(
    () => () => {
      const provinceId = view.kind === 'municipality' ? territoryPath(view.id)[1]?.id : undefined;
      setView(
        provinceId === undefined ? { kind: 'country' } : { kind: 'province', id: provinceId },
      );
    },
    [view],
  );

  // El municipio especial cuelga directamente de Cuba: su ruta no incluye
  // ningún paso provincial intermedio.
  const parentStep = view.kind === 'municipality' ? (territoryPath(view.id)[1] ?? null) : null;

  return (
    <div className="app-scroll territory-app" data-testid="territory-explorer">
      {view.kind !== 'country' && (
        <nav className="territory-breadcrumb" aria-label="Ruta territorial">
          <button type="button" className="link-action" onClick={backToCountry}>
            Cuba
          </button>
          {parentStep !== null && (
            <>
              <span aria-hidden="true">›</span>
              {view.kind === 'municipality' ? (
                <button
                  type="button"
                  className="link-action"
                  onClick={() => setView({ kind: 'province', id: parentStep.id })}
                >
                  {parentStep.name}
                </button>
              ) : (
                <span>{parentStep.name}</span>
              )}
            </>
          )}
          <span aria-hidden="true">›</span>
          <span>{getTerritory(view.id)?.name ?? typeLabel('municipality')}</span>
        </nav>
      )}

      {view.kind === 'country' && <CountryView onOpen={openTerritory} />}
      {view.kind === 'province' && (
        <ProvinceView id={view.id} onOpen={openTerritory} onBackToCountry={backToCountry} />
      )}
      {view.kind === 'special' && (
        <SpecialMunicipalityView
          id={view.id}
          onOpen={openTerritory}
          onBackToCountry={backToCountry}
        />
      )}
      {view.kind === 'municipality' && (
        <MunicipalityView id={view.id} onOpen={openTerritory} onBack={backToProvince} />
      )}
    </div>
  );
}
