'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { createPrinterAdapter } = require('./printer');
const { validatePrintPayload } = require('./imageProcessor');

const CONFIG_PATH = path.join(__dirname, 'config.json');
const SECRET_PATH = path.join(__dirname, 'pairing.secret');
const MAX_BODY_BYTES = 24 * 1024 * 1024;

function validateAgentConfig(config) {
  if (config.host !== '127.0.0.1' || !Number.isInteger(config.port) ||
      config.port < 1 || config.port > 65535 ||
      typeof config.printerQueue !== 'string' || !config.printerQueue.trim() ||
      config.printerQueue === 'REPLACE_WITH_WINDOWS_PRINTER_QUEUE_NAME' ||
      config.dpi !== 203 || config.labelWidthMm !== 101.5 || config.rowPitchMm !== 28.5 ||
      config.columns !== 4 || !config.offsetsMm ||
      !Number.isFinite(config.offsetsMm.x) || Math.abs(config.offsetsMm.x) > 10 ||
      !Number.isFinite(config.offsetsMm.y) || Math.abs(config.offsetsMm.y) > 10 ||
      config.scaling !== 'none' || config.fitToPage !== false ||
      !Array.isArray(config.allowedOrigins) || config.allowedOrigins.length === 0) {
    throw new Error('config.json has missing or unsupported print agent settings.');
  }

  for (const origin of config.allowedOrigins) {
    if (typeof origin !== 'string' || origin === '*' || origin.trim() !== origin) {
      throw new Error('allowedOrigins must contain exact origins, not wildcards.');
    }
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`Invalid allowed origin: ${origin}`);
    }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== origin) {
      throw new Error(`allowedOrigins entry is not an exact origin: ${origin}`);
    }
  }
  if (new Set(config.allowedOrigins).size !== config.allowedOrigins.length) {
    throw new Error('allowedOrigins contains duplicates.');
  }

  if (typeof config.pairingSecret !== 'string') {
    throw new Error('pairingSecret must be a string.');
  }
  return config;
}

function readConfig() {
  const config = validateAgentConfig(JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')));
  let secret = config.pairingSecret.trim();
  if (!secret) {
    try {
      secret = fs.readFileSync(SECRET_PATH, 'utf8').trim();
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      secret = crypto.randomBytes(32).toString('base64url');
      fs.writeFileSync(SECRET_PATH, `${secret}\n`, { flag: 'wx', mode: 0o600 });
    }
  }
  if (Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('pairingSecret must contain at least 32 bytes.');
  }
  return { ...config, pairingSecret: secret };
}

function sendJson(response, statusCode, body, corsOrigin) {
  response.statusCode = statusCode;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  if (corsOrigin) {
    response.setHeader('Access-Control-Allow-Origin', corsOrigin);
    response.setHeader('Vary', 'Origin');
  }
  response.end(JSON.stringify(body));
}

function isAuthorized(request, secret) {
  const match = /^Bearer ([^\s]+)$/.exec(request.headers.authorization || '');
  if (!match) return false;
  const received = Buffer.from(match[1], 'utf8');
  const expected = Buffer.from(secret, 'utf8');
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    request.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        const error = new Error('Request body exceeds the maximum size.');
        error.statusCode = 413;
        error.code = 'BODY_TOO_LARGE';
        reject(error);
        request.resume();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      if (total > MAX_BODY_BYTES) return;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        const error = new Error('Request body must be valid JSON.');
        error.statusCode = 400;
        error.code = 'INVALID_JSON';
        reject(error);
      }
    });
    request.on('error', reject);
  });
}

