import { useCallback, useState, type FormEvent, type JSX } from 'react';
import { publicApi, portalErrorMessage } from '../../api/publicApi';
import { useApi } from '../../api/useApi';
import { ActionLink } from '../../app/components/ActionLink';
import { useQuery } from '../../app/router';
import { ROUTES } from '../../app/routes';
import { useSession } from '../../session/SessionProvider';
import { Badge, Button, Card, Field, StatusBanner } from '../../ui';
import {
  Breadcrumbs,
  EmptyBlock,
  ErrorBlock,
  formatTimestamp,
  LoadingBlock,
  PageHero,
  Section,
} from '../components/content';

const CATEGORIES = [
  { id: 'visual', label: 'Error visual' },
  { id: 'funcionamiento', label: 'Fallo de funcionamiento' },
  { id: 'acceso', label: 'Problema de acceso' },
  { id: 'jugabilidad', label: 'Error de jugabilidad' },
  { id: 'rendimiento', label: 'Problema de rendimiento' },
  { id: 'seguridad', label: 'Problema de seguridad' },
  { id: 'conducta', label: 'Abuso o conducta inapropiada' },
] as const;

const STATUS_LABEL: Record<string, string> = {
  open: 'Abierto',
  triaged: 'En revisión',
  resolved: 'Resuelto',
  closed: 'Cerrado',
};

function deviceGuess(): string {
  if (typeof navigator === 'undefined') return '';
  const platform = navigator.platform ?? '';
  const mobile = /Mobi|Android/i.test(navigator.userAgent);
  return `${platform}${mobile ? ' (móvil)' : ' (escritorio)'}`.slice(0, 120);
}

function browserGuess(): string {
  if (typeof navigator === 'undefined') return '';
  const agent = navigator.userAgent;
  const match =
    /(Firefox|Edg|Chrome|Safari)\/([0-9.]+)/.exec(agent) ??
    /(Version)\/([0-9.]+).*Safari/.exec(agent);
  return match === null ? agent.slice(0, 120) : `${match[1]} ${match[2]}`;
}

