import { useMemo, useState, type JSX } from 'react';
import {
  TERRITORY_CATALOG,
  availabilityLabels,
  fichaOf,
  firstLevelTerritories,
  getTerritory,
  listMunicipalities,
  typeLabel,
  type TerritoryRecord,
} from '@nemesis/territory';
import { useQuery, useRouter } from '../../app/router';
import { ROUTES } from '../../app/routes';
import { Badge, Card } from '../../ui';
import { ActionLink } from '../../app/components/ActionLink';
import { Callout, PageHero, Section } from '../components/content';
import { GeographyAtlas } from '../../geography/GeographyAtlas';

function availabilityTone(labels: readonly string[]): 'success' | 'warning' | 'info' {
  if (labels.includes('Escena verificada')) return 'success';
  if (labels.includes('Contenido en desarrollo')) return 'warning';
  return 'info';
}

function TerritoryListItem({
  territory,
  active,
  onSelect,
}: {
  readonly territory: TerritoryRecord;
  readonly active: boolean;
  readonly onSelect: (id: string) => void;
}): JSX.Element {
  const labels = availabilityLabels(
    fichaOf(territory.id)?.availability ?? {
      registered: true,
      selectableAsOrigin: false,
      contentInDevelopment: false,
      publishedContent: false,
      verifiedPlayableScene: false,
      retired: false,
    },
  );
  return (
    <li>
      <button
        type="button"
        className={active ? 'territory-item territory-item--active' : 'territory-item'}
        aria-pressed={active}
        onClick={() => onSelect(territory.id)}
      >
        <span className="territory-item__name">{territory.name}</span>
        <span className="territory-item__meta">
          {typeLabel(territory.type)}
          {territory.administrativeCode !== null && ` · ${territory.administrativeCode}`}
        </span>
        <Badge tone={availabilityTone(labels)}>{labels[0]}</Badge>
      </button>
    </li>
  );
}

