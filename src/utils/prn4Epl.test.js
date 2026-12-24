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

const {
  CompressionStream: NodeCompressionStream,
  DecompressionStream: NodeDecompressionStream,
} = require('stream/web');

let drawnText;
let drawnImages;
let drawnFonts;
let drawnStrokes;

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

async function decodeGrayscalePng(imageBase64) {
  const binaryPng = atob(imageBase64);
  const png = Uint8Array.from(binaryPng, (character) => character.charCodeAt(0));
  const view = new DataView(png.buffer);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const bitDepth = png[24];
  const colorType = png[25];
  const idatChunks = [];

  for (let offset = 8; offset < png.length;) {
    const chunkLength = view.getUint32(offset);
    const chunkType = String.fromCharCode(...png.subarray(offset + 4, offset + 8));
    if (chunkType === 'IDAT') {
      idatChunks.push(png.subarray(offset + 8, offset + 8 + chunkLength));
    }
    offset += chunkLength + 12;
  }

  const compressedBytes = new Uint8Array(
    idatChunks.reduce((length, chunk) => length + chunk.length, 0),
  );
  let compressedOffset = 0;
  idatChunks.forEach((chunk) => {
    compressedBytes.set(chunk, compressedOffset);
    compressedOffset += chunk.length;
  });
  const decompression = new DecompressionStream('deflate');
  const reader = decompression.readable.getReader();
  const rawChunksPromise = (async () => {
    const chunks = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) return chunks;
      chunks.push(value);
    }
  })();
  const writer = decompression.writable.getWriter();
  await writer.write(compressedBytes);
  await writer.close();
  const rawChunks = await rawChunksPromise;
  const filtered = new Uint8Array(
    rawChunks.reduce((length, chunk) => length + chunk.length, 0),
  );
  let rawOffset = 0;
  rawChunks.forEach((chunk) => {
    filtered.set(chunk, rawOffset);
    rawOffset += chunk.length;
  });

  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const scanlineOffset = y * (width + 1);
    const filterType = filtered[scanlineOffset];
    for (let x = 0; x < width; x += 1) {
      const left = x > 0 ? pixels[y * width + x - 1] : 0;
      const up = y > 0 ? pixels[(y - 1) * width + x] : 0;
      const upperLeft = y > 0 && x > 0 ? pixels[(y - 1) * width + x - 1] : 0;
      let predictor = 0;
      if (filterType === 1) predictor = left;
      if (filterType === 2) predictor = up;
      if (filterType === 3) predictor = Math.floor((left + up) / 2);
      if (filterType === 4) {
        const estimate = left + up - upperLeft;
        const leftDistance = Math.abs(estimate - left);
        const upDistance = Math.abs(estimate - up);
        const upperLeftDistance = Math.abs(estimate - upperLeft);
        predictor =
          leftDistance <= upDistance && leftDistance <= upperLeftDistance
            ? left
            : upDistance <= upperLeftDistance ? up : upperLeft;
      }
      pixels[y * width + x] =
        (filtered[scanlineOffset + x + 1] + predictor) & 0xff;
    }
  }

  return { width, height, bitDepth, colorType, pixels };
}

