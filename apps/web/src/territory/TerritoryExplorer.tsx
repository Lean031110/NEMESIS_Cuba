import { useMemo, useState, type JSX } from 'react';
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
import { OriginTerritorySelector } from './OriginTerritorySelector';
import type { TerritoryFicha, TerritoryRecord } from './types';
import './territory.css';

type View =
  | { readonly kind: 'country' }
  | { readonly kind: 'province'; readonly id: string }
  | { readonly kind: 'municipality'; readonly id: string };

const SPECIAL_NOTE =
  'No es una provincia: pertenece al país y cuenta como uno de los 168 municipios.';

function codeLabel(territory: TerritoryRecord): string {
  return territory.administrativeCode ?? '—';
}

function AvailabilityList({ ficha }: { readonly ficha: TerritoryFicha }): JSX.Element {
  const { availability } = ficha;
  const rows: { label: string; value: boolean; note: string }[] = [
    {
      label: 'Registrado en el catálogo',
      value: availability.registered,
      note: 'Nombre, código y jerarquía verificados contra la fuente administrativa.',
    },
    {
      label: 'Seleccionable como origen',
      value: availability.selectableAsOrigin,
      note: 'Doc 47: el origen se elige entre los 15 territorios y el municipio especial.',
    },
    {
      label: 'Contenido en desarrollo',
      value: availability.contentInDevelopment,
      note: 'Existe una escena o zona en construcción, todavía sin publicar.',
    },
    {
      label: 'Contenido publicado',
      value: availability.publishedContent,
      note: 'Contenido cargable por el juego.',
    },
    {
      label: 'Escena jugable verificada',
      value: availability.verifiedPlayableScene,
      note: 'Solo se marca con pruebas reproducibles de navegación.',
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
          <dt>Territorio superior</dt>
          <dd>
            {ficha.parent === null ? (
              '—'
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
        <div>
          <dt>
            {ficha.territory.type === 'special-municipality'
              ? 'Municipios propios'
              : 'Municipios registrados'}
          </dt>
          <dd>{ficha.municipalityCount === null ? '—' : ficha.municipalityCount}</dd>
        </div>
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

      <h4 className="territory-subtitle">Escenas y disponibilidad</h4>
      {ficha.scenes.length === 0 ? (
        <p className="muted small">
          Este territorio se puede consultar, pero todavía no tiene una escena jugable. Estar
          registrado no significa poder entrar.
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

      <footer className="territory-source">
        {ficha.source === null ? (
          <span className="muted small">Fuente no declarada.</span>
        ) : (
          <span className="muted small">
            Fuente: {ficha.source.publisher}. {ficha.source.title}. Consulta{' '}
            {ficha.source.accessDate}. Catálogo {TERRITORY_CATALOG.contentVersion} · hash{' '}
            {TERRITORY_CATALOG.contentHash.slice(0, 12)}…
          </span>
        )}
      </footer>
    </article>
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
        <p className="muted small">
          {counts.provinces} provincias y 1 municipio especial.{' '}
          {counts.municipalitiesIncludingSpecial} municipios en total, con sus códigos y su
          jerarquía.
        </p>
      </section>

      <p className="territory-notice" role="note">
        {TERRITORY_CATALOG.notice}
      </p>

      <section className="panel">
        <div className="panel-heading">
          <h3>Provincias</h3>
          <span className="tag" data-testid="territory-first-level">
            {firstLevel.length} territorios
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
          <button
            type="button"
            className="territory-card territory-card--special"
            data-testid={`province-${special.id}`}
            onClick={() => onOpen(special.id)}
          >
            <span className="territory-card__code">{codeLabel(special)}</span>
            <strong>{special.name}</strong>
            <small>{SPECIAL_NOTE}</small>
          </button>
        </section>
      )}

      <details className="panel territory-origin-preview">
        <summary>Vista previa: selector de territorio de origen</summary>
        <p className="muted small">
          El documento 47 pide este selector durante la creación del personaje. Hoy el registro crea
          la cuenta y el personaje sin territorio de origen y el contrato del servidor no tiene ese
          campo: aquí puedes probar el selector, pero no guarda nada.
        </p>
        <OriginTerritorySelector />
      </details>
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
  const municipalities = listMunicipalities(id);
  if (ficha === null) {
    return (
      <section className="panel">
        <p className="inline-error">No se encontró el territorio {id} en el catálogo.</p>
        <button type="button" className="ghost small" onClick={onBackToCountry}>
          Volver a Cuba
        </button>
      </section>
    );
  }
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
          <p className="muted small">Este territorio de primer nivel no contiene municipios.</p>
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
  if (ficha === null) {
    return (
      <section className="panel">
        <p className="inline-error">No se encontró el municipio {id} en el catálogo.</p>
        <button type="button" className="ghost small" onClick={onBack}>
          Volver
        </button>
      </section>
    );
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

  return (
    <div className="app-scroll territory-app" data-testid="territory-explorer">
      {view.kind !== 'country' && (
        <nav className="territory-breadcrumb" aria-label="Ruta territorial">
          <button type="button" className="link-action" onClick={backToCountry}>
            Cuba
          </button>
          {view.kind === 'municipality' && (
            <>
              <span aria-hidden="true">›</span>
              <button
                type="button"
                className="link-action"
                onClick={() => {
                  const provinceId = territoryPath(view.id)[1]?.id;
                  if (provinceId !== undefined) setView({ kind: 'province', id: provinceId });
                }}
              >
                {getTerritory(territoryPath(view.id)[1]?.id ?? '')?.name ?? 'Provincia'}
              </button>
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
      {view.kind === 'municipality' && (
        <MunicipalityView id={view.id} onOpen={openTerritory} onBack={backToProvince} />
      )}
    </div>
  );
}
