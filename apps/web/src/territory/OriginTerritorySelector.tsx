import { useMemo, useState, type JSX } from 'react';
import { isOriginTerritoryId, type OriginTerritoryId } from '@nemesis/domain';
import { firstLevelTerritories, typeLabel } from './catalog';

export interface OriginSelection {
  readonly territoryId: OriginTerritoryId;
  readonly name: string;
  readonly type: 'province' | 'special-municipality';
}

export type OriginSubmitResult =
  { readonly ok: true } | { readonly ok: false; readonly message: string };

export interface OriginTerritorySelectorProps {
  readonly initialTerritoryId?: OriginTerritoryId | null;
  /**
   * Guarda la selección en el servidor. Si no se proporciona, el selector
   * funciona como vista previa y lo indica: no persiste nada.
   */
  readonly onSubmit?: (selection: OriginSelection) => Promise<OriginSubmitResult>;
  readonly disabled?: boolean;
}

const PROVINCES_LABEL = 'Provincias';
const SPECIAL_LABEL = 'Municipio especial';

/**
 * Selector de territorio de origen (doc 47).
 *
 * - Solo ofrece los 16 territorios de primer nivel.
 * - El municipio especial va en su propio grupo y no se presenta como provincia.
 * - Mantiene la selección y los campos si el guardado falla.
 * - El origen es un dato de procedencia: no es la ubicación actual del personaje
 *   y nunca la cambia.
 */
export function OriginTerritorySelector({
  initialTerritoryId = null,
  onSubmit,
  disabled = false,
}: OriginTerritorySelectorProps): JSX.Element {
  const territories = useMemo(() => firstLevelTerritories(), []);
  const provinces = territories.filter((territory) => territory.type === 'province');
  const special = territories.filter((territory) => territory.type === 'special-municipality');
  const [selectedId, setSelectedId] = useState<OriginTerritoryId | ''>(initialTerritoryId ?? '');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const selected = territories.find((territory) => territory.id === selectedId) ?? null;

  async function confirm(): Promise<void> {
    setError(null);
    setNotice(null);
    if (selected === null) {
      setError('Elige una provincia o el municipio especial.');
      return;
    }
    if (selected.type !== 'province' && selected.type !== 'special-municipality') {
      setError('El origen debe ser un territorio de primer nivel.');
      return;
    }
    if (!isOriginTerritoryId(selected.id)) {
      setError('El catálogo del cliente no reconoce ese territorio como origen válido.');
      return;
    }
    const selection: OriginSelection = {
      territoryId: selected.id,
      name: selected.name,
      type: selected.type,
    };
    if (onSubmit === undefined) {
      setNotice(
        `Seleccionado: ${selection.name}. Vista previa: este selector no está conectado a un guardado.`,
      );
      return;
    }
    setBusy(true);
    try {
      const result = await onSubmit(selection);
      if (result.ok) setNotice(`Origen guardado: ${selection.name}.`);
      else setError(result.message);
    } catch {
      // La selección se conserva para que el jugador no vuelva a elegir.
      setError('No se pudo guardar el origen. Tu selección sigue aquí; inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="origin-selector"
      data-testid="origin-selector"
      onSubmit={(event) => {
        event.preventDefault();
        void confirm();
      }}
    >
      <label className="origin-field">
        <span>Territorio de origen</span>
        <select
          data-testid="origin-select"
          value={selectedId}
          disabled={disabled || busy}
          onChange={(event) => {
            setSelectedId(isOriginTerritoryId(event.target.value) ? event.target.value : '');
            setError(null);
            setNotice(null);
          }}
        >
          <option value="">Selecciona un territorio…</option>
          <optgroup label={PROVINCES_LABEL}>
            {provinces.map((province) => (
              <option key={province.id} value={province.id}>
                {province.name}
              </option>
            ))}
          </optgroup>
          <optgroup label={SPECIAL_LABEL}>
            {special.map((territory) => (
              <option key={territory.id} value={territory.id}>
                {territory.name} ({typeLabel(territory.type).toLowerCase()})
              </option>
            ))}
          </optgroup>
        </select>
      </label>

      <p className="muted small">
        El origen describe de dónde procede tu personaje. No es tu ubicación actual: esa la decide
        el servidor cuando te mueves.
      </p>

      {error !== null && (
        <p className="inline-error" role="alert" data-testid="origin-error">
          {error}
        </p>
      )}
      {notice !== null && (
        <p className="inline-notice" data-testid="origin-notice">
          {notice}
        </p>
      )}

      <button type="submit" className="primary small" disabled={disabled || busy}>
        {busy ? 'Guardando…' : 'Confirmar origen'}
      </button>
    </form>
  );
}
