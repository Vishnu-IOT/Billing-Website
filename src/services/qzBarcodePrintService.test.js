import {
  connectQZ,
  getBarcodePrinters,
  getBarcodePrintStatus,
  getSelectedBarcodePrinter,
  isQZConnected,
  printBarcodeLabels,
  printTsplTestLabel,
  selectBarcodePrinter,
} from './qzBarcodePrintService';
import { axios, getAuthHeaders } from '../api/client';

jest.mock('qz-tray', () => ({
  configs: { create: jest.fn(() => 'qz-config') },
  printers: { find: jest.fn() },
  print: jest.fn(),
  security: {
    setCertificatePromise: jest.fn(),
    setSignatureAlgorithm: jest.fn(),
    setSignaturePromise: jest.fn(),
  },
  websocket: {
    connect: jest.fn(),
    disconnect: jest.fn(),
    isActive: jest.fn(),
  },
}));

jest.mock('../api/client', () => ({
  axios: { get: jest.fn(), post: jest.fn() },
  BASE_URL: 'https://api.example.test/api',
  getAuthHeaders: jest.fn(() => ({ headers: { Authorization: 'Bearer test-token' } })),
}));

const qz = jest.requireMock('qz-tray');

describe('qzBarcodePrintService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    qz.websocket.isActive.mockReturnValue(false);
    qz.websocket.connect.mockImplementation(async () => {
      qz.websocket.isActive.mockReturnValue(true);
    });
    qz.websocket.disconnect.mockImplementation(async () => {
      qz.websocket.isActive.mockReturnValue(false);
    });
    qz.printers.find.mockResolvedValue([
      'TVS LP 46 NEO',
      'TVS Label 301',
      'Office Printer',
    ]);
    qz.print.mockResolvedValue(undefined);
    qz.configs.create.mockReturnValue('qz-config');
    axios.get.mockResolvedValue({
      data: { data: { configured: true, certificate: 'test-public-certificate' } },
    });
    axios.post.mockResolvedValue({ data: { data: { signature: 'test-signature' } } });
    getAuthHeaders.mockReturnValue({
      headers: { Authorization: 'Bearer test-token' },
    });
  });

  test('connects to QZ only when requested and discovers installed printers', async () => {
    expect(isQZConnected()).toBe(false);
    await expect(connectQZ()).resolves.toEqual({ connected: true, signed: true });

    expect(qz.websocket.connect).toHaveBeenCalledWith({ retries: 3, delay: 1 });
    expect(qz.security.setCertificatePromise).toHaveBeenCalledTimes(1);
    expect(qz.security.setSignatureAlgorithm).toHaveBeenCalledWith('SHA512');
    const signatureFactory = qz.security.setSignaturePromise.mock.calls[0][0];
    await new Promise((resolve, reject) => signatureFactory('request-to-sign')(resolve, reject));
    expect(axios.post).toHaveBeenCalledWith(
      'https://api.example.test/api/qz/sign',
      { request: 'request-to-sign' },
      expect.objectContaining({
        headers: { Authorization: 'Bearer test-token' },
      }),
    );
    expect(await getBarcodePrinters()).toEqual([
      'TVS LP 46 NEO',
      'TVS Label 301',
      'Office Printer',
    ]);
  });

  test('persists barcode printer selection separately and reports queue detection', async () => {
    await connectQZ();
    selectBarcodePrinter('TVS LP 46 NEO');

    expect(getSelectedBarcodePrinter()).toBe('TVS LP 46 NEO');
    await expect(getBarcodePrintStatus()).resolves.toEqual({
      connected: true,
      printerName: 'TVS LP 46 NEO',
      printerDetected: true,
      status: 'Barcode printer detected',
    });
  });

  test('sends validated PRN4 EPL rows as raw QZ commands', async () => {
    await connectQZ();
    const eplCommands = [
      'I8,A\r\nq812\r\nO\r\nJF\r\nZT\r\nQ203,25\r\nN\r\n',
      ...Array.from({ length: 12 }, () => 'GW0,0,1,1,80\r\n'),
      'P1\r\n',
    ].join('');

    await expect(printBarcodeLabels({
      eplCommands,
      labels: 2,
      printerName: 'TVS LP 46 NEO',
    })).resolves.toEqual({ status: 'submitted', labelsQueued: 2 });
    expect(qz.configs.create).toHaveBeenCalledWith('TVS LP 46 NEO', {
      encoding: 'ISO-8859-1',
      jobName: 'BillFlow PRN4 Barcode Labels',
    });
    expect(qz.print).toHaveBeenCalledWith('qz-config', [{
      type: 'raw',
      format: 'command',
      flavor: 'plain',
      data: eplCommands,
    }]);
  });

  test('rejects malformed EPL and disconnected print requests', async () => {
    await expect(printBarcodeLabels({
      eplCommands: 'I8,A\nq812\nP1\n',
      labels: 1,
      printerName: 'TVS LP 46 NEO',
    })).rejects.toThrow('QZ Tray is disconnected');

    await connectQZ();
    await expect(printBarcodeLabels({
      eplCommands: 'I8,A\nq812\nP1\n',
      labels: 1,
      printerName: 'TVS LP 46 NEO',
    })).rejects.toThrow('invalid commands, dimensions, or graphic data');

    await expect(printBarcodeLabels({
      eplCommands: [
        'I8,A\r\nq812\r\nO\r\nJF\r\nZT\r\nQ203,25\r\nN\r\n',
        ...Array.from({ length: 6 }, () => 'GW800,0,2,1,FFFF\r\n'),
        'P1\r\n',
      ].join(''),
      labels: 1,
      printerName: 'TVS LP 46 NEO',
    })).rejects.toThrow('invalid commands, dimensions, or graphic data');
  });

  test('sends the TSPL test label to the exact discovered QZ printer', async () => {
    await connectQZ();

    await expect(printTsplTestLabel('TVS Label 301')).resolves.toEqual({
      status: 'submitted',
      printerName: 'TVS Label 301',
    });
    expect(qz.configs.create).toHaveBeenCalledWith('TVS Label 301', {
      encoding: 'UTF-8',
      jobName: 'BillFlow TSPL Test Label',
    });
    expect(qz.print).toHaveBeenCalledWith('qz-config', [{
      type: 'raw',
      format: 'command',
      flavor: 'plain',
      data: [
        'SIZE 50 mm, 25 mm\n',
        'GAP 3 mm, 0 mm\n',
        'CLS\n',
        'TEXT 20,20,"3",0,1,1,"TEST ITEM"\n',
        'BARCODE 20,60,"128",50,1,0,2,2,"12345678"\n',
        'PRINT 1,1\n',
      ].join(''),
    }]);
  });

  test('rejects a TSPL test request for an unavailable printer', async () => {
    await connectQZ();
    await expect(printTsplTestLabel('Missing printer')).rejects.toThrow(
      'QZ Tray could not find printer "Missing printer".',
    );
    expect(qz.print).not.toHaveBeenCalled();
  });
});