export function ReportPage(): JSX.Element {
  const { session } = useSession();
  const query = useQuery();
  const reference = query.get('ref');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ trackingCode: string; createdAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const authenticated = session !== null && session !== undefined;

  const ownLoad = useCallback(
    (signal: AbortSignal) =>
      authenticated
        ? publicApi.ownReports(signal)
        : Promise.resolve({ ok: true as const, data: [] as const }),
    [authenticated],
  );
  const own = useApi(ownLoad, [authenticated]);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const value = (key: string): string | null => {
      const raw = String(form.get(key) ?? '').trim();
      return raw === '' ? null : raw;
    };
    setBusy(true);
    setError(null);
    setReceipt(null);
    const result = await publicApi.createReport({
      category: String(form.get('category') ?? ''),
      title: String(form.get('title') ?? ''),
      description: String(form.get('description') ?? ''),
      steps: value('steps'),
      expected: value('expected'),
      actual: value('actual'),
      device: value('device'),
      browser: value('browser'),
    });
    setBusy(false);
    if (result.ok) {
      setReceipt({ trackingCode: result.data.trackingCode, createdAt: result.data.createdAt });
      formElement.reset();
      own.reload();
    } else {
      setError(portalErrorMessage(result));
    }
  }

  async function copyCode(): Promise<void> {
    if (receipt === null) return;
    try {
      await navigator.clipboard.writeText(receipt.trackingCode);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="portal-page">
      <Breadcrumbs
        items={[
          { label: 'Inicio', to: ROUTES.home },
          { label: 'Comunidad', to: ROUTES.community },
          { label: 'Reportar' },
        ]}
      />
      <PageHero
        eyebrow="Reportes"
        title="Reportar un problema"
        lead="Los reportes son privados: nunca se convierten en publicaciones públicas. Reciben un código de seguimiento y los revisa el equipo autorizado."
      />

      {reference !== null && (
        <StatusBanner tone="info">
          Reportas una referencia: <strong>{reference}</strong>. Describe el problema y, si puedes,
          incluye los pasos para reproducirlo.
        </StatusBanner>
      )}

      {!authenticated ? (
        <EmptyBlock
          title="Inicia sesión para reportar"
          text="Los reportes requieren identidad para poder responderte y evitar abusos. Tu correo no se publica."
          action={
            <ActionLink variant="primary" to={ROUTES.login}>
              Entrar
            </ActionLink>
          }
        />
      ) : (
        <Section eyebrow="Formulario" title="Detalles del problema">
          <Card>
            <form className="form-grid" onSubmit={(event) => void submit(event)}>
              {error !== null && <StatusBanner tone="danger">{error}</StatusBanner>}
              {receipt !== null && (
                <StatusBanner tone="success">
                  Reporte recibido. Código de seguimiento:{' '}
                  <strong className="mono">{receipt.trackingCode}</strong>. Guárdalo para consultar
                  el estado.{' '}
                  <Button size="sm" variant="quiet" onClick={() => void copyCode()}>
                    {copied ? 'Copiado' : 'Copiar código'}
                  </Button>
                </StatusBanner>
              )}
              <Field id="report-category" label="Categoría">
                {(control) => (
                  <select {...control} name="category" defaultValue="funcionamiento">
                    {CATEGORIES.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field id="report-title" label="Título" hint="Entre 6 y 140 caracteres.">
                {(control) => (
                  <input
                    {...control}
                    name="title"
                    required
                    minLength={6}
                    maxLength={140}
                    defaultValue={reference === null ? '' : `Problema en ${reference}`}
                  />
                )}
              </Field>
              <Field
                id="report-description"
                label="Descripción"
                hint="Entre 20 y 6000 caracteres. No incluyas datos personales."
              >
                {(control) => (
                  <textarea
                    {...control}
                    name="description"
                    rows={5}
                    required
                    minLength={20}
                    maxLength={6000}
                  />
                )}
              </Field>
              <Field id="report-steps" label="Pasos para reproducir" hint="Opcional.">
                {(control) => <textarea {...control} name="steps" rows={3} maxLength={4000} />}
              </Field>
              <div className="form-row">
                <Field id="report-expected" label="Resultado esperado" hint="Opcional.">
                  {(control) => <textarea {...control} name="expected" rows={2} maxLength={2000} />}
                </Field>
                <Field id="report-actual" label="Resultado obtenido" hint="Opcional.">
                  {(control) => <textarea {...control} name="actual" rows={2} maxLength={2000} />}
                </Field>
              </div>
              <div className="form-row">
                <Field id="report-device" label="Dispositivo" hint="Opcional. Puedes editarlo.">
                  {(control) => (
                    <input
                      {...control}
                      name="device"
                      maxLength={120}
                      defaultValue={deviceGuess()}
                    />
                  )}
                </Field>
                <Field id="report-browser" label="Navegador" hint="Opcional. Puedes editarlo.">
                  {(control) => (
                    <input
                      {...control}
                      name="browser"
                      maxLength={120}
                      defaultValue={browserGuess()}
                    />
                  )}
                </Field>
              </div>
              <p className="muted">
                No se admite subir capturas todavía: no existe un almacenamiento seguro configurado.
                Descríbelo con el mayor detalle posible.
              </p>
              <Button type="submit" variant="primary" loading={busy}>
                Enviar reporte
              </Button>
            </form>
          </Card>
        </Section>
      )}

      {authenticated && (
        <Section eyebrow="Seguimiento" title="Mis reportes" tone="sunken">
          {own.state.status === 'loading' && <LoadingBlock label="Cargando tus reportes…" />}
          {own.state.status === 'error' && (
            <ErrorBlock failure={own.state.failure} onRetry={own.reload} />
          )}
          {own.state.status === 'ready' &&
            (own.state.data.length === 0 ? (
              <EmptyBlock
                title="No has enviado reportes"
                text="Cuando envíes uno, aparecerá aquí con su código y estado."
              />
            ) : (
              <ul className="report-list">
                {own.state.data.map((report) => (
                  <li key={report.trackingCode}>
                    <Card>
                      <div className="feature-card__head">
                        <div>
                          <h3 className="mono">{report.trackingCode}</h3>
                          <p>{report.title}</p>
                        </div>
                        <Badge tone={report.status === 'open' ? 'warning' : 'info'}>
                          {STATUS_LABEL[report.status] ?? report.status}
                        </Badge>
                      </div>
                      <p className="muted">
                        {report.category} · {formatTimestamp(report.createdAt)}
                      </p>
                    </Card>
                  </li>
                ))}
              </ul>
            ))}
        </Section>
      )}
    </div>
  );
}
