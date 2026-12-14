import html2canvas from 'html2canvas';
import {
  composePrn4BitmapRow,
  cropBitmapToInk,
  MAX_PRN4_IMAGE_BASE64_LENGTH,
  PRN4_HEADER,
  PRN4_LAYOUT,
  renderPrn4EplRows,
} from './prn4Epl';

jest.mock('html2canvas', () => jest.fn());

let drawnText;
let drawnImages;
let strikeLineCount;
let strikeLine;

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

function blackBitmap(width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let offset = 0; offset < data.length; offset += 4) {
    data[offset + 3] = 255;
  }
  return { width, height, data };
}

function hasInk(row, x, y) {
  const offset = (y * row.width + x) * 4;
  return row.data[offset + 3] > 16 &&
    (row.data[offset] + row.data[offset + 1] + row.data[offset + 2]) / 3 < 190;
}

describe('PRN4 EPL generation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    drawnText = [];
    drawnImages = [];
    strikeLineCount = 0;
    strikeLine = null;
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      beginPath: jest.fn(),
      createImageData: (width, height) => ({
        data: new Uint8ClampedArray(width * height * 4),
      }),
      drawImage(...args) {
        drawnImages.push(args);
      },
      fillRect: jest.fn(),
      fillText(text) {
        drawnText.push({ text, align: this.textAlign });
      },
      getImageData: (_x, _y, width, height) => {
        const data = new Uint8ClampedArray(width * height * 4);
        data.fill(255);
        return { data };
      },
      lineTo(x, y) {
        strikeLine.end = { x, y };
      },
      measureText: (text) => ({ width: String(text).length * 6 }),
      moveTo(x, y) {
        strikeLine = { start: { x, y } };
      },
      putImageData: jest.fn(),
      restore: jest.fn(),
      save: jest.fn(),
      scale: jest.fn(),
      stroke() {
        strikeLineCount += 1;
      },
      translate: jest.fn(),
    }));
    jest.spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockReturnValue('data:image/png;base64,iVBORw0KGgo=');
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

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('prints four 25 mm square labels per row at 203 DPI', () => {
    expect(PRN4_LAYOUT).toMatchObject({
      dpi: 203,
      printWidthDots: 800,
      labelWidthDots: 200,
      labelHeightDots: 200,
      verticalGapDots: 25,
      columns: [776, 576, 376, 176],
      qrSizeDots: 87,
      qr: { x: 57, y: 38 },
      textRightMarginDots: 11,
      textBoxes: {
        store: { width: 178, height: 18 },
        product: { width: 178, height: 20 },
        mrp: { width: 178, height: 16 },
        price: { width: 178, height: 24 },
      },
      y: {
        storeFirst: 4,
        storeSecond: 22,
        product: 132,
        mrp: 153,
        price: 171,
      },
      centerX: 100,
      text: {
        storeFirst: { baseline: 22, font: '500 15px Georgia, "Times New Roman", serif' },
        storeSecond: { baseline: 40, font: '500 15px Georgia, "Times New Roman", serif' },
        product: { font: '600 14px "Arial Black", Arial, Helvetica, sans-serif' },
        mrp: {
          baseline: 157,
          font: '600 14px Arial, Helvetica, sans-serif',
          fontSize: 14,
        },
        price: { baseline: 176, font: '600 16px "Arial Black", Arial, Helvetica, sans-serif' },
      },
    });
    expect(PRN4_HEADER).toBe('I8,A\r\nq800\r\nO\r\nJF\r\nZT\r\nQ200,25\r\nN\r\n');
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

  test('composes the complete PRN4 row at printer-dot dimensions', () => {
    const first = bitmap(200, 200, [[20, 42]]);
    const second = bitmap(200, 200, [[20, 42]]);
    const row = composePrn4BitmapRow([first, second]);

    expect(row).toMatchObject({
      width: PRN4_LAYOUT.printWidthDots,
      height: PRN4_LAYOUT.labelHeightDots,
    });
    expect(hasInk(row, 620, 42)).toBe(true);
    expect(hasInk(row, 420, 42)).toBe(true);
    expect(hasInk(row, 300, 42)).toBe(false);
    expect(row.data[(42 * row.width + 300) * 4 + 3]).toBe(255);
    expect(row.data[(42 * row.width + 620) * 4 + 3]).toBe(255);
  });

  test('composes blank label areas as opaque white behind text and QR quiet zones', () => {
    const row = composePrn4BitmapRow([bitmap(200, 200, [])]);
    const blankOffset = (100 * row.width + 700) * 4;

    expect(Array.from(row.data.slice(blankOffset, blankOffset + 4)))
      .toEqual([255, 255, 255, 255]);
  });

  test('keeps an asymmetric single-label graphic upright in the composed row', () => {
    const row = composePrn4BitmapRow([bitmap(200, 200, [[20, 30]])]);
    expect(hasInk(row, 620, 30)).toBe(true);
    expect(hasInk(row, 779, 169)).toBe(false);
  });

  test('keeps full-width text graphics within all four labels', () => {
    const fullLabel = blackBitmap(200, 200);

    expect(() => composePrn4BitmapRow([fullLabel, fullLabel, fullLabel, fullLabel]))
      .not.toThrow();
  });

  test('leaves label boundaries unprinted in the composed row', () => {
    const blankLabel = bitmap(200, 200, []);
    const row = composePrn4BitmapRow([blankLabel, blankLabel, blankLabel, blankLabel]);
    [0, 199, 200, 399, 400, 599, 600, 799].forEach((x) => {
      expect(hasInk(row, x, 100)).toBe(false);
    });
    expect(hasInk(row, 100, 0)).toBe(false);
    expect(hasInk(row, 100, 199)).toBe(false);
  });

  test('renders and caches QR/text graphics into PNG rows while preserving copy order', async () => {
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
        ? selector.includes('second') ? 'Amman Store' : 'Shree Kamachi'
        : 'Label content';
      if (selector === '.barcode-label__mrp') {
        node.textContent = 'MRP: ₹10.00/-';
        const value = document.createElement('span');
        value.className = 'barcode-label__mrp-value';
        value.textContent = '₹10.00/-';
        node.appendChild(value);
      }
      if (selector === '.barcode-label__qr') {
        node.appendChild(document.createElement('svg'));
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
    expect(rows.map((row) => row.imageBase64))
      .toEqual(['iVBORw0KGgo=', 'iVBORw0KGgo=']);
    expect(html2canvas).toHaveBeenCalledTimes(1);
    const qrCapture = html2canvas.mock.calls.find(
      ([captureElement]) => captureElement === element.querySelector('.barcode-label__qr'),
    );
    expect(qrCapture).toBeDefined();
    expect(qrCapture[1]).toMatchObject({
      backgroundColor: null,
      scale: PRN4_LAYOUT.dpi / 96,
    });
    expect(qrCapture[1].width * qrCapture[1].scale).toBeCloseTo(
      PRN4_LAYOUT.qrSizeDots,
    );
    expect(qrCapture[1].height * qrCapture[1].scale).toBeCloseTo(
      PRN4_LAYOUT.qrSizeDots,
    );
    expect(drawnImages).toHaveLength(2);
    expect(drawnImages[0][0]).toMatchObject({
      width: PRN4_LAYOUT.labelWidthDots * 4,
      height: PRN4_LAYOUT.labelHeightDots * 4,
    });
    expect(drawnImages[0].slice(1)).toEqual([
      0,
      0,
      PRN4_LAYOUT.labelWidthDots,
      PRN4_LAYOUT.labelHeightDots,
    ]);
    expect(drawnImages[1].slice(1)).toEqual([PRN4_LAYOUT.qr.x, PRN4_LAYOUT.qr.y]);
    expect(drawnText).toEqual(expect.arrayContaining([
      { text: 'SHREE KAMACHI', align: 'center' },
      { text: 'AMMAN STORE', align: 'center' },
      { text: 'LABEL CONTENT', align: 'center' },
      { text: 'MRP: ₹10.00/-', align: 'center' },
    ]));
    expect(strikeLineCount).toBe(1);
    expect(strikeLine.start.x).toBeCloseTo(-9);
    expect(strikeLine.end.x).toBeCloseTo(39);
    expect(strikeLine.start.y).toBeCloseTo(
      -PRN4_LAYOUT.text.mrp.fontSize * 0.35,
    );
    expect(strikeLine.end.y).toBe(strikeLine.start.y);
  });

  test('accepts a composed PNG row slightly above the former 20,000-character cap', async () => {
    const imageBase64 = `iVBORw0KGgo${'A'.repeat(20324 - 11)}`;
    HTMLCanvasElement.prototype.toDataURL.mockReturnValue(
      `data:image/png;base64,${imageBase64}`,
    );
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
      node.textContent = selector === '.barcode-label__qr' ? '' : 'Test';
      if (selector === '.barcode-label__qr') {
        node.appendChild(document.createElement('svg'));
      }
      element.appendChild(node);
    });

    await expect(renderPrn4EplRows(
      [{ productId: 'test' }],
      new Map([['test', element]]),
    )).resolves.toEqual([{ imageBase64, labels: 1 }]);
    expect(MAX_PRN4_IMAGE_BASE64_LENGTH).toBe(25000);
  });
});
