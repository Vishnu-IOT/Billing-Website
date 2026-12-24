import html2canvas from "html2canvas";

/**
 * PRN4 label renderer.
 *
 * Text is drawn straight onto a 200 x 200 dot canvas (25 mm x 25 mm @ 203 dpi),
 * so it can never be clipped by a DOM box. Only the QR code is captured from the
 * preview element. Four labels are composed into one 800 x 200 row bitmap.
 *
 * Positions were measured from the approved preview image.
 */
export const PRN4_LAYOUT = Object.freeze({
  dpi: 203,
  printWidthDots: 800,
  labelWidthDots: 200,
  labelHeightDots: 200,
  verticalGapDots: 25,
  columns: [776, 576, 376, 176],
  columnAnchorInsetDots: 24,
  textRightMarginDots: 11,
  qrCenterRightMarginDots: 57,
  qrSizeDots: 87, // includes quiet zone; visible QR is ~63 dots
  qr: { x: 57, y: 38 }, // top-left of the 87-dot QR capture inside the label

  // Used by BarcodeLabelPrint.js (preview). Keep these.
  textBoxes: {
    store: { width: 178, height: 18 },
    product: { width: 178, height: 20 },
    mrp: { width: 178, height: 16 },
    price: { width: 178, height: 24 },
  },
  y: {
    storeFirst: 4,
    storeSecond: 22,
    qr: 42,
    product: 132,
    mrp: 153,
    price: 171,
  },

  // Used by the print renderer (this is what moves the printed label)
  leftMarginDots: 23,
  textMaxWidthDots: 166,
  centerX: 100,
  text: {
    storeFirst: {
      baseline: 22,
      font: '600 15px Arial, "Times New Roman", serif',
      maxWidth: 178,
    },
    storeSecond: {
      baseline: 40,
      font: '600 15px Arial, "Times New Roman", serif',
      maxWidth: 178,
    },
    product: {
      baseline: 137,
      font: '14px "Arial Black"',
      maxWidth: 166,
    },
    mrp: {
      baseline: 157,
      font: "600 14px Arial, Helvetica, sans-serif",
      maxWidth: 166,
    },
    price: {
      baseline: 176,
      font: '15px "Arial Black"',
      maxWidth: 166,
    },
  },
});

export const PRN4_HEADER = "I8,A\r\nq800\r\nO\r\nJF\r\nZT\r\nQ200,25\r\nN\r\n";

export const MAX_PRN4_IMAGE_BASE64_LENGTH = 25000;
export const PRN4_IMAGE_THRESHOLD = 140;

const LABELS_PER_ROW = PRN4_LAYOUT.columns.length;
const RASTER_SCALE = PRN4_LAYOUT.dpi / 96;
const TEXT_SUPERSAMPLE = 4;
const LEGACY_TEXT = Object.freeze({
  storeFirst: {
    baseline: 22,
    font: '500 15px Georgia, "Times New Roman", serif',
    maxWidth: 178,
  },
  storeSecond: {
    baseline: 40,
    font: '500 15px Georgia, "Times New Roman", serif',
    maxWidth: 178,
  },
  product: {
    baseline: 137,
    font: "600 14px Arial, Helvetica, sans-serif",
    maxWidth: 166,
  },
  mrp: {
    baseline: 157,
    font: "500 14px Arial, Helvetica, sans-serif",
    maxWidth: 166,
  },
  price: {
    baseline: 176,
    font: "600 15px Arial, Helvetica, sans-serif",
    maxWidth: 166,
  },
});

