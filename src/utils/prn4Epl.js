import html2canvas from 'html2canvas';

export const PRN4_LAYOUT = Object.freeze({
  dpi: 203,
  printWidthDots: 812,
  labelWidthDots: 203,
  labelHeightDots: 203,
  verticalGapDots: 25,
  columns: [788, 585, 382, 179],
  qrSizeDots: 87,
  qrCenterOffsetDots: 34,
  qrCenterRightMarginDots: 58,
  textBoxes: {
    store: { width: 152, height: 14 },
    product: { width: 160, height: 18 },
    mrp: { width: 136, height: 14 },
    price: { width: 160, height: 22 },
  },
  y: {
    storeFirst: 3,
    storeSecond: 22,
    product: 40,
    qr: 58,
    mrp: 150,
    price: 173,
  },
});

export const PRN4_HEADER = 'I8,A\r\nq812\r\nO\r\nJF\r\nZT\r\nQ203,25\r\nN\r\n';

const LABELS_PER_ROW = PRN4_LAYOUT.columns.length;
const MAX_EPL_ROW_LENGTH = 17000;
const RASTER_SCALE = PRN4_LAYOUT.dpi / 96;

function hasInk(data, offset) {
  const alpha = data[offset + 3];
  return alpha > 16 && (data[offset] + data[offset + 1] + data[offset + 2]) / 3 < 190;
}

export function cropBitmapToInk(bitmap, padding = 1) {
  const { width, height, data } = bitmap || {};
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    !data ||
    data.length !== width * height * 4
  ) {
    throw new Error('A label graphic has invalid bitmap data.');
  }

  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!hasInk(data, (y * width + x) * 4)) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }

  if (right < left || bottom < top) {
    throw new Error('A label text graphic rendered without printable pixels.');
  }

  left = Math.max(0, left - padding);
  top = Math.max(0, top - padding);
  right = Math.min(width - 1, right + padding);
  bottom = Math.min(height - 1, bottom + padding);

  const croppedWidth = right - left + 1;
  const croppedHeight = bottom - top + 1;
  const croppedData = new Uint8ClampedArray(croppedWidth * croppedHeight * 4);
  for (let y = 0; y < croppedHeight; y += 1) {
    const sourceStart = ((top + y) * width + left) * 4;
    const targetStart = y * croppedWidth * 4;
    croppedData.set(data.subarray(sourceStart, sourceStart + croppedWidth * 4), targetStart);
  }

  return {
    width: croppedWidth,
    height: croppedHeight,
    data: croppedData,
    offsetX: left,
    offsetY: top,
    sourceWidth: width,
    sourceHeight: height,
  };
}

export function bitmapToEplGraphicCommand(bitmap, anchorX, anchorY) {
  const { width, height, data } = bitmap || {};
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    !data ||
    data.length !== width * height * 4 ||
    !Number.isInteger(anchorX) ||
    !Number.isInteger(anchorY)
  ) {
    throw new Error('A PRN4 label graphic has invalid dimensions or position.');
  }

  const bytesPerRow = Math.ceil(width / 8);
  const paddedWidth = bytesPerRow * 8;
  const sourceWidth = Number.isInteger(bitmap.sourceWidth) ? bitmap.sourceWidth : width;
  const sourceHeight = Number.isInteger(bitmap.sourceHeight) ? bitmap.sourceHeight : height;
  const offsetX = Number.isInteger(bitmap.offsetX) ? bitmap.offsetX : 0;
  const offsetY = Number.isInteger(bitmap.offsetY) ? bitmap.offsetY : 0;
  const rotatedOffsetX = Math.max(0, sourceWidth - offsetX - width);
  const rotatedOffsetY = Math.max(0, sourceHeight - offsetY - height);
  const x = anchorX - rotatedOffsetX - paddedWidth;
  const y = anchorY + rotatedOffsetY;
  if (
    x < 0 ||
    y < 0 ||
    x + paddedWidth > PRN4_LAYOUT.printWidthDots ||
    y + height > PRN4_LAYOUT.labelHeightDots
  ) {
    throw new Error('A PRN4 label graphic falls outside the configured print area.');
  }

  const rows = [];
  const leftPadding = paddedWidth - width;
  for (let outputY = 0; outputY < height; outputY += 1) {
    const row = new Uint8Array(bytesPerRow);
    for (let sourceX = 0; sourceX < width; sourceX += 1) {
      const sourceY = height - outputY - 1;
      const rotatedSourceX = width - sourceX - 1;
      const offset = (sourceY * width + rotatedSourceX) * 4;
      if (!hasInk(data, offset)) continue;
      const outputX = leftPadding + sourceX;
      row[outputX >> 3] |= 0x80 >> (outputX & 7);
    }
    rows.push(Array.from(
      row,
      (byte) => byte.toString(16).padStart(2, '0').toUpperCase(),
    ).join(''));
  }

  return `GW${x},${y},${bytesPerRow},${height},${rows.join('')}\r\n`;
}

async function captureBitmap(element, width, height, preserveQuietZone = false) {
  if (!element) {
    throw new Error('A PRN4 label preview element is unavailable.');
  }
  if (!preserveQuietZone && !String(element.textContent || '').trim()) {
    return {
      width: 1,
      height: 1,
      data: new Uint8ClampedArray([255, 255, 255, 255]),
    };
  }

  const canvas = await html2canvas(element, {
    backgroundColor: '#ffffff',
    height: height * 96 / PRN4_LAYOUT.dpi,
    logging: false,
    scale: RASTER_SCALE,
    useCORS: true,
    width: width * 96 / PRN4_LAYOUT.dpi,
  });
  if (canvas.width !== width || canvas.height !== height) {
    throw new Error(
      `A PRN4 label graphic rendered at ${canvas.width} × ${canvas.height} dots instead of ${width} × ${height}.`,
    );
  }
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('The browser could not read a PRN4 label graphic.');
  }
  const bitmap = context.getImageData(0, 0, width, height);
  return preserveQuietZone
    ? {
      width,
      height,
      data: bitmap.data,
      offsetX: 0,
      offsetY: 0,
      sourceWidth: width,
      sourceHeight: height,
    }
    : cropBitmapToInk(bitmap);
}

