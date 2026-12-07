import { useMemo } from 'react';
import { TEST_ZONE } from '@nemesis/domain';
import { GameView } from './game/GameView';
import { HttpMovementApi } from './game/httpMovementApi';

/**
 * Shell web de P2. React administra el HUD y los paneles; Phaser representa la
 * zona de prueba. El servidor es la única autoridad de posición.
 *
 * No hay proveedor de identidad de jugador todavía: la API de producción
 * rechaza el movimiento (401) hasta que exista. La interfaz lo muestra en vez
 * de simular una sesión.
 */
export default function App() {
  const api = useMemo(
    () =>
      new HttpMovementApi({
        baseUrl: import.meta.env['VITE_API_URL'] ?? '',
        worldId: TEST_ZONE.id,
      }),
    [],
  );

  return (
    <main className="app">
      <header>
        <h1>NÉMESIS CUBA</h1>
        <p className="subtitle">
          P2 · movimiento autoritativo en zona TEST_ONLY (no es el mapa de Cuba ni un valor de
          producción)
        </p>
      </header>

      <GameView api={api} />

      <aside className="notes">
        <h2>Qué decide el servidor</h2>
        <ul>
          <li>Posición, velocidad y tiempo transcurrido: nunca el cliente.</li>
          <li>Límites y colisiones de la zona de prueba.</li>
          <li>Versión optimista (`If-Match`) y secuencia de entrada.</li>
          <li>Idempotencia de la intención (`Idempotency-Key`).</li>
        </ul>
        <p>
          Sin proveedor de identidad real, cada movimiento responde 401. No hay modo de desarrollo
          que lo desactive: la ruta queda protegida hasta integrar la autenticación.
        </p>
      </aside>
    </main>
  );
}
