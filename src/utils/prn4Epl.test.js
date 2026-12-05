import html2canvas from 'html2canvas';
import {
  composePrn4BitmapRow,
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
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      createImageData: (width, height) => ({
        data: new Uint8ClampedArray(width * height * 4),
      }),
      putImageData: jest.fn(),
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
      qrSizeDots: 86,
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
    const row = composePrn4BitmapRow([onePixelLabel(), onePixelLabel()]);

    expect(row).toMatchObject({
      width: PRN4_LAYOUT.printWidthDots,
      height: PRN4_LAYOUT.labelHeightDots,
    });
    const hasInk = (x, y) => row.data[(y * row.width + x) * 4 + 3] > 0;
    expect(hasInk(741, 57)).toBe(true);
    expect(hasInk(541, 57)).toBe(true);
    expect(hasInk(400, 57)).toBe(false);
    expect(row.data[(57 * row.width + 400) * 4 + 3]).toBe(0);
    expect(row.data[(57 * row.width + 741) * 4 + 3]).toBe(255);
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
    expect(rows.map((row) => row.imageBase64))
      .toEqual(['iVBORw0KGgo=', 'iVBORw0KGgo=']);
    expect(html2canvas).toHaveBeenCalledTimes(5);
  });
});