function captureQrBitmap(element, width, height) {
  const canvas = element?.querySelector('canvas');
  if (
    !canvas ||
    !Number.isInteger(canvas.width) ||
    !Number.isInteger(canvas.height) ||
    canvas.width < 1 ||
    canvas.height < 1
  ) {
    throw new Error('The PRN4 QR canvas is missing or has invalid dimensions.');
  }
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('The browser could not read the PRN4 QR canvas.');
  }
  const source = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const sourceY = Math.floor(y * canvas.height / height);
    for (let x = 0; x < width; x += 1) {
      const sourceX = Math.floor(x * canvas.width / width);
      const sourceOffset = (sourceY * canvas.width + sourceX) * 4;
      const targetOffset = (y * width + x) * 4;
      data[targetOffset] = source.data[sourceOffset];
      data[targetOffset + 1] = source.data[sourceOffset + 1];
      data[targetOffset + 2] = source.data[sourceOffset + 2];
      data[targetOffset + 3] = source.data[sourceOffset + 3];
    }
  }
  return {
    width,
    height,
    data,
    offsetX: 0,
    offsetY: 0,
    sourceWidth: width,
    sourceHeight: height,
  };
}

async function captureLabelGraphics(label, labelElements) {
  const productId = String(label.productId || label.product?.id || label.product?._id || '');
  const element = labelElements.get(productId);
  if (!element) {
    throw new Error(`The PRN4 preview for product ${productId || '(unknown)'} is unavailable.`);
  }

  const textBox = (selector) => {
    const node = element.querySelector(selector);
    if (!node) throw new Error(`The PRN4 preview is missing ${selector}.`);
    return node;
  };
  const boxes = PRN4_LAYOUT.textBoxes;
  const qrElement = textBox('.barcode-label__qr');
  return {
    storeFirst: await captureBitmap(
      textBox('.barcode-label__store-first'),
      boxes.store.width,
      boxes.store.height,
    ),
    product: await captureBitmap(
      textBox('.barcode-label__product'),
      boxes.product.width,
      boxes.product.height,
    ),
    price: await captureBitmap(
      textBox('.barcode-label__selling-price'),
      boxes.price.width,
      boxes.price.height,
    ),
    qr: captureQrBitmap(
      qrElement,
      PRN4_LAYOUT.qrSizeDots,
      PRN4_LAYOUT.qrSizeDots,
    ),
    mrp: await captureBitmap(
      textBox('.barcode-label__mrp'),
      boxes.mrp.width,
      boxes.mrp.height,
    ),
    storeSecond: await captureBitmap(
      textBox('.barcode-label__store-second'),
      boxes.store.width,
      boxes.store.height,
    ),
  };
}

function labelGraphicCommands(graphics, columnX) {
  const { y } = PRN4_LAYOUT;
  return [
    bitmapToEplGraphicCommand(graphics.storeFirst, columnX, y.storeFirst),
    bitmapToEplGraphicCommand(graphics.product, columnX - 10, y.product),
    bitmapToEplGraphicCommand(graphics.price, columnX - 15, y.price),
    bitmapToEplGraphicCommand(
      graphics.qr,
      columnX - PRN4_LAYOUT.qrCenterOffsetDots,
      y.qr,
    ),
    bitmapToEplGraphicCommand(graphics.mrp, columnX - 48, y.mrp),
    bitmapToEplGraphicCommand(graphics.storeSecond, columnX - 2, y.storeSecond),
  ].join('');
}

export function buildPrn4EplRow(columnGraphics) {
  if (
    !Array.isArray(columnGraphics) ||
    columnGraphics.length < 1 ||
    columnGraphics.length > LABELS_PER_ROW
  ) {
    throw new Error('A PRN4 row must contain between one and four label graphics.');
  }

  let commands = PRN4_HEADER;
  columnGraphics.forEach((graphics, column) => {
    commands += labelGraphicCommands(graphics, PRN4_LAYOUT.columns[column]);
  });
  commands += 'P1\r\n';
  if (commands.length > MAX_EPL_ROW_LENGTH) {
    throw new Error(
      'This PRN4 row is too large for the configured QZ signing limit. Shorten the label text and try again.',
    );
  }
  return { commands, labels: columnGraphics.length };
}

export async function renderPrn4EplRows(labels, labelElements) {
  if (!Array.isArray(labels) || labels.length === 0) {
    throw new Error('There are no PRN4 barcode labels to print.');
  }

  const cache = new Map();
  const rows = [];
  for (let start = 0; start < labels.length; start += LABELS_PER_ROW) {
    const rowLabels = labels.slice(start, start + LABELS_PER_ROW);
    const columnGraphics = [];

    for (let column = 0; column < rowLabels.length; column += 1) {
      const label = rowLabels[column];
      const productId = String(label.productId || label.product?.id || label.product?._id || '');
      let graphics = cache.get(productId);
      if (!graphics) {
        graphics = await captureLabelGraphics(label, labelElements);
        cache.set(productId, graphics);
      }
      columnGraphics.push(graphics);
    }

    rows.push(buildPrn4EplRow(columnGraphics));
  }

  return rows;
}
