import qz from 'qz-tray';
import { axios, BASE_URL, getAuthHeaders } from '../api/client';
import { PRN4_HEADER, PRN4_LAYOUT } from '../utils/prn4Epl';

const BARCODE_PRINTER_STORAGE_KEY = 'billflow-barcode-qz-printer';
const MAX_SIGNED_EPL_LENGTH = 17000;
const GRAPHICS_PER_LABEL = 6;
const TSPL_TEST_COMMANDS = [
  'SIZE 50 mm, 25 mm\n',
  'GAP 3 mm, 0 mm\n',
  'CLS\n',
  'TEXT 20,20,"3",0,1,1,"TEST ITEM"\n',
  'BARCODE 20,60,"128",50,1,0,2,2,"12345678"\n',
  'PRINT 1,1\n',
].join('');

let connectionPromise = null;
let signingConfigurationPromise = null;

function isConnected() {
  return Boolean(qz?.websocket?.isActive?.());
}

async function configureSigning() {
  if (!signingConfigurationPromise) {
    signingConfigurationPromise = axios
      .get(`${BASE_URL}/qz/signing-config`, getAuthHeaders())
      .then((response) => response.data?.data)
      .catch((error) => {
        signingConfigurationPromise = null;
        throw new Error(
          error.response?.data?.message || 'Could not load QZ Tray signing settings.',
        );
      });
  }

  const signing = await signingConfigurationPromise;
  if (!signing?.configured) return { signed: false };
  if (!signing.certificate) {
    throw new Error('QZ Tray signing is enabled but its public certificate is missing.');
  }

  qz.security.setCertificatePromise((resolve) => resolve(signing.certificate));
  qz.security.setSignatureAlgorithm('SHA512');
  qz.security.setSignaturePromise((toSign) => (resolve, reject) => {
    axios
      .post(`${BASE_URL}/qz/sign`, { request: toSign }, getAuthHeaders())
      .then((response) => {
        const signature = response.data?.data?.signature;
        if (!signature) {
          reject(new Error('The server did not return a QZ Tray signature.'));
          return;
        }
        resolve(signature);
      })
      .catch((error) => {
        reject(new Error(
          error.response?.data?.message || 'The server could not sign the QZ Tray request.',
        ));
      });
  });

  return { signed: true };
}

export async function connectQZ() {
  if (isConnected()) return { connected: true };
  if (connectionPromise) return connectionPromise;

  connectionPromise = (async () => {
    const signing = await configureSigning();
    await qz.websocket.connect({ retries: 3, delay: 1 });
    return { connected: true, signed: signing.signed };
  })().finally(() => {
    connectionPromise = null;
  });

  return connectionPromise;
}

export async function disconnectQZ() {
  if (!isConnected()) return false;
  await qz.websocket.disconnect();
  return true;
}

export function isQZConnected() {
  return isConnected();
}

export async function getBarcodePrinters() {
  if (!isConnected()) {
    throw new Error('Connect to QZ Tray before discovering printers.');
  }
  const printers = await qz.printers.find();
  return Array.isArray(printers) ? printers : printers ? [printers] : [];
}

export function selectBarcodePrinter(printerName) {
  const selected = String(printerName || '').trim();
  if (!selected) {
    throw new Error('Select a barcode printer.');
  }
  window.localStorage.setItem(BARCODE_PRINTER_STORAGE_KEY, selected);
  return selected;
}

export function getSelectedBarcodePrinter() {
  return window.localStorage.getItem(BARCODE_PRINTER_STORAGE_KEY) || '';
}

export async function getBarcodePrintStatus(printerName = getSelectedBarcodePrinter()) {
  const connected = isConnected();
  if (!connected) {
    return {
      connected: false,
      printerName: printerName || '',
      printerDetected: false,
      status: 'QZ Tray disconnected',
    };
  }

  const printers = await getBarcodePrinters();
  const selected = String(printerName || '').trim();
  const printerDetected = Boolean(selected && printers.includes(selected));
  return {
    connected: true,
    printerName: selected,
    printerDetected,
    status: printerDetected ? 'Barcode printer detected' : 'Select a barcode printer',
  };
}

function isValidPrn4Job(eplCommands, labels) {
  if (
    typeof eplCommands !== 'string' ||
    eplCommands.length === 0 ||
    eplCommands.length > MAX_SIGNED_EPL_LENGTH ||
    !eplCommands.startsWith(PRN4_HEADER) ||
    !eplCommands.endsWith('P1\r\n')
  ) {
    return false;
  }

  const body = eplCommands.slice(PRN4_HEADER.length);
  if (!body.endsWith('P1\r\n')) return false;
  const lines = body.slice(0, -4).split('\r\n').filter(Boolean);
  if (lines.length !== labels * GRAPHICS_PER_LABEL) {
    return false;
  }

  return lines.every((line) => {
    const match = /^GW(\d+),(\d+),(\d+),(\d+),([0-9A-F]+)$/.exec(line);
    if (!match) return false;
    const [, xValue, yValue, bytesValue, heightValue, data] = match;
    const x = Number(xValue);
    const y = Number(yValue);
    const bytesPerRow = Number(bytesValue);
    const height = Number(heightValue);
    return (
      Number.isInteger(x) &&
      Number.isInteger(y) &&
      Number.isInteger(bytesPerRow) &&
      Number.isInteger(height) &&
      x >= 0 &&
      y >= 0 &&
      bytesPerRow > 0 &&
      height > 0 &&
      x + bytesPerRow * 8 <= PRN4_LAYOUT.printWidthDots &&
      y + height <= PRN4_LAYOUT.labelHeightDots &&
      data.length === bytesPerRow * height * 2
    );
  });
}

export async function printBarcodeLabels({ eplCommands, labels, printerName }) {
  const selected = String(printerName || '').trim();
  if (!isConnected()) {
    throw new Error('QZ Tray is disconnected. Start QZ Tray and connect again.');
  }
  if (!selected) {
    throw new Error('Select a barcode printer before printing.');
  }
  if (!Number.isInteger(labels) || labels < 1 || labels > PRN4_LAYOUT.columns.length) {
    throw new Error('A PRN4 print request must contain between one and four labels.');
  }
  if (!isValidPrn4Job(eplCommands, labels)) {
    throw new Error('A PRN4 EPL job has invalid commands, dimensions, or graphic data.');
  }

  const config = qz.configs.create(selected, {
    encoding: 'ISO-8859-1',
    jobName: 'BillFlow PRN4 Barcode Labels',
  });
  const data = [{
    type: 'raw',
    format: 'command',
    flavor: 'plain',
    data: eplCommands,
  }];
  await qz.print(config, data);
  return { status: 'submitted', labelsQueued: labels };
}

export async function printTsplTestLabel(printerName) {
  const selected = String(printerName || '').trim();
  if (!isConnected()) {
    throw new Error('QZ Tray is disconnected. Start QZ Tray and connect again.');
  }
  if (!selected) {
    throw new Error('Enter the exact QZ Tray printer name for the TSPL test.');
  }

  const printers = await getBarcodePrinters();
  if (!printers.includes(selected)) {
    throw new Error(`QZ Tray could not find printer "${selected}".`);
  }

  const config = qz.configs.create(selected, {
    encoding: 'UTF-8',
    jobName: 'BillFlow TSPL Test Label',
  });
  const data = [{
    type: 'raw',
    format: 'command',
    flavor: 'plain',
    data: TSPL_TEST_COMMANDS,
  }];
  await qz.print(config, data);
  return { status: 'submitted', printerName: selected };
}
