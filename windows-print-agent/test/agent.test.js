'use strict';

const assert = require('node:assert/strict');
const { deflateSync } = require('node:zlib');
const { after, before, test } = require('node:test');
const { createServer, validateAgentConfig } = require('../server');

const ORIGIN = 'http://localhost:3000';
const SECRET = 'a'.repeat(43);
const BASE_CONFIG = {
  host: '127.0.0.1',
  port: 17321,
  printerQueue: 'Test Queue',
  dpi: 203,
  labelWidthMm: 101.5,
  rowPitchMm: 28.5,
  columns: 4,
  offsetsMm: { x: 0, y: 0 },
  scaling: 'none',
  fitToPage: false,
  allowedOrigins: [ORIGIN],
  pairingSecret: SECRET
};

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let value = n;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  crcTable[n] = value >>> 0;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])));
  return Buffer.concat([length, typeBuffer, data, checksum]);
}

function createPng() {
  const width = 812;
  const height = 228;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const scanline = Buffer.alloc(1 + width * 4);
  const raw = Buffer.alloc(scanline.length * height);
  for (let row = 0; row < height; row += 1) scanline.copy(raw, row * scanline.length);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]).toString('base64');
}

const imageData = createPng();
const payload = {
  images: [{ data: imageData, width: 812, height: 228, labels: 4 }],
  labelsQueued: 4
};

let server;
let baseUrl;
const printed = [];
const loggedErrors = [];
const requestLogs = [];
let currentPrinterStatus = 'Normal';

before(async () => {
  const config = {
    allowedOrigins: [ORIGIN],
    pairingSecret: SECRET
  };
  server = createServer(config, {
    async getStatus() {
      return {
        queue: 'Test Queue',
        printerStatus: currentPrinterStatus,
        ready: !/offline|paused|error|notavailable/i.test(currentPrinterStatus)
      };
    },
    async print(value) {
      printed.push(value);
      return { submittedRows: value.images.length, jobId: null };
    }
  }, {
    log(message) { requestLogs.push(message); },
    error(message) { loggedErrors.push(message); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

function headers(extra = {}) {
  return {
    Origin: ORIGIN,
    Authorization: `Bearer ${SECRET}`,
    ...extra
  };
}

test('requires exact origin and bearer pairing secret', async () => {
  const noOrigin = await fetch(`${baseUrl}/health`, { headers: { Authorization: `Bearer ${SECRET}` } });
  assert.equal(noOrigin.status, 403);
  const wrongOrigin = await fetch(`${baseUrl}/health`, { headers: { ...headers(), Origin: 'http://localhost:3001' } });
  assert.equal(wrongOrigin.status, 403);
  const noSecret = await fetch(`${baseUrl}/health`, { headers: { Origin: ORIGIN } });
  assert.equal(noSecret.status, 200);
  assert.deepEqual(await noSecret.json(), { success: true });

  const noSecretStatus = await fetch(`${baseUrl}/printer/status`, { headers: { Origin: ORIGIN } });
  assert.equal(noSecretStatus.status, 401);
  assert.deepEqual(await noSecretStatus.json(), {
    success: false,
    message: 'Valid bearer pairing secret required.'
  });
});

test('serves health and authenticated queue status', async () => {
  const health = await fetch(`${baseUrl}/health`, { headers: headers() });
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { success: true });

  const status = await fetch(`${baseUrl}/printer/status`, { headers: headers() });
  assert.equal(status.status, 200);
  assert.deepEqual(await status.json(), {
    success: true,
    data: { printerName: 'Test Queue', status: 'Normal', ready: true }
  });

  for (const queueStatus of ['Paused', 'Offline', 'Error']) {
    currentPrinterStatus = queueStatus;
    const unavailable = await fetch(`${baseUrl}/printer/status`, { headers: headers() });
    assert.equal((await unavailable.json()).data.ready, false);
  }
  currentPrinterStatus = 'Normal';
});

test('accepts finite configured offsets only within ten millimetres', () => {
  assert.doesNotThrow(() => validateAgentConfig({
    ...BASE_CONFIG,
    offsetsMm: { x: -10, y: 10 }
  }));
  for (const offset of [
    { x: 10.01, y: 0 },
    { x: 0, y: -10.01 },
    { x: Number.NaN, y: 0 },
    { x: 0, y: Number.POSITIVE_INFINITY },
    { x: '1', y: 0 }
  ]) {
    assert.throws(() => validateAgentConfig({ ...BASE_CONFIG, offsetsMm: offset }));
  }
});

test('grants private-network preflight only when an allowed origin requests it', async () => {
  const allowed = await fetch(`${baseUrl}/print`, {
    method: 'OPTIONS',
    headers: {
      Origin: ORIGIN,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Private-Network': 'true'
    }
  });
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-private-network'), 'true');

  const notRequested = await fetch(`${baseUrl}/print`, {
    method: 'OPTIONS',
    headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST' }
  });
  assert.equal(notRequested.status, 204);
  assert.equal(notRequested.headers.get('access-control-allow-private-network'), null);

  const invalidMethod = await fetch(`${baseUrl}/print`, {
    method: 'OPTIONS',
    headers: {
      Origin: ORIGIN,
      'Access-Control-Request-Method': 'DELETE',
      'Access-Control-Request-Private-Network': 'true'
    }
  });
  assert.equal(invalidMethod.status, 400);
  assert.equal(invalidMethod.headers.get('access-control-allow-private-network'), null);

  const wrongOrigin = await fetch(`${baseUrl}/print`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://attacker.example',
      'Access-Control-Request-Private-Network': 'true'
    }
  });
  assert.equal(wrongOrigin.status, 403);
  assert.equal(wrongOrigin.headers.get('access-control-allow-private-network'), null);
});

test('validates and submits supported PNG rows through injected adapter', async () => {
  const response = await fetch(`${baseUrl}/print`, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload)
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    success: true,
    data: { jobId: null, labelsQueued: 4, status: 'submitted' }
  });
  assert.equal(printed.length, 1);
  assert.equal(printed[0].images[0].width, 812);
  const requestLog = requestLogs[requestLogs.length - 1];
  assert.match(requestLog, /POST \/print 200 .*labelsQueued=4 jobId=unavailable/);
  assert.equal(requestLog.includes(imageData), false);
  assert.equal(requestLog.includes(SECRET), false);
});

test('rejects mismatched label counts and malformed PNG payloads', async () => {
  const mismatch = await fetch(`${baseUrl}/print`, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ ...payload, labelsQueued: 3 })
  });
  assert.equal(mismatch.status, 400);

  const corrupt = {
    images: [{ ...payload.images[0], data: Buffer.from('not png').toString('base64') }],
    labelsQueued: 4
  };
  const badPng = await fetch(`${baseUrl}/print`, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(corrupt)
  });
  assert.equal(badPng.status, 400);
  assert.equal(printed.length, 1);
  const errorLog = loggedErrors[loggedErrors.length - 1];
  assert.match(errorLog, /ERROR POST \/print 400 INVALID_PRINT_REQUEST/);
  assert.equal(errorLog.includes(imageData), false);
  assert.equal(errorLog.includes(SECRET), false);

  const attemptedOverride = await fetch(`${baseUrl}/print`, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ ...payload, offsetsMm: { x: 10, y: -10 } })
  });
  assert.equal(attemptedOverride.status, 400);
  assert.equal(printed.length, 1);
});