function hasInk(data, offset) {
  const alpha = data[offset + 3];
  return (
    alpha > 16 && (data[offset] + data[offset + 1] + data[offset + 2]) / 3 < 190
  );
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
    throw new Error("A label graphic has invalid bitmap data.");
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
    throw new Error("A label text graphic rendered without printable pixels.");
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
    croppedData.set(
      data.subarray(sourceStart, sourceStart + croppedWidth * 4),
      targetStart,
    );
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

function elementText(element, selector) {
  const node = element.querySelector(selector);
  if (!node) throw new Error(`The PRN4 preview is missing ${selector}.`);
  return String(node.textContent || "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Draw one line of text; squeezes it horizontally if it is wider than maxWidth. */
function drawText(ctx, text, spec, x, align) {
  if (!text) return;
  ctx.save();
  ctx.font = spec.font;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#000";

  const measured = ctx.measureText(text).width;
  const scaleX = measured > spec.maxWidth ? spec.maxWidth / measured : 1;
  ctx.translate(x, spec.baseline);
  ctx.scale(scaleX, 1);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

async function captureQr(element) {
  const size = PRN4_LAYOUT.qrSizeDots;
  const canvas = await html2canvas(element, {
    backgroundColor: null,
    height: (size * 96) / PRN4_LAYOUT.dpi,
    logging: false,
    scale: RASTER_SCALE,
    useCORS: true,
    width: (size * 96) / PRN4_LAYOUT.dpi,
  });
  if (canvas.width !== size || canvas.height !== size) {
    throw new Error(
      `The PRN4 QR code rendered at ${canvas.width} × ${canvas.height} dots instead of ${size} × ${size}.`,
    );
  }
  return canvas;
}

function drawMrpText(ctx, labelElement, spec, x) {
  const valueElement = labelElement.querySelector(".barcode-label__mrp-value");
  const value = valueElement
    ? String(valueElement.textContent || "")
        .replace(/\s+/g, " ")
        .trim()
    : elementText(labelElement, ".barcode-label__mrp").replace(/^MRP:\s*/i, "");
  drawText(ctx, `MRP: ${value}`, spec, x, "center");
}

async function renderLabelBitmap(
  label,
  labelElements,
  { typeface = "arial-black" } = {},
) {
  const productId = String(
    label.productId || label.product?.id || label.product?._id || "",
  );
  const element = labelElements.get(productId);
  if (!element) {
    throw new Error(
      `The PRN4 preview for product ${productId || "(unknown)"} is unavailable.`,
    );
  }

  const qrElement = element.querySelector(".barcode-label__qr");
  if (!qrElement)
    throw new Error("The PRN4 preview is missing .barcode-label__qr.");

  const text = typeface === "current" ? LEGACY_TEXT : PRN4_LAYOUT.text;
  const labelText = [
    elementText(element, ".barcode-label__store-first"),
    elementText(element, ".barcode-label__store-second"),
    elementText(element, ".barcode-label__product"),
    elementText(element, ".barcode-label__mrp"),
    elementText(element, ".barcode-label__selling-price"),
  ].join(" ");
  if (document.fonts?.load) {
    await Promise.all(
      [...new Set(Object.values(text).map((spec) => spec.font))].map((font) =>
        document.fonts.load(font, labelText),
      ),
    );
    await document.fonts.ready;
  }

  const { labelWidthDots: W, labelHeightDots: H, centerX } = PRN4_LAYOUT;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("The browser could not draw a PRN4 label.");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  const textCanvas = document.createElement("canvas");
  textCanvas.width = W * TEXT_SUPERSAMPLE;
  textCanvas.height = H * TEXT_SUPERSAMPLE;
  const textCtx = textCanvas.getContext("2d");
  if (!textCtx) throw new Error("The browser could not draw PRN4 label text.");
  textCtx.scale(TEXT_SUPERSAMPLE, TEXT_SUPERSAMPLE);

  drawText(
    textCtx,
    elementText(element, ".barcode-label__store-first").toUpperCase(),
    text.storeFirst,
    centerX,
    "center",
  );
  drawText(
    textCtx,
    elementText(element, ".barcode-label__store-second").toUpperCase(),
    text.storeSecond,
    centerX,
    "center",
  );

  drawText(
    textCtx,
    elementText(element, ".barcode-label__product").toUpperCase(),
    text.product,
    centerX,
    "center",
  );
  drawMrpText(textCtx, element, text.mrp, centerX);
  drawText(
    textCtx,
    elementText(element, ".barcode-label__selling-price"),
    text.price,
    centerX,
    "center",
  );

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(textCanvas, 0, 0, W, H);

  const textImage = ctx.getImageData(0, 0, W, H);
  const textMask = new Uint8Array(W * H);
  for (let pixel = 0; pixel < textMask.length; pixel += 1) {
    const offset = pixel * 4;
    if (
      textImage.data[offset] < 255 ||
      textImage.data[offset + 1] < 255 ||
      textImage.data[offset + 2] < 255
    ) {
      textMask[pixel] = 1;
    }
  }

  const qrCanvas = await captureQr(qrElement);
  ctx.drawImage(qrCanvas, PRN4_LAYOUT.qr.x, PRN4_LAYOUT.qr.y);

  const image = ctx.getImageData(0, 0, W, H);
  return { width: W, height: H, data: image.data, textMask };
}

function setBlack(row, x, y) {
  if (x < 0 || y < 0 || x >= row.width || y >= row.height) return;
  const offset = (y * row.width + x) * 4;
  row.data[offset] = 0;
  row.data[offset + 1] = 0;
  row.data[offset + 2] = 0;
  row.data[offset + 3] = 255;
}

function drawLabelBitmap(row, label, left, textThreshold) {
  for (let y = 0; y < label.height; y += 1) {
    for (let x = 0; x < label.width; x += 1) {
      const pixel = y * label.width + x;
      const sourceOffset = pixel * 4;
      const targetOffset = (y * row.width + left + x) * 4;
      const isQrPixel =
        x >= PRN4_LAYOUT.qr.x &&
        x < PRN4_LAYOUT.qr.x + PRN4_LAYOUT.qrSizeDots &&
        y >= PRN4_LAYOUT.qr.y &&
        y < PRN4_LAYOUT.qr.y + PRN4_LAYOUT.qrSizeDots;

      if (label.textMask?.[pixel] && !isQrPixel) {
        if (textThreshold === null) {
          row.data.set(
            label.data.subarray(sourceOffset, sourceOffset + 4),
            targetOffset,
          );
        } else {
          const luminance =
            label.data[sourceOffset] * 0.299 +
            label.data[sourceOffset + 1] * 0.587 +
            label.data[sourceOffset + 2] * 0.114;
          if (luminance < textThreshold) {
            setBlack(row, left + x, y);
          }
        }
      } else if (hasInk(label.data, sourceOffset)) {
        setBlack(row, left + x, y);
      }
    }
  }
}

export function composePrn4BitmapRow(
  labelBitmaps,
  { textThreshold = null } = {},
) {
  if (
    !Array.isArray(labelBitmaps) ||
    labelBitmaps.length < 1 ||
    labelBitmaps.length > LABELS_PER_ROW
  ) {
    throw new Error(
      "A PRN4 row must contain between one and four label graphics.",
    );
  }
  if (
    textThreshold !== null &&
    (!Number.isFinite(textThreshold) ||
      textThreshold < 0 ||
      textThreshold > 255)
  ) {
    throw new Error("A PRN4 text threshold must be between 0 and 255.");
  }

  const row = {
    width: PRN4_LAYOUT.printWidthDots,
    height: PRN4_LAYOUT.labelHeightDots,
    data: new Uint8ClampedArray(
      PRN4_LAYOUT.printWidthDots * PRN4_LAYOUT.labelHeightDots * 4,
    ),
  };
  row.data.fill(255);
  labelBitmaps.forEach((bitmap, column) => {
    const left =
      PRN4_LAYOUT.printWidthDots - (column + 1) * PRN4_LAYOUT.labelWidthDots;
    drawLabelBitmap(row, bitmap, left, textThreshold);
  });

  return row;
}

function writeUint32BE(target, offset, value) {
  target[offset] = (value >>> 24) & 0xff;
  target[offset + 1] = (value >>> 16) & 0xff;
  target[offset + 2] = (value >>> 8) & 0xff;
  target[offset + 3] = value & 0xff;
}

function crc32(data) {
  let crc = 0xffffffff;
  for (let index = 0; index < data.length; index += 1) {
    crc ^= data[index];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Uint8Array.from(type, (character) =>
    character.charCodeAt(0),
  );
  const crcInput = new Uint8Array(typeBytes.length + data.length);
  crcInput.set(typeBytes);
  crcInput.set(data, typeBytes.length);

  const chunk = new Uint8Array(data.length + 12);
  writeUint32BE(chunk, 0, data.length);
  chunk.set(typeBytes, 4);
  chunk.set(data, 8);
  writeUint32BE(chunk, data.length + 8, crc32(crcInput));
  return chunk;
}

function concatBytes(parts) {
  const result = new Uint8Array(
    parts.reduce((size, part) => size + part.length, 0),
  );
  let offset = 0;
  parts.forEach((part) => {
    result.set(part, offset);
    offset += part.length;
  });
  return result;
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(offset, offset + chunkSize),
    );
  }
  return btoa(binary);
}

function paethPredictor(left, up, upperLeft) {
  const estimate = left + up - upperLeft;
  const leftDistance = Math.abs(estimate - left);
  const upDistance = Math.abs(estimate - up);
  const upperLeftDistance = Math.abs(estimate - upperLeft);
  if (leftDistance <= upDistance && leftDistance <= upperLeftDistance) {
    return left;
  }
  return upDistance <= upperLeftDistance ? up : upperLeft;
}

function filteredScanline(row, previousRow, filterType) {
  const filtered = new Uint8Array(row.length + 1);
  filtered[0] = filterType;
  let score = 0;
  for (let x = 0; x < row.length; x += 1) {
    const left = x > 0 ? row[x - 1] : 0;
    const up = previousRow ? previousRow[x] : 0;
    const upperLeft = previousRow && x > 0 ? previousRow[x - 1] : 0;
    let predictor = 0;
    if (filterType === 1) predictor = left;
    if (filterType === 2) predictor = up;
    if (filterType === 3) predictor = Math.floor((left + up) / 2);
    if (filterType === 4) {
      predictor = paethPredictor(left, up, upperLeft);
    }

    const value = (row[x] - predictor) & 0xff;
    filtered[x + 1] = value;
    score += value < 128 ? value : 256 - value;
  }
  return { data: filtered, score };
}

async function encodeBitmapRow(bitmap) {
  if (typeof CompressionStream !== "function") {
    throw new Error(
      "This browser does not support lossless PRN4 PNG compression.",
    );
  }

  const scanlineBytes = bitmap.width + 1;
  const scanlines = new Uint8Array(scanlineBytes * bitmap.height);
  let previousRow = null;
  for (let y = 0; y < bitmap.height; y += 1) {
    const row = new Uint8Array(bitmap.width);
    for (let x = 0; x < bitmap.width; x += 1) {
      const sourceOffset = (y * bitmap.width + x) * 4;
      const alpha = bitmap.data[sourceOffset + 3] / 255;
      const luminance =
        bitmap.data[sourceOffset] * 0.299 +
        bitmap.data[sourceOffset + 1] * 0.587 +
        bitmap.data[sourceOffset + 2] * 0.114;
      row[x] = Math.round(luminance * alpha + 255 * (1 - alpha));
    }

    const scanlineOffset = y * scanlineBytes;
    let best = null;
    for (let filterType = 0; filterType <= 4; filterType += 1) {
      const candidate = filteredScanline(row, previousRow, filterType);
      if (!best || candidate.score < best.score) {
        best = candidate;
      }
    }
    scanlines.set(best.data, scanlineOffset);
    previousRow = row;
  }

  const compression = new CompressionStream("deflate");
  const reader = compression.readable.getReader();
  const compressedChunksPromise = (async () => {
    const chunks = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        return chunks;
      }
      chunks.push(value);
    }
  })();
  const writer = compression.writable.getWriter();
  await writer.write(scanlines);
  await writer.close();
  const compressed = concatBytes(await compressedChunksPromise);
  const header = new Uint8Array(13);
  writeUint32BE(header, 0, bitmap.width);
  writeUint32BE(header, 4, bitmap.height);
  header[8] = 8;
  header[9] = 0;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  const png = concatBytes([
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", new Uint8Array(0)),
  ]);
  const imageBase64 = bytesToBase64(png);
  if (imageBase64.length > MAX_PRN4_IMAGE_BASE64_LENGTH) {
    throw new Error(
      `The optimized PRN4 row image is ${imageBase64.length.toLocaleString()} base64 characters; the maximum is ${MAX_PRN4_IMAGE_BASE64_LENGTH.toLocaleString()}.`,
    );
  }
  return imageBase64;
}

export async function renderPrn4EplRows(labels, labelElements, options = {}) {
  if (!Array.isArray(labels) || labels.length === 0) {
    throw new Error("There are no PRN4 barcode labels to print.");
  }

  const cache = new Map();
  const rows = [];
  for (let start = 0; start < labels.length; start += LABELS_PER_ROW) {
    const rowLabels = labels.slice(start, start + LABELS_PER_ROW);
    const labelBitmaps = [];

    for (let column = 0; column < rowLabels.length; column += 1) {
      const label = rowLabels[column];
      const productId = String(
        label.productId || label.product?.id || label.product?._id || "",
      );
      let bitmap = cache.get(productId);
      if (!bitmap) {
        bitmap = await renderLabelBitmap(label, labelElements, options);
        cache.set(productId, bitmap);
      }
      labelBitmaps.push(bitmap);
    }

    rows.push({
      imageBase64: await encodeBitmapRow(
        composePrn4BitmapRow(labelBitmaps, options),
      ),
      labels: labelBitmaps.length,
    });
  }

  return rows;
}
