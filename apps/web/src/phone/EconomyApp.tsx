import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { errorLabel } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type {
  EconomyCompanyDashboard,
  EconomyCompanyView,
  EconomyJobView,
} from '../api/economyWorldTypes';
import type {
  CadecaQuoteView,
  CadecaRatePublic,
  EconomyWalletView,
  RevolicoListingView,
  StateProductView,
} from '../api/types';
import { Button } from '../ui';
import { formatMinor } from './format';

export interface EconomyAppProps {
  readonly api: PhoneApi;
  readonly sessionSignal?: AbortSignal | undefined;
  readonly onChanged: () => void;
}

type Tab = 'cartera' | 'bodega' | 'revolico' | 'negocios';

export function EconomyApp({ api, sessionSignal, onChanged }: EconomyAppProps): JSX.Element {
  const [tab, setTab] = useState<Tab>('cartera');
  const [wallet, setWallet] = useState<EconomyWalletView | null>(null);
  const [rate, setRate] = useState<CadecaRatePublic | null>(null);
  const [quote, setQuote] = useState<CadecaQuoteView | null>(null);
  const [nemInput, setNemInput] = useState('1');
  const [products, setProducts] = useState<StateProductView[]>([]);
  const [listings, setListings] = useState<RevolicoListingView[]>([]);
  const [jobsError, setJobsError] = useState(false);
  const [vacancies, setVacancies] = useState<EconomyJobView[]>([]);
  const [companies, setCompanies] = useState<EconomyCompanyView[]>([]);
  const [dashboard, setDashboard] = useState<EconomyCompanyDashboard | null>(null);
  const [facilityId, setFacilityId] = useState('');
  const [recipeId, setRecipeId] = useState('');
  const [plannedUnits, setPlannedUnits] = useState(10);
  const [reserveGoodId, setReserveGoodId] = useState('');
  const [reserveUnits, setReserveUnits] = useState(1);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const generation = useRef(0);
  const load = useCallback(async (): Promise<void> => {
    setError(null);
    if (sessionSignal?.aborted) return;
    const request = ++generation.current;
    try {
      void api.economyVacancies().then(
        (items) => {
          if (sessionSignal?.aborted || request !== generation.current) return;
          setVacancies(items);
          setJobsError(false);
        },
        () => {
          if (!sessionSignal?.aborted && request === generation.current) setJobsError(true);
        },
      );
      const [nextWallet, nextRate, nextProducts, nextListings, nextCompanies] = await Promise.all([
        api.wallet(),
        api.cadecaRate(),
        api.products(),
        api.revolicoListings(),
        api.economyCompanies(),
      ]);
      if (sessionSignal?.aborted || request !== generation.current) return;
      setWallet(nextWallet);
      setRate(nextRate);
      setProducts(nextProducts);
      setListings(nextListings);
      setCompanies(Array.isArray(nextCompanies) ? nextCompanies : []);
    } catch (caught) {
      if (request === generation.current && !sessionSignal?.aborted) setError(errorLabel(caught));
    }
  }, [api, sessionSignal]);

  useEffect(() => {
    void load();
  }, [load]);

  async function action(run: () => Promise<string>): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setNotice(await run());
      await load();
      onChanged();
    } catch (caught) {
      setError(errorLabel(caught));
    } finally {
      setBusy(false);
    }
  }

  async function openCompany(companyId: string): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const next = await api.economyCompanyDashboard(companyId);
      setDashboard(next);
      const facility = next.facilities[0];
      setFacilityId(facility?.facilityId ?? '');
      setRecipeId(facility?.recipeIds[0] ?? '');
      setReserveGoodId(next.inventory?.[0]?.goodId ?? '');
    } catch (caught) {
      setError(errorLabel(caught));
    } finally {
      setBusy(false);
    }
  }

  const jobs = vacancies;
  const pending = api.pendingCadeca ?? null;
  async function convert(nem: number): Promise<string> {
    const confirmed = quote;
    setQuote(null);
    const result = await api.convertCadeca(nem, confirmed?.quoteId);
    return result.replayed
      ? `Conversión ya registrada: ${result.nemMinor} NEM. Recibo: ${formatMinor(result.netCuprMinor, 'CUP-R')}.`
      : `Convertidos ${result.nemMinor} NEM. Recibes ${formatMinor(result.netCuprMinor, 'CUP-R')}.`;
  }

  async function quoteNem(): Promise<void> {
    const nem = Number(nemInput);
    if (!Number.isSafeInteger(nem) || nem < 1) {
      setError('Escribe una cantidad entera de NEM.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await api.cadecaQuote(nem);
      if (!next.quoteId) {
        setQuote(null);
        setError('No se pudo verificar la cotización. Vuelve a intentarlo.');
        return;
      }
      setQuote(next);
    } catch (caught) {
      setError(errorLabel(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-scroll economy-app" data-testid="economy-app">
      <section className="wallet-hero">
        <p className="eyebrow">Cartera del personaje</p>
        <h2>{wallet === null ? '—' : formatMinor(wallet.balances.CUP)}</h2>
        <div className="wallet-sub">
          <span>NEM {wallet === null ? '—' : formatMinor(wallet.balances.NEM, 'NEM')}</span>
          <span>
            CUP-R {wallet === null ? '—' : formatMinor(wallet.balances['CUP-R'], 'CUP-R')}
          </span>
        </div>
        <p className="muted small">
          La compra y la conversión las confirma el servidor; el saldo de la vista es una proyección
          del libro contable.
        </p>
      </section>

      <div className="segmented" role="tablist" aria-label="Economía">
        {(['cartera', 'bodega', 'revolico', 'negocios'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className={tab === value ? 'is-active' : ''}
            onClick={() => setTab(value)}
          >
            {value}
          </button>
        ))}
      </div>

      {error !== null && <p className="inline-error">{error}</p>}
      {notice !== null && <p className="inline-notice">{notice}</p>}

      {tab === 'cartera' && (
        <section className="panel">
          <div className="panel-heading">
            <h3>CADECA</h3>
            {rate !== null && <span className="tag">tasa v{rate.rateVersion}</span>}
          </div>
          {pending !== null && (
            <Button
              type="button"
              disabled={busy}
              onClick={() => void action(() => convert(pending))}
            >
              Reintentar conversión pendiente de {pending} NEM
            </Button>
          )}
          {rate === null ? (
            <p className="muted">Cargando tasa…</p>
          ) : (
            <>
              <p className="muted small">
                Conversión de NEM a CUP-R. La tasa aplicada queda guardada en cada conversión.
              </p>
              <div className="quote-row">
                <label>
                  NEM a convertir
                  <input
                    type="number"
                    min={rate.minNem}
                    max={rate.maxNem}
                    value={nemInput}
                    onChange={(event) => setNemInput(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => void quoteNem()}
                  disabled={busy || pending !== null}
                >
                  Cotizar
                </button>
              </div>
              {pending === null && quote !== null && (
                <div className="quote-box">
                  <span>{formatMinor(quote.netCuprMinor, 'CUP-R')} netos</span>
                  <small>
                    comisión {formatMinor(quote.feeCuprMinor, 'CUP-R')} · expira{' '}
                    {new Date(quote.expiresAtMs).toLocaleTimeString('es-CU')}
                  </small>
                  <button
                    type="button"
                    className="primary"
                    disabled={busy}
                    onClick={() => void action(() => convert(quote.nemMinor))}
                  >
                    Confirmar conversión
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {tab === 'bodega' && (
        <section className="list-stack">
          <p className="muted small">
            Mercado estatal. Precios y existencias los fija el servidor; la compra registra impuesto
            y asiento contable.
          </p>
          {products.length === 0 && <p className="muted">La bodega no tiene productos activos.</p>}
          {products.map((product) => {
            const quantity = quantities[product.productId] ?? 1;
            return (
              <article key={product.productId} className="product-card">
                <div>
                  <strong>{product.displayName}</strong>
                  <small>
                    {formatMinor(product.priceMinor)} / {product.unit} · quedan {product.stockUnits}
                  </small>
                </div>
                <div className="product-card__buy">
                  <input
                    type="number"
                    min={1}
                    max={Math.min(product.maxPerBuyer, product.stockUnits)}
                    value={quantity}
                    onChange={(event) =>
                      setQuantities((current) => ({
                        ...current,
                        [product.productId]: Math.max(1, Number(event.target.value) || 1),
                      }))
                    }
                    aria-label={`Cantidad de ${product.displayName}`}
                  />
                  <button
                    type="button"
                    className="primary small"
                    disabled={busy || product.stockUnits < 1}
                    onClick={() =>
                      void action(async () => {
                        const result = await api.buyProduct(product.productId, quantity);
                        return `Compraste ${result.units} × ${product.displayName}. Total ${formatMinor(result.totalMinor)} (impuesto ${formatMinor(result.taxMinor)}).`;
                      })
                    }
                  >
                    Comprar
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {tab === 'revolico' && (
        <section className="list-stack">
          <p className="muted small">
            Mercado entre jugadores. Si compras, el servidor entrega el objeto y registra la
            comisión; no hay pagos fuera del libro.
          </p>
          {listings.length === 0 && <p className="muted">No hay anuncios activos.</p>}
          {listings.map((listing) => (
            <article key={listing.listingId} className="product-card">
              <div>
                <strong>{listing.productId}</strong>
                <small>
                  {listing.units} unidades · {formatMinor(listing.unitPriceMinor)} / unidad
                </small>
              </div>
              <button
                type="button"
                className="primary small"
                disabled={busy}
                onClick={() =>
                  void action(async () => {
                    const result = await api.buyRevolico(listing.listingId, 1);
                    return `Compra cerrada. Pagaste ${formatMinor(result.grossMinor)} y quedan ${formatMinor(result.cupBalanceMinor)}.`;
                  })
                }
              >
                Comprar 1
              </button>
            </article>
          ))}
        </section>
      )}

      {tab === 'negocios' && (
        <section className="list-stack">
          <p className="muted small">
            Empresas que administras. La producción consume insumos y caja reales; los envíos se
            confirman al llegar.
          </p>
          {companies.filter((company) => company.isAdmin).length === 0 && (
            <p className="muted">No administras ninguna empresa todavía.</p>
          )}
          {companies
            .filter((company) => company.isAdmin)
            .map((company) => (
              <article key={company.companyId} className="product-card">
                <div>
                  <strong>{company.displayName}</strong>
                  <small>
                    {company.ownership} · {company.sector} · caja {formatMinor(company.cashMinor)} ·{' '}
                    {company.status}
                  </small>
                </div>
                <button
                  type="button"
                  className="ghost small"
                  disabled={busy}
                  onClick={() => void openCompany(company.companyId)}
                >
                  Abrir
                </button>
              </article>
            ))}

          <h4>Empleo</h4>
          {jobsError && <p role="status">No se pudieron actualizar las vacantes.</p>}
          {!jobsError && jobs.length === 0 && <p className="muted small">Sin vacantes.</p>}
          {jobs.map((job) => (
            <div key={job.jobId} className="product-card">
              <div>
                <strong>{job.profession}</strong>
                <small>
                  {companies.find((c) => c.companyId === job.companyId)?.displayName ??
                    job.companyId}{' '}
                  · {job.filled}/{job.positions} plazas · {formatMinor(job.wageMinor)} · {job.shift}
                </small>
              </div>
              <Button
                type="button"
                className="ghost small"
                disabled={busy || job.filled >= job.positions}
                onClick={() =>
                  void action(async () => {
                    const employment = await api.economyApplyForJob(job.jobId);
                    return `Solicitud aceptada: ${employment.status}.`;
                  })
                }
              >
                Solicitar
              </Button>
            </div>
          ))}

          {dashboard !== null && (
            <section className="panel">
              <div className="panel-heading">
                <h3>{dashboard.company.displayName}</h3>
                <span className="tag">{dashboard.company.status}</span>
              </div>
              <p className="muted small">
                Caja {formatMinor(dashboard.company.cashMinor)} · {dashboard.facilities.length}{' '}
                instalaciones · {dashboard.productionOrders.length} órdenes
              </p>

              <h4>Producción</h4>
              <div className="quote-row">
                <label>
                  Instalación
                  <select
                    value={facilityId}
                    onChange={(event) => {
                      const next = dashboard.facilities.find(
                        (facility) => facility.facilityId === event.target.value,
                      );
                      setFacilityId(event.target.value);
                      setRecipeId(next?.recipeIds[0] ?? '');
                    }}
                  >
                    {dashboard.facilities.map((facility) => (
                      <option key={facility.facilityId} value={facility.facilityId}>
                        {facility.displayName}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Receta
                  <select value={recipeId} onChange={(event) => setRecipeId(event.target.value)}>
                    {(
                      dashboard.facilities.find((facility) => facility.facilityId === facilityId)
                        ?.recipeIds ?? []
                    ).map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Unidades
                  <input
                    type="number"
                    min={1}
                    value={plannedUnits}
                    onChange={(event) =>
                      setPlannedUnits(Math.max(1, Number(event.target.value) || 1))
                    }
                  />
                </label>
                <button
                  type="button"
                  className="primary"
                  disabled={busy || facilityId === '' || recipeId === ''}
                  onClick={() =>
                    void action(async () => {
                      const order = await api.economyCreateProductionOrder(
                        dashboard.company.companyId,
                        facilityId,
                        recipeId,
                        plannedUnits,
                      );
                      await openCompany(dashboard.company.companyId);
                      return `Orden ${order.orderId} programada para ${plannedUnits} unidades.`;
                    })
                  }
                >
                  Programar
                </button>
              </div>

              <h4>Órdenes recientes</h4>
              {dashboard.productionOrders.length === 0 && (
                <p className="muted small">Sin órdenes de producción.</p>
              )}
              {dashboard.productionOrders.slice(0, 5).map((order) => (
                <div key={order.orderId} className="product-card">
                  <div>
                    <strong>{order.recipeId}</strong>
                    <small>
                      {order.status} · {order.producedUnits}/{order.plannedUnits} ·{' '}
                      {formatMinor(order.costMinor)}
                    </small>
                  </div>
                </div>
              ))}

              <h4>Existencias y reservas</h4>
              {(dashboard.inventory ?? []).length === 0 && (
                <p className="muted small">Sin existencias registradas.</p>
              )}
              {(dashboard.inventory ?? []).slice(0, 8).map((lot) => {
                const available = lot.units - lot.reservedUnits;
                return (
                  <div key={lot.lotId} className="product-card">
                    <div>
                      <strong>{lot.displayName}</strong>
                      <small>
                        {available} disponibles de {lot.units} · {lot.warehouseId} ·{' '}
                        {formatMinor(lot.unitCostMinor)} / u
                      </small>
                    </div>
                    <button
                      type="button"
                      className="ghost small"
                      disabled={busy || available < 1}
                      onClick={() =>
                        void action(async () => {
                          await api.economyReserveInventory(
                            dashboard.company.companyId,
                            lot.goodId,
                            1,
                            lot.warehouseId,
                          );
                          await openCompany(dashboard.company.companyId);
                          return `Reservada 1 unidad de ${lot.displayName}.`;
                        })
                      }
                    >
                      Reservar 1
                    </button>
                  </div>
                );
              })}

              <div className="quote-row">
                <label>
                  Bien a reservar
                  <select
                    value={reserveGoodId}
                    onChange={(event) => setReserveGoodId(event.target.value)}
                  >
                    {(dashboard.inventory ?? []).map((lot) => (
                      <option key={lot.lotId} value={lot.goodId}>
                        {lot.displayName}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Unidades
                  <input
                    type="number"
                    min={1}
                    value={reserveUnits}
                    onChange={(event) =>
                      setReserveUnits(Math.max(1, Number(event.target.value) || 1))
                    }
                  />
                </label>
                <button
                  type="button"
                  className="primary"
                  disabled={busy || reserveGoodId === ''}
                  onClick={() =>
                    void action(async () => {
                      await api.economyReserveInventory(
                        dashboard.company.companyId,
                        reserveGoodId,
                        reserveUnits,
                      );
                      await openCompany(dashboard.company.companyId);
                      return `Reservadas ${reserveUnits} unidades.`;
                    })
                  }
                >
                  Reservar
                </button>
              </div>

              {(dashboard.reservations ?? []).length === 0 ? (
                <p className="muted small">Sin reservas activas.</p>
              ) : (
                (dashboard.reservations ?? []).map((reservation) => (
                  <div key={reservation.reservationId} className="product-card">
                    <div>
                      <strong>{reservation.goodId}</strong>
                      <small>
                        {reservation.units} u reservadas · {reservation.warehouseId}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="ghost small"
                      disabled={busy}
                      onClick={() =>
                        void action(async () => {
                          await api.economyReleaseReservation(reservation.reservationId);
                          await openCompany(dashboard.company.companyId);
                          return 'Reserva liberada.';
                        })
                      }
                    >
                      Liberar
                    </button>
                  </div>
                ))
              )}

              <h4>Envíos</h4>
              {dashboard.shipments.length === 0 && <p className="muted small">Sin envíos.</p>}
              {dashboard.shipments.slice(0, 5).map((shipment) => (
                <div key={shipment.shipmentId} className="product-card">
                  <div>
                    <strong>{shipment.goodId}</strong>
                    <small>
                      {shipment.units} u · {shipment.status} · llega tick {shipment.arriveTick}
                    </small>
                  </div>
                  {shipment.status === 'in_transit' && (
                    <div className="product-card__buy">
                      <button
                        type="button"
                        className="primary small"
                        disabled={busy}
                        onClick={() =>
                          void action(async () => {
                            await api.economyReceiveShipment(shipment.shipmentId, true);
                            await openCompany(dashboard.company.companyId);
                            return 'Envío recibido.';
                          })
                        }
                      >
                        Recibir
                      </button>
                      <button
                        type="button"
                        className="ghost small"
                        disabled={busy}
                        onClick={() =>
                          void action(async () => {
                            await api.economyReceiveShipment(shipment.shipmentId, false);
                            await openCompany(dashboard.company.companyId);
                            return 'Envío rechazado.';
                          })
                        }
                      >
                        Rechazar
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}
        </section>
      )}
    </div>
  );
}
