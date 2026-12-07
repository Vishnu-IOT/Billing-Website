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
      font: '600 14px "Arial Black", Arial, Helvetica, sans-serif',
      maxWidth: 166,
    },
    mrp: {
      baseline: 157,
      font: '600 14px Arial, Helvetica, sans-serif',
      fontSize: 14,
      maxWidth: 166,
    },
    price: {
      baseline: 176,
      font: '600 16px "Arial Black", Arial, Helvetica, sans-serif',
      maxWidth: 166,
    },
  },
});

export const PRN4_HEADER = "I8,A\r\nq800\r\nO\r\nJF\r\nZT\r\nQ200,25\r\nN\r\n";

export const MAX_PRN4_IMAGE_BASE64_LENGTH = 25000;

const LABELS_PER_ROW = PRN4_LAYOUT.columns.length;
const RASTER_SCALE = PRN4_LAYOUT.dpi / 96;
const TEXT_SUPERSAMPLE = 4;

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
  if (!valueElement) {
    drawText(
      ctx,
      elementText(labelElement, ".barcode-label__mrp"),
      spec,
      x,
      "center",
    );
    return;
  }

  const value = String(valueElement.textContent || "")
    .replace(/\s+/g, " ")
    .trim();
  const prefix = "MRP: ";
  const text = `${prefix}${value}`;
  ctx.save();
  ctx.font = spec.font;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#000";

  const textWidth = ctx.measureText(text).width;
  const scaleX = textWidth > spec.maxWidth ? spec.maxWidth / textWidth : 1;
  const prefixWidth = ctx.measureText(prefix).width;
  const valueWidth = ctx.measureText(value).width;
  ctx.translate(x, spec.baseline);
  ctx.scale(scaleX, 1);
  ctx.fillText(text, 0, 0);

  const valueStart = -textWidth / 2 + prefixWidth;
  const strikeY = -spec.fontSize * 0.35;
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(valueStart, strikeY);
  ctx.lineTo(valueStart + valueWidth, strikeY);
  ctx.stroke();
  ctx.restore();
}

async function renderLabelBitmap(label, labelElements) {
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

  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const { labelWidthDots: W, labelHeightDots: H, text, centerX } = PRN4_LAYOUT;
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

  const qrCanvas = await captureQr(qrElement);
  ctx.drawImage(qrCanvas, PRN4_LAYOUT.qr.x, PRN4_LAYOUT.qr.y);

  const image = ctx.getImageData(0, 0, W, H);
  return { width: W, height: H, data: image.data };
}

function setBlack(row, x, y) {
  if (x < 0 || y < 0 || x >= row.width || y >= row.height) return;
  const offset = (y * row.width + x) * 4;
  row.data[offset] = 0;
  row.data[offset + 1] = 0;
  row.data[offset + 2] = 0;
  row.data[offset + 3] = 255;
}

function drawLabelBitmap(row, label, left) {
  for (let y = 0; y < label.height; y += 1) {
    for (let x = 0; x < label.width; x += 1) {
      if (hasInk(label.data, (y * label.width + x) * 4))
        setBlack(row, left + x, y);
    }
  }
}

export function composePrn4BitmapRow(labelBitmaps) {
  if (
    !Array.isArray(labelBitmaps) ||
    labelBitmaps.length < 1 ||
    labelBitmaps.length > LABELS_PER_ROW
  ) {
    throw new Error(
      "A PRN4 row must contain between one and four label graphics.",
    );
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
    drawLabelBitmap(row, bitmap, left);
  });

  return row;
}

function encodeBitmapRow(bitmap) {
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("The browser could not encode the PRN4 label row.");
  }
  const image = context.createImageData(bitmap.width, bitmap.height);
  image.data.set(bitmap.data);
  context.putImageData(image, 0, 0);

  const dataUrl = canvas.toDataURL("image/png");
  const separator = dataUrl.indexOf(",");
  if (!dataUrl.startsWith("data:image/png;base64,") || separator < 0) {
    throw new Error("The browser could not encode the PRN4 label row as PNG.");
  }
  const imageBase64 = dataUrl.slice(separator + 1);
  if (!imageBase64 || imageBase64.length > MAX_PRN4_IMAGE_BASE64_LENGTH) {
    throw new Error(
      `The PRN4 row image is ${imageBase64.length.toLocaleString()} base64 characters; the maximum is ${MAX_PRN4_IMAGE_BASE64_LENGTH.toLocaleString()}.`,
    );
  }
  return imageBase64;
}

export async function renderPrn4EplRows(labels, labelElements) {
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
        bitmap = await renderLabelBitmap(label, labelElements);
        cache.set(productId, bitmap);
      }
      labelBitmaps.push(bitmap);
    }

    rows.push({
      imageBase64: encodeBitmapRow(composePrn4BitmapRow(labelBitmaps)),
      labels: labelBitmaps.length,
    });
  }

  return rows;
}