describe('PRN4 EPL generation', () => {
  beforeAll(() => {
    global.CompressionStream = NodeCompressionStream;
    global.DecompressionStream = NodeDecompressionStream;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    drawnText = [];
    drawnImages = [];
    drawnFonts = [];
    drawnStrokes = 0;
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      createImageData: (width, height) => ({
        data: new Uint8ClampedArray(width * height * 4),
      }),
      beginPath: jest.fn(),
      drawImage(...args) {
        drawnImages.push(args);
      },
      fillRect: jest.fn(),
      fillText(text) {
        drawnText.push({ text, align: this.textAlign });
        drawnFonts.push({ text, font: this.font });
      },
      getImageData: (_x, _y, width, height) => {
        const data = new Uint8ClampedArray(width * height * 4);
        data.fill(255);
        return { data };
      },
      measureText: (text) => ({ width: String(text).length * 6 }),
      lineTo: jest.fn(),
      moveTo: jest.fn(),
      putImageData: jest.fn(),
      restore: jest.fn(),
      save: jest.fn(),
      scale: jest.fn(),
      stroke: jest.fn(() => {
        drawnStrokes += 1;
      }),
      translate: jest.fn(),
    }));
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
        product: { font: '14px "Arial Black"' },
        mrp: {
          baseline: 157,
          font: '500 14px Arial, Helvetica, sans-serif',
        },
        price: { baseline: 176, font: '15px "Arial Black"' },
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

  test('preserves antialiased text pixels while retaining binary QR conversion', () => {
    const label = bitmap(200, 200, []);
    label.textMask = new Uint8Array(200 * 200);

    const textPixel = (30 * label.width + 20) * 4;
    label.data.set([220, 220, 220, 255], textPixel);
    label.textMask[30 * label.width + 20] = 1;

    const qrPixel = (50 * label.width + 60) * 4;
    label.data.set([100, 100, 100, 255], qrPixel);
    label.textMask[50 * label.width + 60] = 1;

    const row = composePrn4BitmapRow([label]);
    const labelLeft = PRN4_LAYOUT.printWidthDots - PRN4_LAYOUT.labelWidthDots;
    const outputTextPixel = (30 * row.width + labelLeft + 20) * 4;
    const outputQrPixel = (50 * row.width + labelLeft + 60) * 4;

    expect(Array.from(row.data.slice(outputTextPixel, outputTextPixel + 4)))
      .toEqual([220, 220, 220, 255]);
    expect(Array.from(row.data.slice(outputQrPixel, outputQrPixel + 4)))
      .toEqual([0, 0, 0, 255]);
    expect(row).toMatchObject({
      width: 800,
      height: 200,
    });
  });

  test('applies optional threshold only to text pixels, leaving QR conversion unchanged', () => {
    const label = bitmap(200, 200, []);
    label.textMask = new Uint8Array(200 * 200);
    const setGrayPixel = (x, y, shade, isText) => {
      const pixel = y * label.width + x;
      label.data.set([shade, shade, shade, 255], pixel * 4);
      if (isText) label.textMask[pixel] = 1;
    };
    setGrayPixel(20, 30, 120, true);
    setGrayPixel(21, 30, 135, true);
    setGrayPixel(22, 30, 160, true);
    setGrayPixel(60, 50, 135, true);

    const row = composePrn4BitmapRow([label], { textThreshold: 127 });
    const labelLeft = PRN4_LAYOUT.printWidthDots - PRN4_LAYOUT.labelWidthDots;
    const isBlack = (x, y) => hasInk(row, labelLeft + x, y);

    expect(isBlack(20, 30)).toBe(true);
    expect(isBlack(21, 30)).toBe(false);
    expect(isBlack(22, 30)).toBe(false);
    expect(isBlack(60, 50)).toBe(true);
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
    rows.forEach(({ imageBase64 }) => {
      expect(imageBase64).toMatch(/^iVBORw0KGgo/);
      expect(imageBase64.length).toBeLessThanOrEqual(MAX_PRN4_IMAGE_BASE64_LENGTH);
    });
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
    expect(drawnText).toContainEqual({
      text: 'MRP: ₹10.00/-',
      align: 'center',
    });
    expect(drawnFonts).toEqual(expect.arrayContaining([
      { text: 'SHREE KAMACHI', font: '500 15px Georgia, "Times New Roman", serif' },
      { text: 'AMMAN STORE', font: '500 15px Georgia, "Times New Roman", serif' },
      { text: 'LABEL CONTENT', font: '14px "Arial Black"' },
      { text: 'MRP: ₹10.00/-', font: '500 14px Arial, Helvetica, sans-serif' },
      { text: 'Label content', font: '15px "Arial Black"' },
    ]));
    expect(drawnStrokes).toBe(0);

    const priorFontCount = drawnFonts.length;
    await renderPrn4EplRows(
      [{ productId: '10' }],
      new Map([['10', element]]),
      { typeface: 'current', textThreshold: null },
    );
    expect(drawnFonts.slice(priorFontCount)).toContainEqual({
      text: 'LABEL CONTENT',
      font: '600 14px Arial, Helvetica, sans-serif',
    });
  });

  test('encodes four labels as a compact grayscale PNG with antialiased text and a crisp QR', async () => {
    HTMLCanvasElement.prototype.getContext.mockImplementation(() => ({
      beginPath: jest.fn(),
      drawImage: jest.fn(),
      fillRect: jest.fn(),
      fillText: jest.fn(),
      getImageData: (_x, _y, width, height) => {
        const data = new Uint8ClampedArray(width * height * 4);
        data.fill(255);
        if (width === 200 && height === 200) {
          const setPixel = (x, y, shade) => {
            data.set([shade, shade, shade, 255], (y * width + x) * 4);
          };
          [12, 28, 125, 149, 168].forEach((top, lineIndex) => {
            for (let glyph = 0; glyph < 20; glyph += 1) {
              const seed = (glyph + 1) * (lineIndex + 7);
              for (let y = 0; y < 7; y += 1) {
                for (let x = 0; x < 5; x += 1) {
                  if ((seed >>> ((x + y * 3) % 16)) & 1) {
                    const pixelX = 18 + glyph * 8 + x;
                    const pixelY = top + y;
                    setPixel(pixelX, pixelY, 0);
                    setPixel(pixelX + 1, pixelY, 220);
                  }
                }
              }
            }
          });
          setPixel(20, 30, 220);
          setPixel(22, 30, 170);
          setPixel(24, 30, 139);
          setPixel(26, 30, 140);
          for (let moduleY = 0; moduleY < 29; moduleY += 1) {
            for (let moduleX = 0; moduleX < 29; moduleX += 1) {
              const isBlack =
                (moduleY * 17 + moduleX * 31 + moduleY * moduleX * 7) % 11 < 5;
              if (!isBlack) continue;
              for (let y = 0; y < 3; y += 1) {
                for (let x = 0; x < 3; x += 1) {
                  setPixel(57 + moduleX * 3 + x, 38 + moduleY * 3 + y, 0);
                }
              }
            }
          }
          setPixel(100, 81, 0);
        }
        return { data };
      },
      lineTo: jest.fn(),
      measureText: (text) => ({ width: String(text).length * 6 }),
      moveTo: jest.fn(),
      restore: jest.fn(),
      save: jest.fn(),
      scale: jest.fn(),
      stroke: jest.fn(() => {
        drawnStrokes += 1;
      }),
      translate: jest.fn(),
    }));

    const labels = Array.from({ length: 4 }, (_, index) => {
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
      return { productId: String(index + 1), element };
    });

    const rows = await renderPrn4EplRows(
      labels.map(({ productId }) => ({ productId })),
      new Map(labels.map(({ productId, element }) => [productId, element])),
    );
    const imageBase64 = rows[0].imageBase64;
    const decoded = await decodeGrayscalePng(imageBase64);

    expect(rows).toHaveLength(1);
    expect(rows[0].labels).toBe(4);
    expect(imageBase64.length).toBeLessThanOrEqual(MAX_PRN4_IMAGE_BASE64_LENGTH);
    expect([
      decoded.width,
      decoded.height,
      decoded.bitDepth,
      decoded.colorType,
    ]).toEqual([800, 200, 8, 0]);
    expect(decoded.pixels[100 * decoded.width + 700]).toBe(255);
    [20, 220, 420, 620].forEach((x) => {
      expect(decoded.pixels[30 * decoded.width + x]).toBe(220);
    });
    [22, 222, 422, 622].forEach((x) => {
      expect(decoded.pixels[30 * decoded.width + x]).toBe(170);
    });
    [24, 224, 424, 624].forEach((x) => {
      expect(decoded.pixels[30 * decoded.width + x]).toBe(139);
    });
    [26, 226, 426, 626].forEach((x) => {
      expect(decoded.pixels[30 * decoded.width + x]).toBe(140);
    });
    expect(decoded.pixels[81 * decoded.width + 700]).toBe(0);
  });
});