export function WorldPage(): JSX.Element {
  const { navigate } = useRouter();
  const query = useQuery();
  const [search, setSearch] = useState('');
  const requested = query.get('t') ?? 'cu';
  const selected = getTerritory(requested) ?? getTerritory('cu');
  const ficha = selected === null ? null : fichaOf(selected.id);
  const firstLevel = firstLevelTerritories();
  const municipalities = selected?.type === 'province' ? listMunicipalities(selected.id) : [];

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (term === '') return firstLevel;
    return firstLevel.filter((territory) => territory.name.toLowerCase().includes(term));
  }, [firstLevel, search]);

  function select(id: string): void {
    navigate(`${ROUTES.world}?t=${encodeURIComponent(id)}`);
  }

  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Mundo y territorios"
        title="Cuba, provincia a provincia"
        lead={`Catálogo administrativo con ${TERRITORY_CATALOG.counts.records} registros: ${TERRITORY_CATALOG.counts.provinces} provincias, ${TERRITORY_CATALOG.counts.municipalities} municipios y el municipio especial. Estar registrado no significa ser jugable.`}
        meta={
          <>
            <Badge tone="info">Catálogo v{TERRITORY_CATALOG.contentVersion}</Badge>
            <span>{TERRITORY_CATALOG.notice}</span>
          </>
        }
      />

      <Callout tone="warning" title="Sin fronteras oficiales:">
        este catálogo contiene nombres, códigos y jerarquía administrativa. El atlas inferior usa
        geometría GAME_GENERATED inspirada en Cuba: no reproduce límites oficiales ni calles reales.
      </Callout>

      <div className="world-layout" data-testid="territory-explorer">
        <section className="world-panel" aria-label="Listado de territorios">
          <div className="world-panel__head">
            <h2>Territorios de primer nivel</h2>
            <label className="world-search">
              <span className="nc-sr-only">Buscar provincia o municipio especial</span>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar provincia…"
              />
            </label>
          </div>
          {filtered.length === 0 ? (
            <p className="muted">No hay provincias que coincidan con «{search}».</p>
          ) : (
            <ul className="territory-list">
              {filtered.map((territory) => (
                <TerritoryListItem
                  key={territory.id}
                  territory={territory}
                  active={territory.id === selected?.id}
                  onSelect={select}
                />
              ))}
            </ul>
          )}
        </section>

        <section className="world-detail" aria-live="polite">
          {ficha === null ? (
            <Card>
              <h2>Territorio no encontrado</h2>
              <p>El identificador no pertenece al catálogo.</p>
              <ActionLink to={ROUTES.world}>Volver a Cuba</ActionLink>
            </Card>
          ) : (
            <>
              <div className="world-detail__head">
                <div>
                  <p className="muted">{ficha.path.map((entry) => entry.name).join(' › ')}</p>
                  <h2>{ficha.territory.name}</h2>
                  <p className="muted">
                    {ficha.typeLabel}
                    {ficha.territory.administrativeCode !== null &&
                      ` · código ${ficha.territory.administrativeCode}`}
                  </p>
                </div>
                <Badge tone={availabilityTone(availabilityLabels(ficha.availability))}>
                  {availabilityLabels(ficha.availability).join(' · ')}
                </Badge>
              </div>

              <p>{ficha.description}</p>

              <dl className="detail-grid">
                <div>
                  <dt>Estado del registro</dt>
                  <dd>{ficha.territory.status}</dd>
                </div>
                <div>
                  <dt>Municipios</dt>
                  <dd>
                    {ficha.municipalityCount === null ? 'No aplica' : ficha.municipalityCount}
                  </dd>
                </div>
                <div>
                  <dt>Seleccionable como origen</dt>
                  <dd>{ficha.availability.selectableAsOrigin ? 'Sí' : 'No'}</dd>
                </div>
                <div>
                  <dt>Escenas del juego</dt>
                  <dd>{ficha.scenes.length}</dd>
                </div>
              </dl>

              {ficha.scenes.length > 0 && (
                <div className="scene-list">
                  <h3>Escenas vinculadas</h3>
                  {ficha.scenes.map((scene) => (
                    <Card key={scene.sceneId} className="scene-card">
                      <div className="feature-card__head">
                        <h4>{scene.label}</h4>
                        <Badge tone={scene.verified ? 'success' : 'warning'}>
                          {scene.verified
                            ? 'Verificada'
                            : scene.inDevelopment
                              ? 'En desarrollo'
                              : 'No publicada'}
                        </Badge>
                      </div>
                      <p>{scene.note}</p>
                      <p className="muted">
                        Perfil ambiental {scene.environmentProfile} ·{' '}
                        {scene.synthetic
                          ? 'Geometría sintética, no cartografía real'
                          : 'Geometría verificada'}
                      </p>
                    </Card>
                  ))}
                </div>
              )}

              {municipalities.length > 0 && (
                <div className="municipality-block">
                  <h3>Municipios de {ficha.territory.name}</h3>
                  <ul className="municipality-list">
                    {municipalities.map((municipality) => (
                      <li key={municipality.id}>
                        <button
                          type="button"
                          className="municipality-button"
                          onClick={() => select(municipality.id)}
                        >
                          <span>{municipality.name}</span>
                          <span className="muted">
                            {municipality.administrativeCode ?? 'sin código'}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {selected?.type === 'municipality' && (
                <p className="muted">
                  Municipio registrado. No implica escena jugable: la disponibilidad se declara por
                  escena.
                </p>
              )}

              {ficha.source !== null && (
                <p className="muted">
                  Fuente: {ficha.source.title} — {ficha.source.publisher} ({ficha.source.url}),
                  consulta {ficha.source.accessDate}.
                </p>
              )}
            </>
          )}
        </section>
      </div>

      <Section eyebrow="Atlas del mundo" title="Mapa nacional, provincial y urbano" tone="sunken">
        <GeographyAtlas />
      </Section>

      <Section eyebrow="Estados" title="Cómo leer la disponibilidad" tone="sunken">
        <ul className="legend-list">
          <li>
            <Badge tone="success">Escena verificada</Badge> Existe una escena con pruebas
            reproducibles de navegación.
          </li>
          <li>
            <Badge tone="warning">Contenido en desarrollo</Badge> Hay una escena declarada, pero no
            está verificada.
          </li>
          <li>
            <Badge tone="info">Solo registro administrativo</Badge> El territorio existe en el
            catálogo, pero no tiene contenido jugable.
          </li>
        </ul>
        <p className="muted">
          La selección de origen del personaje acepta provincias y el municipio especial, y exige un
          municipio coherente cuando la provincia los tiene.
        </p>
      </Section>
    </div>
  );
}
