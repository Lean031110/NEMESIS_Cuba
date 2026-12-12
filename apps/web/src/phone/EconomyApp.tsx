import { useCallback, useEffect, useState, type JSX } from 'react';
import { errorLabel } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type {
  CadecaQuoteView,
  CadecaRatePublic,
  EconomyWalletView,
  RevolicoListingView,
  StateProductView,
} from '../api/types';
import { formatMinor } from './format';

export interface EconomyAppProps {
  readonly api: PhoneApi;
  readonly sessionSignal?: AbortSignal | undefined;
  readonly onChanged: () => void;
}

type Tab = 'cartera' | 'bodega' | 'revolico';

export function EconomyApp({ api, sessionSignal, onChanged }: EconomyAppProps): JSX.Element {
  const [tab, setTab] = useState<Tab>('cartera');
  const [wallet, setWallet] = useState<EconomyWalletView | null>(null);
  const [rate, setRate] = useState<CadecaRatePublic | null>(null);
  const [quote, setQuote] = useState<CadecaQuoteView | null>(null);
  const [nemInput, setNemInput] = useState('1');
  const [products, setProducts] = useState<StateProductView[]>([]);
  const [listings, setListings] = useState<RevolicoListingView[]>([]);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setError(null);
    if (sessionSignal?.aborted) return;
    try {
      const [nextWallet, nextRate, nextProducts, nextListings] = await Promise.all([
        api.wallet(),
        api.cadecaRate(),
        api.products(),
        api.revolicoListings(),
      ]);
      if (sessionSignal?.aborted) return;
      setWallet(nextWallet);
      setRate(nextRate);
      setProducts(nextProducts);
      setListings(nextListings);
    } catch (caught) {
      if (!sessionSignal?.aborted) setError(errorLabel(caught));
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

  const pending = api.pendingCadeca ?? null;
  async function convert(nem: number): Promise<string> {
    const result = await api.convertCadeca(nem);
    setQuote(null);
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
      setQuote(await api.cadecaQuote(nem));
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
        {(['cartera', 'bodega', 'revolico'] as const).map((value) => (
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
                  disabled={busy || pending !== null}
                >
                  Cotizar
                </button>
              </div>
              {pending !== null && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void action(() => convert(pending))}
                >
                  Reintentar conversión pendiente de {pending} NEM
                </button>
              )}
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
    </div>
  );
}
