/**
 * Recorrido E2E de dos jugadores independientes.
 *
 * Usa dos contextos de Playwright con cookies y almacenamiento separados,
 * PostgreSQL real y el WebSocket de la API proxeado por el servidor de la web.
 * No hay mocks: cada aserción consulta el servidor o el DOM hidratado por él.
 */
/* global document */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function mailboxToken(base, email) {
  const response = await fetch(`${base}/auth/test/mailbox`);
  const body = await response.json();
  const message = (body.messages ?? [])
    .filter((candidate) => String(candidate.to).toLowerCase() === email.toLowerCase())
    .at(-1);
  assert.ok(message, `debe existir un correo de captura para ${email}`);
  const match = /verificar-correo\?token=([A-Za-z0-9_-]+)/.exec(message.text);
  assert.ok(match, `el correo de ${email} debe contener el enlace de verificación`);
  return match[1];
}

async function revealOlderMessage(page, text) {
  const target = page.getByTestId('chat-messages').getByText(text, { exact: true });
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if ((await target.count()) > 0 && (await target.first().isVisible())) return;
    const older = page.getByRole('button', { name: 'Cargar anteriores' });
    if (!(await older.isVisible().catch(() => false))) break;
    await older.click();
    await page.waitForTimeout(150);
  }
  await target.first().waitFor({ timeout: 20_000 });
}

async function sessionOf(page) {
  const response = await page.evaluate(async () => {
    const reply = await fetch('/auth/session');
    return { status: reply.status, body: await reply.json().catch(() => null) };
  });
  assert.equal(response.status, 200, 'la sesión debe estar activa');
  return response.body;
}

async function registerAndLogin(page, username, email, password, base, label, originTerritoryId) {
  await page.goto('/registro');
  await page.getByTestId('username').fill(username);
  await page.getByTestId('email').fill(email);
  await page.getByTestId('new-password').fill(password);
  await page.getByTestId('confirm-password').fill(password);
  await page.getByTestId('accept-terms').check();
  await page.getByTestId('register-submit').click();
  await page
    .getByText('Te enviamos un enlace de verificación. Ábrelo para activar la cuenta.')
    .waitFor({ timeout: 20_000 });
  const token = await mailboxToken(base, email);
  await page.goto(`/verificar-correo?token=${encodeURIComponent(token)}`);
  await page.getByRole('link', { name: 'Ir a entrar' }).click();
  await page.getByTestId('identifier').waitFor({ timeout: 20_000 });
  await page.getByTestId('identifier').fill(email);
  await page.getByTestId('password').fill(password);
  await page.getByTestId('login-submit').click();
  const next = page.getByText('Continuar', { exact: true });
  await next.click();
  await page.getByLabel('Nombre visible').fill(`Vecino ${label}`);
  await next.click();
  await page.getByRole('button', { name: /Gorra/ }).click();
  await next.click();
  await page.getByLabel('Territorio de origen').selectOption(originTerritoryId);
  const municipio = page.getByLabel('Municipio', { exact: true });
  const first = municipio.locator('option:not([value=""])').first();
  await municipio.selectOption(await first.getAttribute('value'));
  await next.click();
  await page.getByText('Paso 5 · Resumen').waitFor();
  await next.click();
  await page.getByText('Confirmar y guardar', { exact: true }).click();
  await page.getByText('Entrar al mundo', { exact: true }).click();
  await page.getByTestId('session-user').waitFor({ timeout: 20_000 });
  console.log(`    ${label}: sesión iniciada`);
  return sessionOf(page);
}

async function loginOnly(page, email, password) {
  await page.getByTestId('identifier').fill(email);
  await page.getByTestId('password').fill(password);
  await page.getByTestId('login-submit').click();
  await page.getByTestId('session-user').waitFor({ timeout: 20_000 });
}

async function waitForChatStatus(page, expected, timeout = 25_000) {
  await page.waitForFunction(
    (status) =>
      document.querySelector('[data-testid="chat-socket-status"]')?.getAttribute('data-status') ===
      status,
    expected,
    { timeout },
  );
}

