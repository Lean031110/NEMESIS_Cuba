import { APP_ID, PHASE } from './lib/version';

/**
 * Shell de Fase A. El mundo 2D (Phaser 4), el HUD y el teléfono se integran
 * en fases posteriores conforme al documento 47; aquí solo se declara el
 * estado honesto del producto (doc 47 §4.2: no prometer lo no implementado).
 */
export default function App() {
  return (
    <main>
      <h1>NÉMESIS CUBA</h1>
      <p>
        Fase {PHASE} del cliente <code>{APP_ID}</code>: fundación de repositorio. El mundo 2D, el
        teléfono y el portal se integran tras completar la base servidor (Fases B–E).
      </p>
    </main>
  );
}
