import html2canvas from 'html2canvas';
import {
  bitmapToEplGraphicCommand,
  buildPrn4EplRow,
  cropBitmapToInk,
  PRN4_HEADER,
  PRN4_LAYOUT,
  renderPrn4EplRows,
} from './prn4Epl';

jest.mock('html2canvas', () => jest.fn());

function bitmap(width, height, blackPixels) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let offset = 0; offset < data.length; offset += 4) {
    data[offset] = 255;
    data[offset + 1] = 255;
    data[offset + 2] = 255;
    data[offset + 3] = 255;
  }
  blackPixels.forEach(([x, y]) => {
    const offset = (y * width + x) * 4;
    data[offset] = 0;
    data[offset + 1] = 0;
    data[offset + 2] = 0;
  });
  return { width, height, data };
}

function onePixelLabel() {
  const pixel = bitmap(1, 1, [[0, 0]]);
  return {
    storeFirst: pixel,
    product: pixel,
    price: pixel,
    qr: pixel,
    mrp: pixel,
    storeSecond: pixel,
  };
}

describe('PRN4 EPL generation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    html2canvas.mockImplementation(async (_element, options) => {
      const width = Math.round(options.width * PRN4_LAYOUT.dpi / 96);
      const height = Math.round(options.height * PRN4_LAYOUT.dpi / 96);
      return {
        width,
        height,
        getContext: () => ({
          getImageData: () => bitmap(width, height, [[Math.floor(width / 2), Math.floor(height / 2)]]),
        }),
      };
    });
  });

  test('retains the source PRN4 media geometry and ordered X anchors', () => {
    expect(PRN4_LAYOUT).toMatchObject({
      dpi: 203,
      printWidthDots: 812,
      labelWidthDots: 203,
      labelHeightDots: 203,
      verticalGapDots: 25,
      columns: [788, 585, 382, 179],
      qrSizeDots: 87,
    });
    expect(PRN4_HEADER).toBe('I8,A\r\nq812\r\nO\r\nJF\r\nZT\r\nQ203,25\r\nN\r\n');
  });

  test('packs a one-bit graphic MSB-first and rotates it 180 degrees', () => {
    const image = bitmap(8, 2, [[0, 0], [6, 1]]);

    expect(bitmapToEplGraphicCommand(image, 100, 100)).toBe(
      'GW92,100,1,2,4001\r\n',
    );
  });

  test('crops whitespace from text graphics while preserving printable pixels', () => {
    const image = bitmap(6, 5, [[2, 1], [3, 2]]);
    const cropped = cropBitmapToInk(image, 0);

    expect(cropped).toMatchObject({
      width: 2,
      height: 2,
      offsetX: 2,
      offsetY: 1,
      sourceWidth: 6,
      sourceHeight: 5,
    });
    expect(cropped.data[(0 * 2 + 0) * 4]).toBe(0);
    expect(cropped.data[(1 * 2 + 1) * 4]).toBe(0);
  });

  test('keeps centered text aligned when trimming its whitespace', () => {
    const text = bitmap(8, 3, [
      [2, 1],
      [3, 1],
      [4, 1],
      [5, 1],
    ]);

    expect(bitmapToEplGraphicCommand(cropBitmapToInk(text, 0), 100, 10))
      .toBe('GW90,11,1,1,0F\r\n');
  });

  test('maps label graphics to the PRN4 command anchors and keeps partial rows blank', () => {
    const row = buildPrn4EplRow([onePixelLabel(), onePixelLabel()]);
    const graphics = row.commands
      .slice(PRN4_HEADER.length)
      .split('\r\n')
      .filter((line) => line.startsWith('GW'));

    expect(row.labels).toBe(2);
    expect(graphics).toEqual([
      'GW780,3,1,1,01',
      'GW770,40,1,1,01',
      'GW765,173,1,1,01',
      'GW746,58,1,1,01',
      'GW732,150,1,1,01',
      'GW778,22,1,1,01',
      'GW577,3,1,1,01',
      'GW567,40,1,1,01',
      'GW562,173,1,1,01',
      'GW543,58,1,1,01',
      'GW529,150,1,1,01',
      'GW575,22,1,1,01',
    ]);
    expect(row.commands.endsWith('P1\r\n')).toBe(true);
  });

  test('renders and caches QR/text graphics while preserving copy count and row order', async () => {
    const element = document.createElement('div');
    [
      '.barcode-label__store-first',
      '.barcode-label__store-second',
      '.barcode-label__product',
      '.barcode-label__qr',
      '.barcode-label__mrp',
      '.barcode-label__selling-price',
    ].forEach((selector) => {
      const node = document.createElement('div');
      node.className = selector.slice(1);
      node.textContent = selector.includes('store')
        ? selector.includes('second') ? 'AMMAN STORE' : 'SHREE KAMACHI'
        : 'Label content';
      if (selector === '.barcode-label__qr') {
        const canvas = document.createElement('canvas');
        canvas.width = PRN4_LAYOUT.qrSizeDots * 2;
        canvas.height = PRN4_LAYOUT.qrSizeDots * 2;
        canvas.getContext = () => ({
          getImageData: () => bitmap(
            canvas.width,
            canvas.height,
            [
              [0, 0],
              [1, 0],
              [0, 1],
              [1, 1],
              [canvas.width - 2, canvas.height - 2],
              [canvas.width - 1, canvas.height - 2],
              [canvas.width - 2, canvas.height - 1],
              [canvas.width - 1, canvas.height - 1],
            ],
          ),
        });
        node.appendChild(canvas);
      }
      element.appendChild(node);
    });

    const rows = await renderPrn4EplRows(
      [
        { productId: '10' },
        { productId: '10' },
        { productId: '10' },
        { productId: '10' },
        { productId: '10' },
      ],
      new Map([['10', element]]),
    );

    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.labels)).toEqual([4, 1]);
    expect(rows[0].commands.startsWith(PRN4_HEADER)).toBe(true);
    expect(rows[0].commands.split('\r\n').filter((line) => line.startsWith('GW')))
      .toHaveLength(24);
    expect(rows[1].commands.split('\r\n').filter((line) => line.startsWith('GW')))
      .toHaveLength(6);
    const qrGraphic = rows[0].commands
      .split('\r\n')
      .find((line) => /^GW\d+,58,11,87,/.test(line));
    expect(qrGraphic).toBeDefined();
    expect(qrGraphic.match(/^GW\d+,58,11,87,([0-9A-F]+)$/)[1])
      .toHaveLength(11 * 87 * 2);
    expect(html2canvas).toHaveBeenCalledTimes(5);
  });

  test('rejects graphics whose PRN4 anchor falls outside the print area', () => {
    expect(() => bitmapToEplGraphicCommand(bitmap(16, 16, [[0, 0]]), 5, 5))
      .toThrow('falls outside the configured print area');
  });
});
