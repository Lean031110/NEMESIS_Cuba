import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { errorLabel } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type {
  EconomyCompanyDashboard,
  EconomyCompanyView,
  EconomyPriceView,
  EconomySupplierOfferView,
  EconomySupplierOrderView,
  EconomyVacancyView,
} from '../api/economyWorldTypes';
import type {
  CadecaQuoteView,
  CadecaRatePublic,
  EconomyWalletView,
  RevolicoListingView,
  StateProductView,
} from '../api/types';
import { useConnectivity } from '../connectivity';
import { formatMinor } from './format';

export interface EconomyAppProps {
  readonly api: PhoneApi;
  readonly onChanged: () => void;
}

async function settle<T>(
  promise: Promise<T>,
  apply: (value: T) => void,
  failures: unknown[],
): Promise<void> {
  try {
    apply(await promise);
  } catch (caught) {
    failures.push(caught);
  }
}

type Tab = 'cartera' | 'bodega' | 'precios' | 'empleo' | 'revolico' | 'negocios';

export function EconomyApp({ api, onChanged }: EconomyAppProps): JSX.Element {
  // Sin confirmación del servidor no se muestra un saldo antiguo como si fuera
  // actual: la cartera pasa a «—» y las operaciones quedan desactivadas.
  const connectivity = useConnectivity();
  const confirmed = connectivity.isOnline;
  const [tab, setTab] = useState<Tab>('cartera');
  const [wallet, setWallet] = useState<EconomyWalletView | null>(null);
  const [rate, setRate] = useState<CadecaRatePublic | null>(null);
  const [quote, setQuote] = useState<CadecaQuoteView | null>(null);
  const [nemInput, setNemInput] = useState('1');
  const [products, setProducts] = useState<StateProductView[]>([]);
  const [prices, setPrices] = useState<EconomyPriceView[]>([]);
  const [vacancies, setVacancies] = useState<EconomyVacancyView[]>([]);
  const [listings, setListings] = useState<RevolicoListingView[]>([]);
  const [companies, setCompanies] = useState<EconomyCompanyView[]>([]);
  const [dashboard, setDashboard] = useState<EconomyCompanyDashboard | null>(null);
  const [suppliers, setSuppliers] = useState<EconomySupplierOfferView[]>([]);
  const [supplierOrders, setSupplierOrders] = useState<EconomySupplierOrderView[]>([]);
  const [supplierGoodId, setSupplierGoodId] = useState('');
  const [supplierCompanyId, setSupplierCompanyId] = useState('');
  const [supplierUnits, setSupplierUnits] = useState(1);
  const [facilityId, setFacilityId] = useState('');
  const [recipeId, setRecipeId] = useState('');
  const [plannedUnits, setPlannedUnits] = useState(10);
  const [reserveGoodId, setReserveGoodId] = useState('');
  const [reserveUnits, setReserveUnits] = useState(1);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const companyRequest = useRef(0);
  const walletRequest = useRef(0);

  const load = useCallback(async (): Promise<void> => {
    setError(null);
    const failures: unknown[] = [];
    const walletRequestId = ++walletRequest.current;
    await Promise.all([
      settle(
        api.wallet(),
        (value) => {
          if (confirmed && walletRequestId === walletRequest.current) setWallet(value);
        },
        failures,
      ),
      settle(api.cadecaRate(), setRate, failures),
      settle(api.products(), setProducts, failures),
      settle(
        api.economyPrices(),
        (value) => setPrices(Array.isArray(value) ? value : []),
        failures,
      ),
      settle(
        api.economyVacancies(),
        (value) => setVacancies(Array.isArray(value) ? value : []),
        failures,
      ),
      settle(api.revolicoListings(), setListings, failures),
      settle(
        api.economyCompanies(),
        (value) => setCompanies(Array.isArray(value) ? value : []),
        failures,
      ),
    ]);
    if (failures.length > 0) setError(errorLabel(failures[0]));
  }, [api, confirmed]);

  useEffect(() => {
    if (!confirmed) {
      // Invalida también las lecturas que comenzaron antes de perder conexión.
      walletRequest.current += 1;
      setWallet(null);
      return;
    }
    void load();
  }, [confirmed, load]);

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
    const requestId = ++companyRequest.current;
    setBusy(true);
    setError(null);
    setDashboard(null);
    setSuppliers([]);
    setSupplierOrders([]);
    setSupplierGoodId('');
    setSupplierCompanyId('');
    setFacilityId('');
    setRecipeId('');
    setReserveGoodId('');
    const failures: unknown[] = [];
    const current = (): boolean => companyRequest.current === requestId;
    await Promise.all([
      settle(
        api.economyCompanyDashboard(companyId),
        (next) => {
          if (!current()) return;
          setDashboard(next);
          const facility = next.facilities[0];
          setFacilityId(facility?.facilityId ?? '');
          setRecipeId(facility?.recipeIds[0] ?? '');
          setReserveGoodId(next.inventory?.[0]?.goodId ?? '');
        },
        failures,
      ),
      settle(
        api.economySuppliers(companyId),
        (nextSuppliers) => {
          if (!current()) return;
          const suppliers = Array.isArray(nextSuppliers) ? nextSuppliers : [];
          setSuppliers(suppliers);
          const firstGood = suppliers[0]?.goodId ?? '';
          setSupplierGoodId(firstGood);
          setSupplierCompanyId(
            suppliers.find((offer) => offer.goodId === firstGood)?.supplierCompanyId ?? '',
          );
        },
        failures,
      ),
      settle(
        api.economySupplierOrders(companyId),
        (nextOrders) => {
          if (!current()) return;
          setSupplierOrders(Array.isArray(nextOrders) ? nextOrders : []);
        },
        failures,
      ),
    ]);
    if (current() && failures.length > 0) setError(errorLabel(failures[0]));
    if (current()) setBusy(false);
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
      setQuote(await api.cadecaQuote(nem));
    } catch (caught) {
      setError(errorLabel(caught));
    } finally {
      setBusy(false);
    }
  }

  const supplierGoods = Array.from(
    new Map(suppliers.map((offer) => [offer.goodId, offer.goodDisplayName])).entries(),
  );
  const supplierOptions = suppliers.filter((offer) => offer.goodId === supplierGoodId);

  return (
    <div className="app-scroll economy-app" data-testid="economy-app">
      <section className="wallet-hero">
        <p className="eyebrow">Cartera del personaje</p>
        <h2>{wallet === null || !confirmed ? '—' : formatMinor(wallet.balances.CUP)}</h2>
        <div className="wallet-sub">
          <span>
            NEM {wallet === null || !confirmed ? '—' : formatMinor(wallet.balances.NEM, 'NEM')}
          </span>
          <span>
            CUP-R{' '}
            {wallet === null || !confirmed ? '—' : formatMinor(wallet.balances['CUP-R'], 'CUP-R')}
          </span>
        </div>
        <p className="muted small" data-testid="wallet-unconfirmed">
          {confirmed
            ? 'La compra y la conversión las confirma el servidor; el saldo de la vista es una proyección del libro contable.'
            : 'Sin confirmación del servidor: el saldo no está disponible y no se pueden completar operaciones.'}
        </p>
      </section>

      <div className="segmented" role="tablist" aria-label="Economía">
        {(['cartera', 'bodega', 'precios', 'empleo', 'revolico', 'negocios'] as const).map(
          (value) => (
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
          ),
        )}
      </div>

      {error !== null && <p className="inline-error">{error}</p>}
      {notice !== null && <p className="inline-notice">{notice}</p>}

      {tab === 'cartera' && (
        <section className="panel">
          <div className="panel-heading">
            <h3>CADECA</h3>
            {rate !== null && <span className="tag">tasa v{rate.rateVersion}</span>}
          </div>
          {rate === null ? (
            <p className="muted">Cargando tasa…</p>
          ) : (
            <>
              <p className="muted small">
                Compra de CUP con NEM. La tasa aplicada queda guardada en cada conversión.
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
                  disabled={busy || !confirmed}
                >
                  Cotizar
                </button>
              </div>
              {quote !== null && (
                <div className="quote-box">
                  <span>{formatMinor(quote.netCuprMinor, 'CUP-R')} netos</span>
                  <small>
                    comisión {formatMinor(quote.feeCuprMinor, 'CUP-R')} · expira{' '}
                    {new Date(quote.expiresAtMs).toLocaleTimeString('es-CU')}
                  </small>
                  <button
                    type="button"
                    className="primary"
                    disabled={busy || !confirmed}
                    onClick={() =>
                      void action(async () => {
                        const result = await api.convertCadeca(quote.nemMinor);
                        setQuote(null);
                        return `Convertidos ${result.nemMinor} NEM. Recibes ${formatMinor(result.netCuprMinor, 'CUP-R')}.`;
                      })
                    }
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
                    disabled={busy || !confirmed || product.stockUnits < 1}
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

      {tab === 'precios' && (
        <section className="list-stack">
          <p className="muted small">
            Precios de simulación del mercado nacional. No son precios oficiales aprobados; la
            variación compara los dos últimos ciclos registrados.
          </p>
          {prices.length === 0 && <p className="muted">No hay precios registrados.</p>}
          {prices.map((price) => (
            <article key={price.goodId} className="product-card">
              <div>
                <strong>{price.displayName}</strong>
                <small>
                  actual {formatMinor(price.priceMinor)} · minorista{' '}
                  {formatMinor(price.retailPriceMinor)} · coste {formatMinor(price.costBasisMinor)}
                </small>
                <small>
                  demanda {price.demandUnits} · oferta {price.supplyUnits} · ciclo{' '}
                  {price.updatedCycle} ·{' '}
                  {price.changeBp === 0 ? 'sin cambio' : `${(price.changeBp / 100).toFixed(1)} %`}
                </small>
              </div>
              <span className="tag">simulación</span>
            </article>
          ))}
        </section>
      )}

      {tab === 'empleo' && (
        <section className="list-stack">
          <p className="muted small">
            Vacantes activas de todas las empresas. Puedes solicitar una sin administrar ninguna
            empresa; el servidor verifica la plaza y el salario.
          </p>
          {vacancies.length === 0 && <p className="muted">No hay vacantes activas.</p>}
          {vacancies.map((vacancy) => (
            <article key={vacancy.jobId} className="product-card">
              <div>
                <strong>{vacancy.profession}</strong>
                <small>
                  {vacancy.companyDisplayName} · {vacancy.filled}/{vacancy.positions} plazas ·{' '}
                  {formatMinor(vacancy.wageMinor)} · {vacancy.shift}
                </small>
                {vacancy.facilityDisplayName !== null && (
                  <small>{vacancy.facilityDisplayName}</small>
                )}
              </div>
              <button
                type="button"
                className="primary small"
                disabled={busy || !confirmed || vacancy.filled >= vacancy.positions}
                onClick={() =>
                  void action(async () => {
                    const employment = await api.economyApplyForJob(vacancy.jobId);
                    return `Solicitud aceptada: ${employment.status}.`;
                  })
                }
              >
                Solicitar
              </button>
            </article>
          ))}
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
                disabled={busy || !confirmed}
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
                  disabled={busy || !confirmed}
                  onClick={() => void openCompany(company.companyId)}
                >
                  Abrir
                </button>
              </article>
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
                  disabled={busy || !confirmed || facilityId === '' || recipeId === ''}
                  onClick={() =>
                    void action(async () => {
                      const order = await api.economyCreateProductionOrder(
                        dashboard.company.companyId,
                        facilityId,
                        recipeId,
                        plannedUnits,
                      );
                      await openCompany(dashboard.company.companyId);
                      return `Orden ${order.orderId} en estado ${order.status} para ${order.plannedUnits} unidades.`;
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
                      disabled={busy || !confirmed || available < 1}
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
                  disabled={busy || !confirmed || reserveGoodId === ''}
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
                      disabled={busy || !confirmed}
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

              <h4>Proveedores</h4>
              {suppliers.length === 0 ? (
                <p className="muted small">No hay proveedores con existencias disponibles.</p>
              ) : (
                <>
                  <div className="quote-row">
                    <label>
                      Bien
                      <select
                        value={supplierGoodId}
                        onChange={(event) => {
                          const nextGood = event.target.value;
                          setSupplierGoodId(nextGood);
                          setSupplierCompanyId(
                            suppliers.find((offer) => offer.goodId === nextGood)
                              ?.supplierCompanyId ?? '',
                          );
                        }}
                      >
                        {supplierGoods.map(([goodId, displayName]) => (
                          <option key={goodId} value={goodId}>
                            {displayName}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Proveedor
                      <select
                        value={supplierCompanyId}
                        onChange={(event) => setSupplierCompanyId(event.target.value)}
                      >
                        {supplierOptions.map((offer) => (
                          <option key={offer.supplierCompanyId} value={offer.supplierCompanyId}>
                            {offer.supplierDisplayName} · {offer.availableUnits} u ·{' '}
                            {formatMinor(offer.unitPriceMinor)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Unidades
                      <input
                        type="number"
                        min={1}
                        value={supplierUnits}
                        onChange={(event) =>
                          setSupplierUnits(Math.max(1, Number(event.target.value) || 1))
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className="primary"
                      disabled={
                        busy || !confirmed || supplierCompanyId === '' || supplierGoodId === ''
                      }
                      onClick={() =>
                        void action(async () => {
                          const order = await api.economyCreateSupplierOrder(
                            dashboard.company.companyId,
                            supplierCompanyId,
                            supplierGoodId,
                            supplierUnits,
                          );
                          await openCompany(dashboard.company.companyId);
                          return `Pedido ${order.orderId} a proveedor en estado ${order.status}.`;
                        })
                      }
                    >
                      Crear pedido
                    </button>
                  </div>
                  {supplierOptions.map((offer) => (
                    <p key={`${offer.supplierCompanyId}:${offer.goodId}`} className="muted small">
                      {offer.supplierDisplayName}: {offer.availableUnits} u disponibles a{' '}
                      {formatMinor(offer.unitPriceMinor)} · ciclo {offer.updatedCycle}
                    </p>
                  ))}
                </>
              )}

              <h4>Órdenes a proveedores</h4>
              {supplierOrders.length === 0 && (
                <p className="muted small">Sin órdenes a proveedores.</p>
              )}
              {supplierOrders.slice(0, 5).map((order) => (
                <div key={order.orderId} className="product-card">
                  <div>
                    <strong>{order.supplierDisplayName ?? order.supplierCompanyId}</strong>
                    <small>
                      {order.goodId} · {order.units} u · {formatMinor(order.totalMinor)} ·{' '}
                      {order.status}
                      {order.shipmentStatus === undefined ? '' : ` · envío ${order.shipmentStatus}`}
                      {order.arriveTick === undefined ? '' : ` · tick ${order.arriveTick}`}
                    </small>
                  </div>
                </div>
              ))}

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
                        disabled={busy || !confirmed}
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
                        disabled={busy || !confirmed}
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