async function conversationsOf(page, worldId) {
  return page.evaluate(async (world) => {
    const reply = await fetch(`/worlds/${world}/chat/conversations`);
    return { status: reply.status, body: await reply.json() };
  }, worldId);
}

async function historyOf(page, worldId, conversationId, query = '') {
  return page.evaluate(
    async ({ world, id, suffix }) => {
      const reply = await fetch(
        `/worlds/${world}/chat/conversations/${id}/messages?limit=100${suffix}`,
      );
      return { status: reply.status, body: await reply.json() };
    },
    { world: worldId, id: conversationId, suffix: query },
  );
}

async function directSend(page, worldId, conversationId, body) {
  return page.evaluate(
    async ({ world, id, text }) => {
      const csrf = document.cookie
        .split('; ')
        .find((part) => part.startsWith('__Host-nemesis_csrf='))
        ?.split('=')[1];
      const reply = await fetch(`/worlds/${world}/chat/conversations/${id}/messages`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrf ?? '',
          'idempotency-key': `e2e-block-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        },
        body: JSON.stringify({ body: text }),
      });
      return { status: reply.status, body: await reply.json().catch(() => null) };
    },
    { world: worldId, id: conversationId, text: body },
  );
}

export async function runTwoPlayer(browser, options) {
  const { webOrigin, artifacts, restartApi, password } = options;
  const dir = path.join(artifacts, 'two-player');
  mkdirSync(dir, { recursive: true });
  const contextA = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    baseURL: webOrigin,
  });
  const contextB = await browser.newContext({
    viewport: { width: 360, height: 640 },
    baseURL: webOrigin,
  });
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  let restarting = false;
  const chatSocket = new URL('/ws/chat?worldId=nemesis-cuba', webOrigin);
  chatSocket.protocol = 'ws:';
  const diagnostics = {
    consoleErrors: [],
    consoleMessages: [],
    network: [],
    wsFramesA: [],
    wsFramesB: [],
    websockets: [],
    wsEvents: [],
  };
  const attach = (page, label, frames) => {
    page.on('response', (response) => {
      const url = response.url();
      if (url.includes('/auth/') || url.includes('/worlds/')) {
        diagnostics.network.push({
          player: label,
          method: response.request().method(),
          url,
          status: response.status(),
        });
      }
    });
    page.on('console', (message) => {
      diagnostics.consoleMessages.push(`${label} ${message.type()}: ${message.text()}`);
      // El proxy cierra el handshake cuando el proceso está detenido. Conservar
      // el diagnóstico y exigir reconexión y entrega para ambos jugadores.
      if (
        restarting &&
        message.text() ===
          `WebSocket connection to '${chatSocket.href}' failed: Connection closed before receiving a handshake response`
      )
        return;
      if (message.type() === 'error') diagnostics.consoleErrors.push(`${label}: ${message.text()}`);
    });
    page.on('pageerror', (error) => diagnostics.consoleErrors.push(`${label}: ${String(error)}`));
    page.on('websocket', (socket) => {
      diagnostics.websockets.push({ player: label, url: socket.url() });
      socket.on('framesent', (event) => {
        diagnostics.wsEvents.push({ player: label, type: 'sent', payload: String(event.payload) });
      });
      socket.on('framereceived', (event) => {
        diagnostics.wsEvents.push({
          player: label,
          type: 'received',
          payload: String(event.payload),
        });
        try {
          frames.push(String(event.payload));
        } catch {
          // El chat usa frames de texto; un frame binario no se interpreta.
        }
      });
      socket.on('close', () => diagnostics.wsEvents.push({ player: label, type: 'close' }));
      socket.on('socketerror', (error) =>
        diagnostics.wsEvents.push({ player: label, type: 'error', payload: String(error) }),
      );
    });
  };
  attach(pageA, 'A', diagnostics.wsFramesA);
  attach(pageB, 'B', diagnostics.wsFramesB);

  const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`.slice(
    0,
    16,
  );
  const usernameA = `tp_a_${suffix}`;
  const usernameB = `tp_b_${suffix}`;
  const emailA = `${usernameA}@example.test`;
  const emailB = `${usernameB}@example.test`;
  const shot = async (page, name) =>
    page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: false });

  try {
    const sessionA = await registerAndLogin(
      pageA,
      usernameA,
      emailA,
      password,
      webOrigin,
      'A',
      'cu-la-habana',
    );
    await shot(pageA, 'A-01-login');
    const sessionB = await registerAndLogin(
      pageB,
      usernameB,
      emailB,
      password,
      webOrigin,
      'B',
      'cu-santiago-de-cuba',
    );
    await shot(pageB, 'B-01-login');
    assert.equal(
      sessionA.character.worldId,
      sessionB.character.worldId,
      'ambos jugadores deben estar en el mismo mundo',
    );
    assert.notEqual(sessionA.character.characterId, sessionB.character.characterId);
    const worldId = sessionA.character.worldId;
    const idA = sessionA.character.characterId;
    const idB = sessionB.character.characterId;
    await pageA.getByTestId('nav-social').click();
    await pageA.getByTestId('social-app').waitFor({ timeout: 20_000 });
    await pageA.getByTestId('social-tab-buscar').click();
    await pageA.getByTestId('social-search').fill(sessionB.character.name);
    await pageA.getByTestId('social-search-submit').click();
    await pageA.getByTestId(`search-result-${idB}`).waitFor({ timeout: 20_000 });
    await shot(pageA, 'A-02-buscar-B');

    const privacy = await pageA.evaluate(
      async ({ world, name }) => {
        const reply = await fetch(
          `/worlds/${world}/players/search?q=${encodeURIComponent(name)}&limit=20`,
        );
        const body = await reply.json();
        const foreign = await fetch(
          `/worlds/otro-mundo/players/search?q=${encodeURIComponent(name)}`,
        );
        const tooLong = await fetch(`/worlds/${world}/players/search?q=${'x'.repeat(41)}`);
        const tooMany = await fetch(
          `/worlds/${world}/players/search?q=${encodeURIComponent(name)}&limit=21`,
        );
        return {
          status: reply.status,
          body,
          foreign: foreign.status,
          tooLong: tooLong.status,
          tooMany: tooMany.status,
        };
      },
      { world: worldId, name: sessionB.character.name },
    );
    assert.equal(privacy.status, 200);
    assert.deepEqual(Object.keys(privacy.body.items[0]).sort(), [
      'characterId',
      'name',
      'relationship',
      'requestPending',
      'username',
    ]);
    assert.ok(!JSON.stringify(privacy.body).includes('@example.test'));
    assert.equal(privacy.foreign, 403);
    assert.equal(privacy.tooLong, 400);
    assert.equal(privacy.tooMany, 400);

    await pageA.getByTestId(`add-${idB}`).click();
    await pageA.getByTestId(`search-result-${idB}`).getByText('pendiente').waitFor({
      timeout: 20_000,
    });
    await pageB.getByTestId('nav-social').click();
    await pageB.getByTestId('social-app').waitFor({ timeout: 20_000 });
    await pageB.getByTestId('social-tab-solicitudes').click();
    const requests = await pageB.evaluate(async (world) => {
      const reply = await fetch(`/worlds/${world}/players/me/friend-requests?direction=incoming`);
      return reply.json();
    }, worldId);
    const request = requests.items.find((item) => item.fromId === idA);
    assert.ok(request, 'B debe recibir la solicitud de A');
    await pageB.getByTestId(`accept-${request.requestId}`).click();
    await shot(pageB, 'B-02-solicitud');
    await pageA.getByTestId('social-tab-amigos').click();
    await pageA.getByTestId(`friend-${idB}`).waitFor({ timeout: 20_000 });
    await pageB.getByTestId('social-tab-amigos').click();
    await pageB.getByTestId(`friend-${idA}`).waitFor({ timeout: 20_000 });
    await shot(pageA, 'A-03-amistad');
    await shot(pageB, 'B-03-amistad');

    await pageA.getByTestId(`chat-${idB}`).click();
    await pageA.getByTestId('chat-app').waitFor({ timeout: 20_000 });
    let privateA = null;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const listA = await conversationsOf(pageA, worldId);
      assert.equal(listA.status, 200);
      privateA = listA.body.items.find((item) => item.kind === 'private');
      if (privateA !== undefined) break;
      await sleep(250);
    }
    assert.ok(privateA, 'A debe tener un privado con B');
    const conversationId = privateA.conversationId;
    await pageA.getByTestId(`conversation-${conversationId}`).waitFor({ timeout: 20_000 });
    // La app puede haber seleccionado el canal nacional al abrirse; el hilo
    // privado se elige explícitamente antes de escribir.
    await pageA.getByTestId(`conversation-${conversationId}`).click();
    await pageA.waitForFunction(
      () => {
        const input = document.querySelector('[data-testid="chat-input"]');
        return input !== null && 'disabled' in input && input.disabled === false;
      },
      undefined,
      { timeout: 20_000 },
    );

    const firstBody = `Hola B ${suffix}`;
    await pageA.getByTestId('chat-input').fill(firstBody);
    await pageA.getByTestId('chat-send').click();
    await pageA
      .getByTestId('chat-messages')
      .getByText(firstBody, { exact: true })
      .waitFor({ timeout: 20_000 });
    // El badge de B se refresca por sondeo cada 15 s; el timeout debe superar
    // ese intervalo para no fallar por lentitud del runner.
    await pageB.getByTestId('chat-unread').waitFor({ timeout: 25_000 });
    assert.equal(await pageB.getByTestId('chat-unread').textContent(), '1');
    await shot(pageB, 'B-04-no-leido');

    // El centro de notificaciones es persistente e independiente del contador
    // del chat. B debe ver el aviso aunque el mensaje ya exista en el hilo.
    await pageB.getByTestId('phone-bell').click();
    await pageB.getByTestId('notifications-app').waitFor({ timeout: 20_000 });
    const chatNotification = pageB
      .locator('[data-testid="notification-list"]')
      .getByText(firstBody, { exact: true })
      .first();
    await chatNotification.waitFor({ timeout: 30_000 });
    const senderInbox = await pageA.evaluate(async (world) => {
      const response = await fetch(`/worlds/${world}/notifications?limit=100`);
      return { status: response.status, body: await response.json() };
    }, worldId);
    assert.equal(senderInbox.status, 200);
    assert.equal(
      JSON.stringify(senderInbox.body).includes(firstBody),
      false,
      'A no debe recibir una copia de su propio mensaje',
    );
    diagnostics.notificationChatPersisted = true;
    diagnostics.senderInboxHasNoSelfNotification = true;
    await chatNotification.click();
    await pageB.getByRole('button', { name: 'Abrir elemento de origen' }).waitFor({
      timeout: 10_000,
    });
    await pageB.getByRole('button', { name: 'Abrir elemento de origen' }).click();
    await pageB.getByTestId('chat-app').waitFor({ timeout: 20_000 });
    await pageB
      .getByTestId('chat-messages')
      .getByText(firstBody, { exact: true })
      .waitFor({ timeout: 20_000 });
    await shot(pageB, 'B-04b-notificacion-chat');

    await pageB.getByTestId('nav-chat').click();
    await pageB.getByTestId('chat-app').waitFor({ timeout: 20_000 });
    await pageB.getByTestId(`conversation-${conversationId}`).click();
    await pageB
      .getByTestId('chat-messages')
      .getByText(firstBody, { exact: true })
      .waitFor({ timeout: 20_000 });
    await pageB.getByTestId('chat-unread').waitFor({ state: 'detached', timeout: 25_000 });
    await waitForChatStatus(pageB, 'live');
    await waitForChatStatus(pageA, 'live');

    const liveBody = `Mensaje en vivo ${suffix}`;
    await pageA.getByTestId('chat-input').fill(liveBody);
    await pageA.getByTestId('chat-send').click();
    await pageB
      .getByTestId('chat-messages')
      .getByText(liveBody, { exact: true })
      .waitFor({ timeout: 20_000 });
    assert.ok(
      diagnostics.wsFramesB.some((frame) => frame.includes(liveBody)),
      'B debe recibir el mensaje por WebSocket, no solo por HTTP',
    );
    await shot(pageB, 'B-05-mensaje-en-vivo');

    const replyBody = `Respuesta de B ${suffix}`;
    await pageB.getByTestId('chat-input').fill(replyBody);
    await pageB.getByTestId('chat-send').click();
    await pageA
      .getByTestId('chat-messages')
      .getByText(replyBody, { exact: true })
      .waitFor({ timeout: 20_000 });
    assert.ok(
      diagnostics.wsFramesA.some((frame) => frame.includes(replyBody)),
      'A debe recibir la respuesta por WebSocket',
    );
    await shot(pageA, 'A-04-conversacion');
    await shot(pageB, 'B-06-conversacion');

    const conversationList = await conversationsOf(pageA, worldId);
    const nationalId = conversationList.body.items.find(
      (item) => item.kind === 'country',
    )?.conversationId;
    assert.ok(nationalId, 'A debe tener el canal nacional');

    for (let index = 0; index < 55; index += 1) {
      // Reservar margen para los mensajes interactivos en la ventana móvil de un minuto.
      if (index > 0 && index % 16 === 0) await sleep(61_000);
      const body = `Historial ${index.toString().padStart(3, '0')} ${suffix}`;
      const sent = await directSend(pageB, worldId, conversationId, body);
      assert.equal(sent.status, 201, `B debe poder sembrar historial (${index})`);
    }
    await pageA.getByTestId(`conversation-${nationalId}`).click();
    await pageA.getByTestId(`conversation-${conversationId}`).click();
    const olderButton = pageA.getByRole('button', { name: 'Cargar anteriores' });
    await olderButton.waitFor({ timeout: 20_000 });

    let releaseOlder = () => {};
    const olderGate = new Promise((resolve) => {
      releaseOlder = resolve;
    });
    let olderIntercepted = false;
    await pageA.route('**/chat/conversations/*/messages?*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() === 'GET' && url.searchParams.has('beforeSeq')) {
        olderIntercepted = true;
        await olderGate;
      }
      await route.continue();
    });
    await olderButton.click();
    for (let attempt = 0; attempt < 100 && !olderIntercepted; attempt += 1) await sleep(20);
    assert.ok(olderIntercepted, 'la carga de mensajes anteriores debe quedar retenida');
    await pageA.getByTestId(`conversation-${nationalId}`).click();
    releaseOlder();
    await sleep(500);
    assert.equal(
      await pageA
        .getByTestId('chat-messages')
        .getByText(`Historial 000 ${suffix}`, { exact: true })
        .count(),
      0,
      'la página anterior del privado no puede aparecer en el canal nacional',
    );
    await pageA.getByTestId(`conversation-${conversationId}`).click();
    await pageA
      .getByTestId('chat-messages')
      .getByText(`Historial 000 ${suffix}`, { exact: true })
      .waitFor({ timeout: 20_000 });
    await pageA.unroute('**/chat/conversations/*/messages?*');

    const delayedBody = `Envío lento de A ${suffix}`;
    const whileAwayBody = `Mensaje de B mientras A está fuera ${suffix}`;
    let releaseDelayed = () => {};
    const delayedGate = new Promise((resolve) => {
      releaseDelayed = resolve;
    });
    let intercepted = false;
    await pageA.route('**/chat/conversations/*/messages', async (route) => {
      const request = route.request();
      if (request.method() === 'POST' && (request.postData() ?? '').includes(delayedBody)) {
        intercepted = true;
        await delayedGate;
      }
      await route.continue();
    });
    await pageA.getByTestId('chat-input').fill(delayedBody);
    await pageA.getByTestId('chat-send').click();
    for (let attempt = 0; attempt < 100 && !intercepted; attempt += 1) await sleep(20);
    assert.ok(intercepted, 'el envío de A debe quedar retenido');
    await pageA.getByTestId(`conversation-${nationalId}`).click();
    await pageA.getByTestId('chat-thread-title').waitFor({ timeout: 10_000 });
    assert.equal(await pageA.getByTestId('chat-thread-title').textContent(), 'Avisos nacionales');
    releaseDelayed();
    await pageB.getByTestId('chat-input').fill(whileAwayBody);
    await pageB.getByTestId('chat-send').click();
    await pageB
      .getByTestId('chat-messages')
      .getByText(whileAwayBody, { exact: true })
      .waitFor({ timeout: 20_000 });
    await sleep(500);
    assert.equal(
      await pageA.getByTestId('chat-messages').getByText(delayedBody, { exact: true }).count(),
      0,
      'la respuesta tardía de A no puede aparecer en el canal nacional',
    );
    assert.equal(
      await pageA.getByTestId('chat-messages').getByText(whileAwayBody, { exact: true }).count(),
      0,
      'un mensaje del privado no puede aparecer en el canal nacional',
    );
    await pageA.getByTestId(`conversation-${conversationId}`).click();
    await pageA
      .getByTestId('chat-messages')
      .getByText(delayedBody, { exact: true })
      .waitFor({ timeout: 20_000 });
    await pageA
      .getByTestId('chat-messages')
      .getByText(whileAwayBody, { exact: true })
      .waitFor({ timeout: 20_000 });
    await pageA.unroute('**/chat/conversations/*/messages');
    await shot(pageA, 'A-04b-cambio-rapido');

    const historyA = await historyOf(pageA, worldId, conversationId);
    const historyB = await historyOf(pageB, worldId, conversationId);
    assert.equal(historyA.status, 200);
    assert.equal(historyB.status, 200);
    assert.deepEqual(
      historyA.body.items.map((item) => [item.seq, item.body]),
      historyB.body.items.map((item) => [item.seq, item.body]),
    );
    assert.equal(
      new Set(historyA.body.items.map((item) => item.seq)).size,
      historyA.body.items.length,
    );
    assert.ok(historyA.body.items.some((item) => item.body === firstBody));
    assert.ok(historyA.body.items.some((item) => item.body === liveBody));
    assert.ok(historyA.body.items.some((item) => item.body === replyBody));

    await pageA.reload();
    await pageA.getByTestId('session-user').waitFor({ timeout: 20_000 });
    await pageA.getByTestId('nav-chat').click();
    await pageA.getByTestId(`conversation-${conversationId}`).click();
    await revealOlderMessage(pageA, replyBody);
    await pageB.reload();
    await pageB.getByTestId('session-user').waitFor({ timeout: 20_000 });
    await pageB.getByTestId('nav-chat').click();
    await pageB.getByTestId(`conversation-${conversationId}`).click();
    await revealOlderMessage(pageB, replyBody);
    await shot(pageA, 'A-05-tras-recarga');
    await shot(pageB, 'B-07-tras-recarga');

    const beforeLogout = await historyOf(pageA, worldId, conversationId);
    const lastSeq = beforeLogout.body.items.at(-1).seq;
    await pageA.getByTestId('logout-button').click();
    await pageA.getByTestId('identifier').waitFor({ timeout: 20_000 });
    const pendingBody = `Pendiente sin sesión ${suffix}`;
    await pageB.getByTestId('chat-input').fill(pendingBody);
    await pageB.getByTestId('chat-send').click();
    await pageB
      .getByTestId('chat-messages')
      .getByText(pendingBody, { exact: true })
      .waitFor({ timeout: 20_000 });
    await loginOnly(pageA, emailA, password);
    assert.ok((await pageA.getByTestId('session-user').textContent())?.includes(usernameA));
    await pageA.getByTestId('nav-chat').click();
    await pageA.getByTestId(`conversation-${conversationId}`).click();
    await pageA
      .getByTestId('chat-messages')
      .getByText(pendingBody, { exact: true })
      .waitFor({ timeout: 20_000 });
    const pending = await historyOf(pageA, worldId, conversationId, `&afterSeq=${lastSeq}`);
    assert.equal(pending.body.items.length, 1);
    assert.equal(pending.body.items[0].body, pendingBody);
    await shot(pageA, 'A-06-tras-relogin');

    restarting = true;
    try {
      await restartApi();
    } finally {
      restarting = false;
    }
    await waitForChatStatus(pageA, 'live', 40_000);
    await waitForChatStatus(pageB, 'live', 40_000);
    const afterRestartBody = `Tras reiniciar API ${suffix}`;
    await pageA.getByTestId('chat-input').fill(afterRestartBody);
    await pageA.getByTestId('chat-send').click();
    await pageB
      .getByTestId('chat-messages')
      .getByText(afterRestartBody, { exact: true })
      .waitFor({ timeout: 30_000 });
    const afterRestart = await historyOf(pageB, worldId, conversationId);
    assert.equal(
      new Set(afterRestart.body.items.map((item) => item.seq)).size,
      afterRestart.body.items.length,
    );
    await shot(pageA, 'A-07-tras-reinicio-api');
    await shot(pageB, 'B-08-tras-reinicio-api');

    // La notificación ya leída sobrevive al reinicio real de la API.
    await pageB.getByTestId('phone-bell').click();
    await pageB.getByTestId('notifications-app').waitFor({ timeout: 20_000 });
    await pageB
      .locator('[data-testid="notification-list"]')
      .getByText(firstBody, { exact: true })
      .waitFor({ timeout: 20_000 });
    diagnostics.notificationPersistedAfterRestart = true;
    await shot(pageB, 'B-08b-notificacion-persistida');
    await pageB.getByTestId('nav-chat').click();
    await pageB.getByTestId(`conversation-${conversationId}`).click();
    await waitForChatStatus(pageB, 'live', 30_000);

    const closesBeforeBlock = diagnostics.wsEvents.filter(
      (event) => event.player === 'B' && event.type === 'close',
    ).length;
    await pageA.getByTestId('nav-social').click();
    await pageA.getByTestId('social-app').waitFor({ timeout: 20_000 });
    await pageA.getByTestId(`block-${idB}`).click();
    await pageA.getByTestId(`friend-${idB}`).waitFor({ state: 'detached', timeout: 20_000 });
    await pageA.getByTestId('nav-chat').click();
    await pageA.getByTestId('chat-app').waitFor({ timeout: 20_000 });
    await pageA
      .getByTestId(`conversation-${conversationId}`)
      .waitFor({ state: 'detached', timeout: 20_000 });
    await pageB.getByTestId('nav-chat').click();
    await pageB.getByTestId('chat-app').waitFor({ timeout: 20_000 });
    await pageB
      .getByTestId(`conversation-${conversationId}`)
      .waitFor({ state: 'detached', timeout: 20_000 });
    const blockedSend = await directSend(pageA, worldId, conversationId, 'no debe pasar');
    assert.ok(
      blockedSend.status === 403 || blockedSend.status === 409,
      `el servidor debe bloquear el envío (${JSON.stringify(blockedSend)})`,
    );
    const blockedAccessB = await pageB.evaluate(
      async ({ world, conversation, profile }) => {
        const history = await fetch(
          `/worlds/${world}/chat/conversations/${conversation}/messages?limit=100`,
        );
        const profileReply = await fetch(`/worlds/${world}/players/${profile}/profile`);
        const conversations = await fetch(`/worlds/${world}/chat/conversations`);
        const body = await conversations.json().catch(() => null);
        return {
          history: history.status,
          profile: profileReply.status,
          conversations: conversations.status,
          conversationIds: (body?.items ?? []).map((item) => item.conversationId),
        };
      },
      { world: worldId, conversation: conversationId, profile: idA },
    );
    assert.equal(blockedAccessB.history, 409, 'B no puede leer el historial tras el bloqueo');
    assert.equal(blockedAccessB.profile, 403, 'B no puede ver el perfil de A tras el bloqueo');
    assert.equal(blockedAccessB.conversations, 200);
    assert.ok(
      !blockedAccessB.conversationIds.includes(conversationId),
      'el privado bloqueado desaparece de la lista de B',
    );
    await sleep(300);
    assert.ok(
      diagnostics.wsEvents.filter((event) => event.player === 'B' && event.type === 'close')
        .length > closesBeforeBlock,
      'el socket abierto de B se cierra al bloquear',
    );
    await shot(pageA, 'A-08-bloqueo');

    await pageA.getByTestId('nav-social').click();
    await pageA.getByTestId('social-tab-buscar').click();
    await pageA.getByTestId('social-search').fill(sessionB.character.name);
    await pageA.getByTestId('social-search-submit').click();
    await pageA.getByTestId(`unblock-${idB}`).waitFor({ timeout: 20_000 });
    await pageA.getByTestId(`unblock-${idB}`).click();
    await pageA.getByTestId(`add-${idB}`).waitFor({ timeout: 20_000 });
    await shot(pageA, 'A-09-desbloqueo');

    // Desbloquear no restaura la amistad: el privado sigue cerrado hasta
    // que ambas partes vuelvan a aceptar una solicitud.
    await pageB
      .getByTestId(`conversation-${conversationId}`)
      .waitFor({ state: 'detached', timeout: 5_000 });

    let limited = 0;
    for (let attempt = 0; attempt < 35; attempt += 1) {
      const status = await pageA.evaluate(
        async ({ world, name }) =>
          (await fetch(`/worlds/${world}/players/search?q=${encodeURIComponent(name)}`)).status,
        { world: worldId, name: sessionB.character.name },
      );
      if (status === 429) {
        limited += 1;
        break;
      }
      assert.equal(status, 200);
    }
    assert.equal(limited, 1, 'la búsqueda debe limitar el ritmo por jugador');

    await pageA.evaluate(async () => {
      const csrf = document.cookie
        .split('; ')
        .find((part) => part.startsWith('__Host-nemesis_csrf='))
        ?.split('=')[1];
      await fetch('/auth/logout', {
        method: 'POST',
        headers: { 'x-csrf-token': csrf ?? '' },
      });
    });
    await pageA.getByTestId('nav-economy').click();
    await pageA.getByTestId('identifier').waitFor({ timeout: 20_000 });
    assert.equal(await pageA.getByTestId('session-user').count(), 0);

    writeFileSync(
      path.join(dir, 'summary.json'),
      JSON.stringify(
        {
          worldId,
          players: { A: { id: idA, username: usernameA }, B: { id: idB, username: usernameB } },
          conversationId,
          messages: historyA.body.items.map((item) => ({
            seq: item.seq,
            senderKind: item.senderKind,
            body: item.body,
          })),
          wsFramesA: diagnostics.wsFramesA.length,
          wsFramesB: diagnostics.wsFramesB.length,
          blockedSend,
          searchRateLimited: limited === 1,
          notificationChatPersisted: diagnostics.notificationChatPersisted === true,
          senderInboxHasNoSelfNotification: diagnostics.senderInboxHasNoSelfNotification === true,
          notificationPersistedAfterRestart: diagnostics.notificationPersistedAfterRestart === true,
          rapidSwitchIsolated: true,
          olderPageIsolated: true,
          sessionRevocationRedirected: true,
        },
        null,
        2,
      ),
    );
    // 502/503 son esperados mientras el E2E reinicia deliberadamente la API.
    const expectedStatus = /status of (400|401|403|409|429|502|503)/;
    const unexpected = diagnostics.consoleErrors.filter((message) => !expectedStatus.test(message));
    assert.equal(unexpected.length, 0, `errores de consola: ${unexpected.join(' | ')}`);
    console.log('    dos jugadores: amistad, chat, persistencia, reinicio, no leídos y bloqueo OK');
    await sleep(50);
    return diagnostics;
  } catch (error) {
    for (const [label, page] of [
      ['A', pageA],
      ['B', pageB],
    ]) {
      diagnostics[`socketStatus${label}`] = await page
        .getByTestId('chat-socket-status')
        .getAttribute('data-status')
        .catch(() => 'missing');
    }
    writeFileSync(
      path.join(dir, 'failure.json'),
      JSON.stringify({ error: String(error.message), diagnostics }, null, 2),
    );
    throw error;
  } finally {
    await contextA.close();
    await contextB.close();
  }
}