function createServer(config, printer, logger = console) {
  const allowedOrigins = new Set(config.allowedOrigins);
  const server = http.createServer({ maxHeaderSize: 16 * 1024 }, async (request, response) => {
    const started = Date.now();
    let route = '/';
    let corsOrigin;
    let statusCode = 500;
    let requestLogMetadata = '';
    const fail = (code, message, error = {}) => {
      statusCode = code;
      const errorCode = /^[A-Z0-9_]+$/.test(error.code || '') ? error.code : 'REQUEST_FAILED';
      let detail = String(message || 'Request failed.');
      detail = detail
        .replaceAll(config.pairingSecret, '[redacted]')
        .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
        .replace(/[A-Za-z0-9+/]{64,}={0,2}/g, '[redacted data]')
        .slice(0, 300);
      const safeRoute = ['/health', '/printer/status', '/print'].includes(route) ? route : '/<other>';
      const line = `[${new Date().toISOString()}] ERROR ${request.method} ${safeRoute} ${code} ${errorCode}: ${detail}`;
      if (typeof logger.error === 'function') logger.error(line);
      else logger.log(line);
      sendJson(response, code, { success: false, message: message || 'Request failed.' }, corsOrigin);
    };
    try {
      const url = new URL(request.url, 'http://127.0.0.1');
      route = url.pathname;
      if (url.search || url.hash) {
        fail(400, 'Query strings and fragments are not supported.', { code: 'UNSUPPORTED_URL' });
        return;
      }

      const origin = request.headers.origin;
      if (typeof origin !== 'string' || !allowedOrigins.has(origin)) {
        fail(403, 'Origin is not allowed.', { code: 'ORIGIN_NOT_ALLOWED' });
        return;
      }
      corsOrigin = origin;

      if (request.method === 'OPTIONS') {
        if (!['/health', '/printer/status', '/print'].includes(route)) {
          fail(404, 'Not found.', { code: 'NOT_FOUND' });
          return;
        }
        const preflightMethod = (request.headers['access-control-request-method'] || '').toUpperCase();
        const allowedPreflightMethod = route === '/print' ? 'POST' : 'GET';
        if (preflightMethod !== allowedPreflightMethod) {
          fail(400, 'Unsupported CORS preflight method.', { code: 'INVALID_PREFLIGHT' });
          return;
        }
        response.statusCode = 204;
        response.setHeader('Access-Control-Allow-Origin', corsOrigin);
        response.setHeader('Vary', 'Origin');
        response.setHeader('Access-Control-Allow-Methods', `${allowedPreflightMethod}, OPTIONS`);
        response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        response.setHeader('Access-Control-Max-Age', '300');
        if ((request.headers['access-control-request-private-network'] || '').toLowerCase() === 'true') {
          response.setHeader('Access-Control-Allow-Private-Network', 'true');
        }
        response.end();
        statusCode = 204;
        return;
      }

      if (request.method === 'GET' && route === '/health') {
        statusCode = 200;
        sendJson(response, statusCode, { success: true }, corsOrigin);
        return;
      }

      if (!isAuthorized(request, config.pairingSecret)) {
        fail(401, 'Valid bearer pairing secret required.', { code: 'UNAUTHORIZED' });
        return;
      }

      if (request.method === 'GET' && route === '/printer/status') {
        try {
          const printerStatus = await printer.getStatus();
          statusCode = 200;
          sendJson(response, statusCode, {
            success: true,
            data: {
              printerName: printerStatus.queue,
              status: printerStatus.printerStatus,
              ready: printerStatus.ready === true
            }
          }, corsOrigin);
        } catch (error) {
          fail(error.statusCode || 503, error.message, error);
        }
        return;
      }

      if (request.method === 'POST' && route === '/print') {
        if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] || '')) {
          fail(415, 'Content-Type must be application/json.', { code: 'UNSUPPORTED_MEDIA_TYPE' });
          return;
        }
        const payload = validatePrintPayload(await readJsonBody(request));
        try {
          const result = await printer.print(payload);
          const jobIdForLog = Number.isSafeInteger(result.jobId) && result.jobId >= 0
            ? result.jobId
            : 'unavailable';
          requestLogMetadata = ` labelsQueued=${payload.labelsQueued} jobId=${jobIdForLog}`;
          statusCode = 200;
          sendJson(response, statusCode, {
            success: true,
            data: {
              jobId: result.jobId === undefined ? null : result.jobId,
              labelsQueued: payload.labelsQueued,
              status: 'submitted'
            }
          }, corsOrigin);
        } catch (error) {
          fail(error.statusCode || 503, error.message, error);
        }
        return;
      }

      fail(404, 'Not found.', { code: 'NOT_FOUND' });
    } catch (error) {
      statusCode = error.statusCode || 400;
      if (!response.headersSent) {
        fail(statusCode, error.message, error);
      } else {
        response.destroy();
      }
    } finally {
      const safeRoute = ['/health', '/printer/status', '/print'].includes(route) ? route : '/<other>';
      logger.log(`[${new Date().toISOString()}] ${request.method} ${safeRoute} ${statusCode} ${Date.now() - started}ms${requestLogMetadata}`);
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  return server;
}

function start() {
  const config = readConfig();
  const printer = createPrinterAdapter(config);
  const server = createServer(config, printer);
  server.listen(config.port, config.host, () => {
    console.log(`BillFlow print agent listening on http://${config.host}:${config.port}`);
    console.log(`Pairing secret (copy to the frontend configuration): ${config.pairingSecret}`);
    console.log('The pairing secret is displayed once per startup and is never written to request logs.');
  });
  server.on('error', (error) => {
    console.error(`Print agent could not start: ${error.message}`);
    process.exitCode = 1;
  });
}

if (require.main === module) {
  try {
    start();
  } catch (error) {
    console.error(`Print agent configuration error: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { createServer, readConfig, validateAgentConfig, MAX_BODY_BYTES };
