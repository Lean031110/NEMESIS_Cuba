import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createNetworkRecorder,
  describeRequest,
  sanitizePath,
  summarizeNetwork,
} from './network-log.mjs';

function fakeRequest({
  method = 'GET',
  url = 'https://edge.example/',
  resourceType = 'fetch',
  error,
} = {}) {
  return {
    method: () => method,
    url: () => url,
    resourceType: () => resourceType,
    failure: () => (error === undefined ? null : { errorText: error }),
  };
}

function fakeResponse(request, status) {
  return { status: () => status, request: () => request };
}

test('la ruta descarta la query y el fragmento', () => {
  assert.equal(
    sanitizePath('https://edge.example/public/content/news?page=1&token=secreto#top'),
    '/public/content/news',
  );
  assert.equal(sanitizePath('https://edge.example/?utm_source=x'), '/');
});

test('un segmento largo sin extensión se redacta y los assets conservan su nombre', () => {
  assert.equal(
    sanitizePath('https://edge.example/verificar-correo/AbCdEf0123456789AbCdEf0123456789AbCdEf01'),
    '/verificar-correo/[segmento-redactado]',
  );
  assert.equal(
    sanitizePath('https://edge.example/assets/CharacterOnboardingPage-BQisBWny.js'),
    '/assets/CharacterOnboardingPage-BQisBWny.js',
  );
});

test('una URL no analizable o con otro esquema no filtra contenido', () => {
  assert.equal(sanitizePath(''), '[url-no-analizable]');
  assert.equal(sanitizePath('no-es-una-url'), '[url-no-analizable]');
  assert.equal(sanitizePath('data:image/png;base64,AAAA'), '[esquema:data:]');
  assert.equal(sanitizePath('blob:https://edge.example/uuid'), '[esquema:blob:]');
});

test('describeRequest solo conserva método, ruta y tipo de recurso', () => {
  const described = describeRequest(
    fakeRequest({
      method: 'POST',
      url: 'https://edge.example/auth/login?email=persona@example.com',
      resourceType: 'xhr',
    }),
  );
  assert.deepEqual(described, { method: 'POST', path: '/auth/login', resourceType: 'xhr' });
  assert.equal(JSON.stringify(described).includes('persona@example.com'), false);
});

test('el registrador ignora las respuestas por debajo de 400', () => {
  const recorder = createNetworkRecorder();
  recorder.onResponse(fakeResponse(fakeRequest(), 200));
  recorder.onResponse(fakeResponse(fakeRequest(), 304));
  assert.deepEqual(recorder.entries(), []);
});

test('el registrador anota las respuestas 4xx y 5xx con su estado', () => {
  const recorder = createNetworkRecorder();
  recorder.onResponse(
    fakeResponse(fakeRequest({ url: 'https://edge.example/public/status' }), 503),
  );
  recorder.onResponse(fakeResponse(fakeRequest({ url: 'https://edge.example/auth/session' }), 401));
  assert.deepEqual(recorder.entries(), [
    { kind: 'response', method: 'GET', path: '/public/status', resourceType: 'fetch', status: 503 },
    { kind: 'response', method: 'GET', path: '/auth/session', resourceType: 'fetch', status: 401 },
  ]);
});

test('el registrador anota las peticiones sin respuesta', () => {
  const recorder = createNetworkRecorder();
  recorder.onRequestFailed(
    fakeRequest({ url: 'https://edge.example/assets/index-abc.js', error: 'net::ERR_FAILED' }),
  );
  assert.deepEqual(recorder.entries(), [
    {
      kind: 'requestfailed',
      method: 'GET',
      path: '/assets/index-abc.js',
      resourceType: 'fetch',
      error: 'net::ERR_FAILED',
    },
  ]);
});

test('el registrador acota el número de entradas y cuenta las descartadas', () => {
  const recorder = createNetworkRecorder({ limit: 2 });
  for (let index = 0; index < 4; index += 1) {
    recorder.onResponse(fakeResponse(fakeRequest(), 500));
  }
  assert.equal(recorder.entries().length, 2);
  assert.equal(recorder.dropped(), 2);
});

test('el resumen agrupa por método, ruta y desenlace', () => {
  const entries = [
    { kind: 'response', method: 'GET', path: '/public/status', resourceType: 'fetch', status: 503 },
    { kind: 'response', method: 'GET', path: '/public/status', resourceType: 'fetch', status: 503 },
    {
      kind: 'requestfailed',
      method: 'GET',
      path: '/assets/a.js',
      resourceType: 'script',
      error: 'net::ERR_FAILED',
    },
  ];
  assert.deepEqual(summarizeNetwork(entries), [
    'GET /public/status → 503 [fetch] ×2',
    'GET /assets/a.js → sin respuesta (net::ERR_FAILED) [script]',
  ]);
});
