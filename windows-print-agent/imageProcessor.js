'use strict';

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const EXPECTED_WIDTH = 812;
const EXPECTED_HEIGHT = 228;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_IMAGES = 40;
const ALLOWED_CRITICAL_CHUNKS = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND']);

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let value = n;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  crcTable[n] = value >>> 0;
}

function crc32(buffer, start, end) {
  let crc = 0xffffffff;
  for (let index = start; index < end; index += 1) {
    crc = crcTable[(crc ^ buffer[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function invalid(message) {
  const error = new Error(message);
  error.statusCode = 400;
  error.code = 'INVALID_PRINT_REQUEST';
  return error;
}

function validatePng(data, width, height) {
  if (typeof data !== 'string' || data.length === 0 || data.length % 4 !== 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data)) {
    throw invalid('Image data must be canonical base64.');
  }

  const png = Buffer.from(data, 'base64');
  if (png.length > MAX_IMAGE_BYTES || png.toString('base64') !== data) {
    throw invalid('Image data is too large or is not canonical base64.');
  }
  if (png.length < PNG_SIGNATURE.length + 12 || !png.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw invalid('Image data must be a PNG.');
  }

  let offset = 8;
  let chunkIndex = 0;
  let sawIdat = false;
  let endedIdat = false;
  let totalIdatBytes = 0;
  let sawIend = false;

  while (offset < png.length) {
    if (offset + 12 > png.length) throw invalid('PNG contains a truncated chunk.');
    const length = png.readUInt32BE(offset);
    const chunkStart = offset + 4;
    const type = png.toString('ascii', chunkStart, chunkStart + 4);
    const dataStart = chunkStart + 4;
    const crcOffset = dataStart + length;
    if (crcOffset + 4 > png.length) throw invalid('PNG contains an invalid chunk length.');
    if (!/^[A-Za-z]{4}$/.test(type)) throw invalid('PNG contains an invalid chunk type.');
    if (crc32(png, chunkStart, crcOffset) !== png.readUInt32BE(crcOffset)) {
      throw invalid('PNG contains a chunk with an invalid checksum.');
    }

    const isCritical = type.charCodeAt(0) >= 65 && type.charCodeAt(0) <= 90;
    if (isCritical && !ALLOWED_CRITICAL_CHUNKS.has(type)) {
      throw invalid('PNG contains an unsupported critical chunk.');
    }
    if (chunkIndex === 0 && (type !== 'IHDR' || length !== 13)) {
      throw invalid('PNG must begin with a valid IHDR chunk.');
    }

    if (type === 'IHDR') {
      if (chunkIndex !== 0) throw invalid('PNG contains a duplicate IHDR chunk.');
      const pngWidth = png.readUInt32BE(dataStart);
      const pngHeight = png.readUInt32BE(dataStart + 4);
      const bitDepth = png[dataStart + 8];
      const colorType = png[dataStart + 9];
      const validDepths = {
        0: [1, 2, 4, 8, 16],
        2: [8, 16],
        3: [1, 2, 4, 8],
        4: [8, 16],
        6: [8, 16]
      };
      if (pngWidth !== width || pngHeight !== height ||
          !validDepths[colorType] || !validDepths[colorType].includes(bitDepth) ||
          png[dataStart + 10] !== 0 || png[dataStart + 11] !== 0 ||
          (png[dataStart + 12] !== 0 && png[dataStart + 12] !== 1)) {
        throw invalid('PNG dimensions or encoding do not match the supported label format.');
      }
    } else if (type === 'IDAT') {
      if (endedIdat) throw invalid('PNG IDAT chunks must be consecutive.');
      sawIdat = true;
      totalIdatBytes += length;
    } else {
      if (sawIdat) endedIdat = true;
      if (type === 'PLTE' && sawIdat) throw invalid('PNG palette must precede image data.');
    }

    offset = crcOffset + 4;
    chunkIndex += 1;
    if (type === 'IEND') {
      if (length !== 0 || !sawIdat || totalIdatBytes === 0 || offset !== png.length) {
        throw invalid('PNG has an invalid IEND or image data sequence.');
      }
      sawIend = true;
      break;
    }
  }

  if (!sawIend) throw invalid('PNG is missing its IEND chunk.');
  return png;
}

function validatePrintPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      Object.keys(payload).some((key) => !['images', 'labelsQueued'].includes(key))) {
    throw invalid('Request must contain only images and labelsQueued.');
  }
  if (!Array.isArray(payload.images) || payload.images.length === 0 ||
      payload.images.length > MAX_IMAGES) {
    throw invalid(`images must contain between 1 and ${MAX_IMAGES} rows.`);
  }

  let labelsTotal = 0;
  const images = payload.images.map((image, index) => {
    if (!image || typeof image !== 'object' || Array.isArray(image) ||
        Object.keys(image).some((key) => !['data', 'width', 'height', 'labels'].includes(key)) ||
        image.width !== EXPECTED_WIDTH || image.height !== EXPECTED_HEIGHT ||
        !Number.isInteger(image.labels) || image.labels < 1 || image.labels > 4) {
      throw invalid(`Image row ${index + 1} has invalid fields or dimensions.`);
    }
    labelsTotal += image.labels;
    const png = validatePng(image.data, image.width, image.height);
    return { data: png.toString('base64'), width: image.width, height: image.height, labels: image.labels };
  });

  if (!Number.isInteger(payload.labelsQueued) || payload.labelsQueued < 1 ||
      payload.labelsQueued > MAX_IMAGES * 4 || payload.labelsQueued !== labelsTotal) {
    throw invalid('labelsQueued must equal the sum of each row’s labels.');
  }

  return { images, labelsQueued: payload.labelsQueued };
}

module.exports = {
  EXPECTED_HEIGHT,
  EXPECTED_WIDTH,
  MAX_IMAGES,
  MAX_IMAGE_BYTES,
  validatePrintPayload
};
