import html2canvas from 'html2canvas';

export const PRN4_LAYOUT = Object.freeze({
  dpi: 203,
  printWidthDots: 800,
  labelWidthDots: 200,
  labelHeightDots: 200,
  verticalGapDots: 25,
  columns: [776, 576, 376, 176],
  qrSizeDots: 86,
  qrCenterOffsetDots: 34,
  qrCenterRightMarginDots: 57,
  textBoxes: {
    store: { width: 150, height: 14 },
    product: { width: 158, height: 18 },
    mrp: { width: 134, height: 14 },
    price: { width: 158, height: 22 },
  },
  y: {
    storeFirst: 3,
    storeSecond: 22,
    product: 39,
    qr: 57,
    mrp: 148,
    price: 170,
  },
});

export const PRN4_HEADER = 'I8,A\r\nq800\r\nO\r\nJF\r\nZT\r\nQ200,25\r\nN\r\n';

const LABELS_PER_ROW = PRN4_LAYOUT.columns.length;
const MAX_IMAGE_ROW_LENGTH = 17000;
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

function bitmapPosition(bitmap, anchorX, anchorY) {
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

  const paddedWidth = Math.ceil(width / 8) * 8;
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

  return {
    x,
    y,
    width,
    height,
    leftPadding: paddedWidth - width,
  };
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

function drawBitmap(row, bitmap, anchorX, anchorY) {
  const position = bitmapPosition(bitmap, anchorX, anchorY);
  for (let outputY = 0; outputY < position.height; outputY += 1) {
    const sourceY = position.height - outputY - 1;
    for (let sourceX = 0; sourceX < position.width; sourceX += 1) {
      const rotatedSourceX = position.width - sourceX - 1;
      const sourceOffset = (sourceY * position.width + rotatedSourceX) * 4;
      if (!hasInk(bitmap.data, sourceOffset)) continue;

      const destinationX = position.x + position.leftPadding + sourceX;
      const destinationY = position.y + outputY;
      const destinationOffset =
        (destinationY * PRN4_LAYOUT.printWidthDots + destinationX) * 4;
      row.data[destinationOffset] = 0;
      row.data[destinationOffset + 1] = 0;
      row.data[destinationOffset + 2] = 0;
      row.data[destinationOffset + 3] = 255;
    }
  }
}

function labelGraphics(graphics, columnX) {
  const { y } = PRN4_LAYOUT;
  return [
    [graphics.storeFirst, columnX, y.storeFirst],
    [graphics.product, columnX - 10, y.product],
    [graphics.price, columnX - 15, y.price],
    [graphics.qr, columnX - PRN4_LAYOUT.qrCenterOffsetDots, y.qr],
    [graphics.mrp, columnX - 47, y.mrp],
    [graphics.storeSecond, columnX - 2, y.storeSecond],
  ];
}

export function composePrn4BitmapRow(columnGraphics) {
  if (
    !Array.isArray(columnGraphics) ||
    columnGraphics.length < 1 ||
    columnGraphics.length > LABELS_PER_ROW
  ) {
    throw new Error('A PRN4 row must contain between one and four label graphics.');
  }

  const row = {
    width: PRN4_LAYOUT.printWidthDots,
    height: PRN4_LAYOUT.labelHeightDots,
    data: new Uint8ClampedArray(
      PRN4_LAYOUT.printWidthDots * PRN4_LAYOUT.labelHeightDots * 4,
    ),
  };
  columnGraphics.forEach((graphics, column) => {
    labelGraphics(graphics, PRN4_LAYOUT.columns[column]).forEach(
      ([bitmap, anchorX, anchorY]) => drawBitmap(row, bitmap, anchorX, anchorY),
    );
  });

  return row;
}

function encodeBitmapRow(bitmap) {
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('The browser could not encode the PRN4 label row.');
  }
  const image = context.createImageData(bitmap.width, bitmap.height);
  image.data.set(bitmap.data);
  context.putImageData(image, 0, 0);

  const dataUrl = canvas.toDataURL('image/png');
  const separator = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:image/png;base64,') || separator < 0) {
    throw new Error('The browser could not encode the PRN4 label row as PNG.');
  }
  const imageBase64 = dataUrl.slice(separator + 1);
  if (!imageBase64 || imageBase64.length > MAX_IMAGE_ROW_LENGTH) {
    throw new Error(
      `The PRN4 row image is ${imageBase64.length.toLocaleString()} base64 characters; the maximum is ${MAX_IMAGE_ROW_LENGTH.toLocaleString()}.`,
    );
  }
  return imageBase64;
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

    rows.push({
      imageBase64: encodeBitmapRow(composePrn4BitmapRow(columnGraphics)),
      labels: columnGraphics.length,
    });
  }

  return rows;
}
