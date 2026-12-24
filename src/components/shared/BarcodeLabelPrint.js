import React, { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ensureProductBarcodeAPI } from '../../api/products';
import {
  connectQZ,
  disconnectQZ,
  getBarcodePrinters,
  getBarcodePrintStatus,
  getSelectedBarcodePrinter,
  isQZConnected,
  printBarcodeLabels,
  printTsplTestLabel,
  selectBarcodePrinter,
} from '../../services/qzBarcodePrintService';
import { PRN4_LAYOUT, renderPrn4EplRows } from '../../utils/prn4Epl';
import { formatCurrency } from '../../utils/currency';
import { splitGstPrice } from '../../utils/gstPricing';
import { getProductBaseUnit, formatQuantity } from '../../utils/quantityUnits';
import { loadBatchesCached } from '../../utils/productBatchCache';
import { Button } from '../ui';
import { FiCheckCircle, FiPrinter } from 'react-icons/fi';

const MAX_COPIES_PER_PRODUCT = 100;
const MAX_PRODUCTS_PER_JOB = 100;
const MAX_LABELS_PER_JOB = 2000;
const LABELS_PER_ROW = PRN4_LAYOUT.columns.length;
const SHOW_PNG_DEBUG_TOOLS = process.env.NODE_ENV !== 'production';
const PRN4_TEXT_COMPARISON_VARIANTS = [
  {
    name: 'A (current typeface, grayscale)',
    options: { typeface: 'current', textThreshold: null },
  },
  {
    name: 'B (reference fonts, threshold 140)',
    options: { typeface: 'arial-black', textThreshold: 140 },
  },
  {
    name: 'C (reference fonts, threshold 155)',
    options: { typeface: 'arial-black', textThreshold: 155 },
  },
];
const dotsToMm = (dots) => Number((dots * 25.4 / PRN4_LAYOUT.dpi).toFixed(4));
const LABEL_WIDTH_MM = dotsToMm(PRN4_LAYOUT.labelWidthDots);
const LABEL_HEIGHT_MM = dotsToMm(PRN4_LAYOUT.labelHeightDots);
const MEDIA_WIDTH_MM = dotsToMm(PRN4_LAYOUT.printWidthDots);
const ROW_PITCH_MM = dotsToMm(
  PRN4_LAYOUT.labelHeightDots + PRN4_LAYOUT.verticalGapDots,
);

const LABEL_PREVIEW_STYLES = `
  .barcode-label-print {
    display: grid;
    gap: 14px;
    color: var(--text-primary);
  }
  .barcode-label-print__intro {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    padding: 16px;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: linear-gradient(135deg, var(--bg-hover), var(--bg-card));
  }
  .barcode-label-print__intro-main {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  .barcode-label-print__intro-icon {
    display: grid;
    width: 42px;
    height: 42px;
    flex: 0 0 42px;
    place-items: center;
    border-radius: var(--radius-lg);
    background: #dbeafe;
    color: var(--primary);
    font-size: 20px;
  }
  .barcode-label-print__eyebrow {
    display: block;
    margin: 0 0 4px;
    color: var(--text-muted);
    font-size: 10px;
    font-weight: var(--fw-bold);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .barcode-label-print__intro h2,
  .barcode-label-print__section-title {
    margin: 0;
    color: var(--text-primary);
    font-size: var(--fs-md);
    font-weight: var(--fw-bold);
  }
  .barcode-label-print__intro-copy {
    margin: 4px 0 0;
    color: var(--text-secondary);
    font-size: var(--fs-sm);
  }
  .barcode-label-print__summary {
    display: grid;
    grid-template-columns: repeat(3, minmax(64px, 1fr));
    gap: 8px;
    flex: 0 0 auto;
  }
  .barcode-label-print__metric {
    display: grid;
    min-width: 64px;
    gap: 2px;
    padding: 8px 10px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--bg-card);
    text-align: center;
  }
  .barcode-label-print__metric strong {
    color: var(--text-primary);
    font-size: var(--fs-md);
    line-height: 1.1;
  }
  .barcode-label-print__metric span {
    color: var(--text-muted);
    font-size: 10px;
  }
  .barcode-label-print__section {
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--bg-card);
  }
  .barcode-label-print__section-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 14px;
    border-bottom: 1px solid var(--border);
  }
  .barcode-label-print__section-heading p {
    margin: 3px 0 0;
    color: var(--text-muted);
    font-size: var(--fs-xs);
  }
  .barcode-label-print__section-body {
    display: grid;
    gap: 12px;
    padding: 14px;
  }
  .barcode-label-print__printer-identity {
    display: flex;
    align-items: center;
    gap: 9px;
    color: var(--text-primary);
    font-size: var(--fs-sm);
    font-weight: var(--fw-semibold);
  }
  .barcode-label-print__printer-identity svg {
    flex: 0 0 auto;
    color: var(--primary);
    font-size: 18px;
  }
  .barcode-label-print__status {
    flex: 0 0 auto;
    padding: 4px 8px;
    border-radius: 999px;
    background: var(--bg-hover);
    color: var(--text-secondary);
    font-size: 11px;
    font-weight: var(--fw-semibold);
  }
  .barcode-label-print__status--ready {
    background: #dcfce7;
    color: #166534;
  }
  .barcode-label-print__status--setup {
    background: #fef3c7;
    color: #92400e;
  }
  .barcode-label-print__specs {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
  }
  .barcode-label-print__spec {
    display: grid;
    gap: 3px;
    padding: 9px 10px;
    border-radius: var(--radius-md);
    background: var(--bg);
  }
  .barcode-label-print__spec span {
    color: var(--text-muted);
    font-size: 10px;
  }
  .barcode-label-print__spec strong {
    color: var(--text-primary);
    font-size: var(--fs-xs);
  }
  .barcode-label-print__note {
    margin: 0;
    color: var(--text-secondary);
    font-size: var(--fs-xs);
    line-height: 1.5;
  }
  .barcode-label-print__printer-controls {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: end;
    gap: 10px;
    padding-top: 12px;
    border-top: 1px solid var(--border);
  }
  .barcode-label-print__printer-controls label {
    display: grid;
    gap: 5px;
    color: var(--text-secondary);
    font-size: var(--fs-xs);
    font-weight: var(--fw-semibold);
  }
  .barcode-label-print__printer-controls label:first-child {
    grid-column: 1 / -1;
  }
  .barcode-label-print__printer-controls input {
    box-sizing: border-box;
    width: 100%;
    min-height: 36px;
    padding: 7px 9px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--bg-card);
    color: var(--text-primary);
    font: inherit;
  }
  .barcode-label-print__printer-controls select {
    box-sizing: border-box;
    width: 100%;
    min-height: 36px;
    padding: 7px 9px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--bg-card);
    color: var(--text-primary);
    font: inherit;
  }
  .barcode-label-print__printer-controls input:focus,
  .barcode-label-print__copy-row input:focus {
    outline: 2px solid rgba(37, 99, 235, 0.22);
    border-color: var(--primary);
  }
  .barcode-label-print__printer-controls .btn {
    justify-self: start;
  }
  .barcode-label-print__copies {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    padding: 12px 14px;
  }
  .barcode-label-print__copy-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(88px, 100px);
    align-items: end;
    gap: 8px;
    min-width: 0;
    padding: 9px 10px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    color: var(--text-primary);
    font-size: var(--fs-sm);
  }
  .barcode-label-print__copy-name {
    grid-column: 1 / -1;
    min-width: 0;
    overflow: hidden;
    font-weight: var(--fw-semibold);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .barcode-label-print__copy-control {
    display: grid;
    min-width: 0;
    gap: 4px;
    color: var(--text-muted);
    font-size: var(--fs-xs);
  }
  .barcode-label-print__copy-control--batch {
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
  }
  .barcode-label-print__copy-control--copies {
    grid-template-columns: minmax(0, 1fr);
  }
  .barcode-label-print__copy-control select {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    max-width: 100%;
    min-height: 34px;
    padding: 5px 7px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--bg-card);
    color: var(--text-primary);
    font: inherit;
  }
  .barcode-label-print__copy-row input {
    box-sizing: border-box;
    width: 100%;
    min-height: 34px;
    padding: 5px 7px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--bg-card);
    color: var(--text-primary);
    text-align: center;
    font: inherit;
  }
  .barcode-label-print__copy-row select {
    box-sizing: border-box;
    width: min(320px, 42vw);
    min-height: 34px;
    padding: 5px 7px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--bg-card);
    color: var(--text-primary);
    font: inherit;
  }
  .barcode-label-print__message {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--bg-hover);
    color: var(--text-secondary);
    font-size: var(--fs-sm);
    line-height: 1.45;
  }
  .barcode-label-print__error {
    border-color: #fecaca;
    background: #fee2e2;
    color: #991b1b;
  }
  .barcode-label-print__warning {
    border-color: #fde68a;
    background: #fef3c7;
    color: #92400e;
  }
  .barcode-label-print__success {
    border-color: #bbf7d0;
    background: #dcfce7;
    color: #166534;
  }
  .barcode-label-print__confirmation {
    display: flex;
    align-items: flex-start;
    gap: 9px;
    padding: 11px 12px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--bg-hover);
    color: var(--text-secondary);
    font-size: var(--fs-sm);
    line-height: 1.45;
  }
  .barcode-label-print__confirmation input {
    flex: 0 0 auto;
    margin-top: 2px;
  }
  .barcode-label-print__printer-settings {
    display: grid;
    gap: 10px;
  }
  .barcode-label-print__preview {
    display: grid;
    max-height: min(42vh, 500px);
    overflow: auto;
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--bg);
    scrollbar-gutter: stable;
  }
  .barcode-label-print__debug {
    display: grid;
    gap: 10px;
    padding: 14px;
    border: 1px dashed var(--border);
    border-radius: var(--radius-md);
    background: var(--bg);
  }
  .barcode-label-print__debug-row {
    width: 100%;
    max-width: 800px;
    border: 1px solid var(--border);
    background: #fff;
  }
  .barcode-label-print__debug-row img {
    display: block;
    width: 100%;
    height: auto;
    image-rendering: pixelated;
  }
  .barcode-label-print__debug-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .barcode-label-print__sheets {
    display: grid;
    width: max-content;
    gap: 10px;
    margin: auto;
  }
  .barcode-label-print__actions {
    position: sticky;
    bottom: -24px;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin: 0 -24px -24px;
    padding: 12px 24px;
    border-top: 1px solid var(--border);
    background: var(--bg-card);
  }
  .barcode-label-print__action-note {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--fs-xs);
  }
  .barcode-label-print__action-buttons {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
  }
  .barcode-label-sheet {
    box-sizing: border-box;
    display: grid;
    grid-template-columns: repeat(${LABELS_PER_ROW}, ${LABEL_WIDTH_MM}mm);
    grid-template-rows: ${LABEL_HEIGHT_MM}mm;
    gap: 0;
    align-content: start;
    width: ${MEDIA_WIDTH_MM}mm;
    height: ${ROW_PITCH_MM}mm;
    margin: 0;
    // outline: 1px dashed #aaa;
  }
  .barcode-label--empty { visibility: hidden; }
  .barcode-label {
    box-sizing: border-box;
    position: relative;
    display: block;
    width: ${LABEL_WIDTH_MM}mm;
    height: ${LABEL_HEIGHT_MM}mm;
    overflow: hidden;
    padding: 0;
    border: none;
    border-radius: 0;
    background: #fff;
    color: #000;
    font-family: Arial, Helvetica, sans-serif;
  }
  .barcode-label__store-first,
  .barcode-label__store-second,
  .barcode-label__product,
  .barcode-label__qr,
  .barcode-label__mrp,
  .barcode-label__selling-price {
    box-sizing: border-box;
    position: absolute;
    overflow: hidden;
  }
  .barcode-label__store-first,
  .barcode-label__store-second {
    right: ${dotsToMm(PRN4_LAYOUT.textRightMarginDots)}mm;
    width: ${dotsToMm(PRN4_LAYOUT.textBoxes.store.width)}mm;
    height: ${dotsToMm(PRN4_LAYOUT.textBoxes.store.height)}mm;
    color: #000;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 5.5pt;
    font-weight: 500;
    line-height: 0.9;
    text-align: center;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .barcode-label__store-first {
    top: ${dotsToMm(PRN4_LAYOUT.y.storeFirst)}mm;
  }
  .barcode-label__store-second {
    top: ${dotsToMm(PRN4_LAYOUT.y.storeSecond)}mm;
    right: ${dotsToMm(PRN4_LAYOUT.textRightMarginDots)}mm;
  }
  .barcode-label__product {
    top: ${dotsToMm(PRN4_LAYOUT.y.product)}mm;
    right: ${dotsToMm(PRN4_LAYOUT.textRightMarginDots)}mm;
    width: ${dotsToMm(PRN4_LAYOUT.textBoxes.product.width)}mm;
    height: ${dotsToMm(PRN4_LAYOUT.textBoxes.product.height)}mm;
    color: #000;
    font-family: "Arial Black", Arial, Helvetica, sans-serif;
    font-size: 5pt;
    font-weight: normal;
    line-height: 0.95;
    text-align: center;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .barcode-label__qr {
    top: ${dotsToMm(PRN4_LAYOUT.qr.y)}mm;
    right: ${dotsToMm(
      PRN4_LAYOUT.labelWidthDots -
        PRN4_LAYOUT.qr.x -
        PRN4_LAYOUT.qrSizeDots,
    )}mm;
    width: ${dotsToMm(PRN4_LAYOUT.qrSizeDots)}mm;
    height: ${dotsToMm(PRN4_LAYOUT.qrSizeDots)}mm;
    background: transparent;
  }
  .barcode-label__qr svg {
    display: block;
    width: 100%;
    height: 100%;
  }
  .barcode-label__mrp {
    top: ${dotsToMm(PRN4_LAYOUT.y.mrp)}mm;
    right: ${dotsToMm(PRN4_LAYOUT.textRightMarginDots)}mm;
    width: ${dotsToMm(PRN4_LAYOUT.textBoxes.mrp.width)}mm;
    height: ${dotsToMm(PRN4_LAYOUT.textBoxes.mrp.height)}mm;
    color: #000;
    font-family: Arial, Helvetica, sans-serif;
    font-size: 4.5pt;
    font-weight: 500;
    line-height: 0.95;
    text-align: center;
    white-space: nowrap;
  }
  .barcode-label__selling-price {
    top: ${dotsToMm(PRN4_LAYOUT.y.price)}mm;
    right: ${dotsToMm(PRN4_LAYOUT.textRightMarginDots)}mm;
    width: ${dotsToMm(PRN4_LAYOUT.textBoxes.price.width)}mm;
    height: ${dotsToMm(PRN4_LAYOUT.textBoxes.price.height)}mm;
    color: #000;
    font-family: "Arial Black", Arial, Helvetica, sans-serif;
    font-size: 6pt;
    font-weight: normal;
    line-height: 0.95;
    text-align: center;
    white-space: nowrap;
  }
  @media (max-width: 680px) {
    .barcode-label-print__intro {
      align-items: stretch;
      flex-direction: column;
      gap: 12px;
    }
    .barcode-label-print__summary {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .barcode-label-print__specs {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .barcode-label-print__copies {
      grid-template-columns: 1fr;
    }
    .barcode-label-print__actions {
      align-items: stretch;
      flex-direction: column;
      bottom: -24px;
    }
    .barcode-label-print__action-buttons {
      display: grid;
      grid-template-columns: 1fr;
    }
  }
`;

const productIdOf = (product) => String(product?.id || product?._id || '');
const batchIdOf = (batch) => String(batch?.id || batch?._id || '');

function readSavedProduct(response, originalProduct) {
  const savedProduct =
    response?.product ??
    response?.data?.product ??
    response?.data ??
    response;
  const barcode = savedProduct?.barcode;
  if (!String(barcode ?? '').trim()) {
    throw new Error(`The server did not return a saved barcode for ${originalProduct.name || 'this product'}`);
  }
  return { ...originalProduct, ...savedProduct, barcode: String(barcode) };
}

function getStoreNameLines(storeName) {
  const words = String(storeName || '').trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  if (words.length < 2) return [words[0] || '', ''];

  let bestSplit = 1;
  let bestDifference = Infinity;
  for (let split = 1; split < words.length; split += 1) {
    const first = words.slice(0, split).join(' ');
    const second = words.slice(split).join(' ');
    const difference = Math.abs(first.length - second.length);
    if (difference < bestDifference) {
      bestDifference = difference;
      bestSplit = split;
    }
  }
  return [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')];
}

export function fitBarcodeLabelText(element, baseFontSize, minFontSize) {
  if (!element) return null;
  element.style.fontSize = `${baseFontSize}pt`;
  const availableWidth = element.clientWidth;
  const contentWidth = element.scrollWidth;
  if (!availableWidth || contentWidth <= availableWidth) return baseFontSize;

  const fittedSize = Math.max(
    minFontSize,
    baseFontSize * availableWidth / contentWidth,
  );
  element.style.fontSize = `${fittedSize.toFixed(2)}pt`;
  return fittedSize;
}

export default function BarcodeLabelPrint({
  product,
  products: productsProp,
  quantity = 1,
  companyName = '',
  onClose,
  onBarcodeSaved,
}) {
  const sourceProducts = useMemo(() => {
    const input = Array.isArray(productsProp)
      ? productsProp
      : product
        ? [product]
        : [];
    const seen = new Set();
    return input.filter((item) => {
      const id = productIdOf(item);
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [product, productsProp]);

  const defaultCopies =
    Number.isInteger(Number(quantity)) && Number(quantity) > 0
      ? Math.min(Number(quantity), MAX_COPIES_PER_PRODUCT)
      : 1;
  const [preparedProducts, setPreparedProducts] = useState([]);
  const [copiesByProduct, setCopiesByProduct] = useState({});
  const [batchOptionsByProduct, setBatchOptionsByProduct] = useState({});
  const [selectedBatchByProduct, setSelectedBatchByProduct] = useState({});
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchError, setBatchError] = useState('');
  const [qzConnecting, setQzConnecting] = useState(false);
  const [qzError, setQzError] = useState('');
  const [qzConnected, setQzConnected] = useState(false);
  const [qzSigningMode, setQzSigningMode] = useState('');
  const [barcodePrinters, setBarcodePrinters] = useState([]);
  const [selectedPrinter, setSelectedPrinter] = useState(() => getSelectedBarcodePrinter());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [printError, setPrintError] = useState('');
  const [printStatus, setPrintStatus] = useState('');
  const [printing, setPrinting] = useState(false);
  const [tsplTestError, setTsplTestError] = useState('');
  const [tsplTestStatus, setTsplTestStatus] = useState('');
  const [printingTsplTest, setPrintingTsplTest] = useState(false);
  const [debugRowBase64, setDebugRowBase64] = useState('');
  const [debugPngError, setDebugPngError] = useState('');
  const [generatingDebugPng, setGeneratingDebugPng] = useState(false);
  const [textComparisonError, setTextComparisonError] = useState('');
  const [textComparisonStatus, setTextComparisonStatus] = useState('');
  const [printingTextComparison, setPrintingTextComparison] = useState(false);
  const [calibrationPrinted, setCalibrationPrinted] = useState(false);
  const [calibrationConfirmed, setCalibrationConfirmed] = useState(false);
  const labelRefs = useRef(new Map());

  useEffect(() => () => {
    if (isQZConnected()) {
      disconnectQZ().catch((disconnectError) => {
        console.error('Could not disconnect QZ Tray after closing barcode printing:', disconnectError);
      });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setPreparedProducts([]);
    setLoading(true);
    setError('');
    setWarning('');
    setPrintError('');

    const prepareProducts = async () => {
      const results = await Promise.allSettled(
        sourceProducts.map(async (sourceProduct) => {
          const savedBarcode = String(sourceProduct.barcode ?? '');
          if (savedBarcode.trim()) {
            return { product: { ...sourceProduct, barcode: savedBarcode }, generated: false };
          }

          const id = productIdOf(sourceProduct);
          if (!id) {
            throw new Error(`Cannot generate a barcode for ${sourceProduct.name || 'a product without an ID'}`);
          }
          const saved = readSavedProduct(
            await ensureProductBarcodeAPI(id),
            sourceProduct,
          );
          return { product: saved, generated: true };
        }),
      );
      const successful = results
        .filter((result) => result.status === 'fulfilled')
        .map((result) => result.value);
      const generatedProducts = successful
        .filter((result) => result.generated)
        .map((result) => result.product);

      if (generatedProducts.length > 0 && onBarcodeSaved) {
        try {
          await onBarcodeSaved(generatedProducts);
        } catch {
          if (!cancelled) {
            setWarning('Barcode saved, but the product list could not be refreshed.');
          }
        }
      }

      const failed = results.find((result) => result.status === 'rejected');
      if (failed) throw failed.reason;
      if (!cancelled) {
        setPreparedProducts(successful.map((result) => result.product));
        setCopiesByProduct((current) => {
          const next = { ...current };
          successful.forEach(({ product: prepared }) => {
            const id = productIdOf(prepared);
            if (next[id] === undefined) next[id] = defaultCopies;
          });
          return next;
        });
      }
    };

    prepareProducts()
      .catch((prepareError) => {
        if (!cancelled) {
          setError(prepareError.message || 'Could not prepare barcode labels.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [defaultCopies, onBarcodeSaved, sourceProducts]);

  useEffect(() => {
    let active = true;
    if (preparedProducts.length === 0) {
      setBatchOptionsByProduct({});
      setSelectedBatchByProduct({});
      setBatchError('');
      setBatchLoading(false);
      return undefined;
    }

    setBatchLoading(true);
    setBatchError('');
    Promise.all(
      preparedProducts.map(async (product) => {
        const productId = productIdOf(product);
        const response = await loadBatchesCached(productId, {
          availableOnly: true,
        });
        const batches = response?.data?.data || response?.data || response;
        if (!Array.isArray(batches)) {
          throw new Error(`Could not read available batches for ${product.name}.`);
        }
        const today = new Date().toISOString().slice(0, 10);
        const options = batches
          .filter((batch) => {
            const available = Number(
              batch.availableQuantity ?? batch.quantity ?? 0,
            );
            const expiry = String(
              batch.expiryDate || batch.expiry_date || '',
            ).slice(0, 10);
            return (
              batchIdOf(batch) &&
              Number.isFinite(available) &&
              available > 0 &&
              (!expiry || expiry >= today)
            );
          })
          .map((batch) => {
            const mrp = Number(
              batch.mrp ?? batch.MRP ?? product.MRP ?? product.mrp,
            );
            const salePrice = Number(
              batch.salePrice ??
                batch.sellingPrice ??
                product.sellingPrice ??
                product.salesPrice,
            );
            return {
              ...batch,
              availableQuantity: Number(
                batch.availableQuantity ?? batch.quantity ?? 0,
              ),
              mrp: Number.isFinite(mrp) ? mrp : null,
              salePrice: Number.isFinite(salePrice) ? salePrice : null,
              gstPercentage: Number(
                batch.gstPercentage ?? product.taxRate ?? 0,
              ),
              sellingPriceType:
                batch.sellingPriceType || product.sellingPriceType,
            };
          });
        return [productId, options];
      }),
    )
      .then((entries) => {
        if (!active) return;
        const optionsByProduct = Object.fromEntries(entries);
        setBatchOptionsByProduct(optionsByProduct);
        setSelectedBatchByProduct((current) => {
          const next = {};
          entries.forEach(([productId, options]) => {
            const currentId = current[productId];
            if (options.some((batch) => batchIdOf(batch) === currentId)) {
              next[productId] = currentId;
            } else if (options.length === 1) {
              next[productId] = batchIdOf(options[0]);
            }
          });
          return next;
        });
      })
      .catch((loadError) => {
        if (active) {
          setBatchOptionsByProduct({});
          setSelectedBatchByProduct({});
          setBatchError(loadError.message || 'Could not load available product batches.');
        }
      })
      .finally(() => {
        if (active) setBatchLoading(false);
      });

    return () => {
      active = false;
    };
  }, [preparedProducts]);

  const selectedBatchForProduct = (product) => {
    const productId = productIdOf(product);
    const selectedId = selectedBatchByProduct[productId];
    return (batchOptionsByProduct[productId] || []).find(
      (batch) => batchIdOf(batch) === selectedId,
    ) || null;
  };
  const batchSelectionsComplete =
    preparedProducts.length > 0 &&
    preparedProducts.every((product) => {
      const productId = productIdOf(product);
      const batches = batchOptionsByProduct[productId] || [];
      return batches.length === 0 || Boolean(selectedBatchForProduct(product));
    });

  const validCopies = preparedProducts.every((item) => {
    const count = Number(copiesByProduct[productIdOf(item)] ?? defaultCopies);
    return Number.isInteger(count) && count >= 1 && count <= MAX_COPIES_PER_PRODUCT;
  });

  const printLabels = useMemo(
    () =>
      preparedProducts.flatMap((preparedProduct) => {
        const id = productIdOf(preparedProduct);
        const count = Number(copiesByProduct[id] ?? defaultCopies);
        if (!Number.isInteger(count) || count < 1 || count > MAX_COPIES_PER_PRODUCT) {
          return [];
        }
        return Array.from({ length: count }, (_, copyIndex) => ({
          product: preparedProduct,
          key: `${id}-${copyIndex}`,
        }));
      }),
    [copiesByProduct, defaultCopies, preparedProducts],
  );

  const pages = useMemo(() => {
    const result = [];
    for (let index = 0; index < printLabels.length; index += LABELS_PER_ROW) {
      result.push(printLabels.slice(index, index + LABELS_PER_ROW));
    }
    return result;
  }, [printLabels]);

  const previewRows = useMemo(
    () =>
      pages.map((page) => [
        ...Array(LABELS_PER_ROW - page.length).fill(null),
        ...page.slice().reverse(),
      ]),
    [pages],
  );

  function handleCopyCountChange(id, value) {
    setCopiesByProduct((current) => ({ ...current, [id]: value }));
  }

  async function handleConnectQZ() {
    setQzConnecting(true);
    setQzError('');
    try {
      const connection = await connectQZ();
      setQzConnected(true);
      const printers = await getBarcodePrinters();
      if (printers.length === 0) {
        throw new Error('QZ Tray connected, but no Windows printers were found.');
      }
      const savedPrinter = getSelectedBarcodePrinter();
      const nextPrinter = printers.includes(savedPrinter)
        ? savedPrinter
        : printers.find((name) => /TVS.*LP\s*46\s*NEO/i.test(name)) || printers[0];
      selectBarcodePrinter(nextPrinter);
      const printStatus = await getBarcodePrintStatus(nextPrinter);
      if (!printStatus.connected || !printStatus.printerDetected) {
        throw new Error('The selected barcode printer is no longer available in QZ Tray.');
      }
      setBarcodePrinters(printers);
      setSelectedPrinter(nextPrinter);
      setCalibrationPrinted(false);
      setCalibrationConfirmed(false);
      setQzSigningMode(connection.signed ? 'signed' : 'trust-prompt');
    } catch (connectionError) {
      setQzConnected(isQZConnected());
      setQzError(
        connectionError.message ||
          'Could not connect to QZ Tray. Start QZ Tray on this computer and try again.',
      );
    } finally {
      setQzConnecting(false);
    }
  }

  function handlePrinterChange(event) {
    try {
      const printer = selectBarcodePrinter(event.target.value);
      setSelectedPrinter(printer);
      setCalibrationPrinted(false);
      setCalibrationConfirmed(false);
      setQzError('');
    } catch (selectionError) {
      setQzError(selectionError.message || 'Could not save the barcode printer selection.');
    }
  }

  async function handlePrintTsplTest() {
    if (!qzConnected || !selectedPrinter || !barcodePrinters.includes(selectedPrinter)) {
      setTsplTestError('Connect to QZ Tray and select a barcode printer before printing.');
      return;
    }

    setTsplTestError('');
    setTsplTestStatus('');
    setPrintingTsplTest(true);
    try {
      const result = await printTsplTestLabel(selectedPrinter);
      setTsplTestStatus(
        `TSPL test label submitted to ${result.printerName}. Confirm the output on the printer.`,
      );
    } catch (requestError) {
      setTsplTestError(
        requestError.message || 'QZ Tray could not submit the TSPL test label.',
      );
    } finally {
      setPrintingTsplTest(false);
    }
  }

  async function handlePreviewPng() {
    if (preparedProducts.length < LABELS_PER_ROW) {
      setDebugPngError('Select at least four products to create a calibration PNG row.');
      return;
    }

    setDebugPngError('');
    setDebugRowBase64('');
    setGeneratingDebugPng(true);
    try {
      const calibrationLabels = preparedProducts.slice(0, LABELS_PER_ROW).map((item) => ({
        product: item,
        productId: productIdOf(item),
      }));
      const rows = await renderPrn4EplRows(
        calibrationLabels,
        labelRefs.current,
      );
      if (!rows[0]?.imageBase64 || rows[0].labels !== LABELS_PER_ROW) {
        throw new Error('The calibration PNG row could not be generated.');
      }
      setDebugRowBase64(rows[0].imageBase64);
    } catch (previewError) {
      setDebugPngError(
        previewError.message || 'Could not generate the calibration PNG row.',
      );
    } finally {
      setGeneratingDebugPng(false);
    }
  }

  async function handlePrintTextComparison() {
    if (!qzConnected || !selectedPrinter || !barcodePrinters.includes(selectedPrinter)) {
      setTextComparisonError('Connect to QZ Tray and select a barcode printer before printing.');
      return;
    }
    if (preparedProducts.length < LABELS_PER_ROW) {
      setTextComparisonError('Select at least four products to print the text comparison.');
      return;
    }

    setTextComparisonError('');
    setTextComparisonStatus('');
    setPrintingTextComparison(true);
    const labels = preparedProducts.slice(0, LABELS_PER_ROW).map((item) => ({
      product: item,
      productId: productIdOf(item),
    }));
    let submittedRows = 0;

    try {
      for (const variant of PRN4_TEXT_COMPARISON_VARIANTS) {
        const rows = await renderPrn4EplRows(
          labels,
          labelRefs.current,
          variant.options,
        );
        if (rows.length !== 1 || rows[0].labels !== LABELS_PER_ROW) {
          throw new Error(`Could not generate comparison row ${variant.name}.`);
        }

        const result = await printBarcodeLabels({
          imageBase64: rows[0].imageBase64,
          labels: rows[0].labels,
          printerName: selectedPrinter,
        });
        if (
          !result ||
          result.status !== 'submitted' ||
          Number(result.labelsQueued) !== LABELS_PER_ROW
        ) {
          throw new Error(`QZ Tray did not confirm comparison row ${variant.name}.`);
        }
        submittedRows += 1;
      }

      setTextComparisonStatus(
        `Rows A, B, and C submitted to ${selectedPrinter} in that order. Compare the printed text and QR codes; QR rendering is unchanged.`,
      );
    } catch (requestError) {
      const partialMessage = submittedRows
        ? `Printing stopped after ${submittedRows} of 3 rows were submitted. Verify the printer before retrying. `
        : '';
      setTextComparisonError(
        `${partialMessage}${requestError.message || 'Could not print the text comparison.'}`,
      );
    } finally {
      setPrintingTextComparison(false);
    }
  }

  async function handlePrint(calibrationOnly = false) {
    if (printing || !printLabels.length) return;
    if (!batchSelectionsComplete) {
      setPrintError('Select an available batch for each product that has batch options.');
      return;
    }
    if (calibrationOnly && preparedProducts.length < LABELS_PER_ROW) {
      setPrintError('Select at least four different products for a calibration row.');
      return;
    }
    if (!qzConnected || !selectedPrinter) {
      setPrintError('Connect to QZ Tray and select a barcode printer before printing.');
      return;
    }

    setPrintError('');
    setPrintStatus('');
    setPrinting(true);
    const labelsToPrint = calibrationOnly
      ? preparedProducts.slice(0, LABELS_PER_ROW).map((item) => ({
        product: item,
        productId: productIdOf(item),
      }))
      : printLabels.map(({ product: item }) => ({
        product: item,
        productId: productIdOf(item),
      }));
    let acceptedLabels = 0;

    try {
      const rows = await renderPrn4EplRows(labelsToPrint, labelRefs.current);
      for (const row of rows) {
        const result = await printBarcodeLabels({
          imageBase64: row.imageBase64,
          labels: row.labels,
          printerName: selectedPrinter,
        });
        if (
          !result ||
          result.status !== 'submitted' ||
          Number(result.labelsQueued) !== row.labels
        ) {
          throw new Error('QZ Tray did not confirm this PRN4 EPL label submission.');
        }
        acceptedLabels += row.labels;
      }
      if (calibrationOnly) {
        setCalibrationPrinted(true);
        setCalibrationConfirmed(false);
      }
      setPrintStatus(
        `${acceptedLabels} PRN4 labels submitted to QZ Tray for ${selectedPrinter}. Physical output is not yet verified.`,
      );
    } catch (requestError) {
      const message = acceptedLabels
        ? `Printing stopped after ${acceptedLabels} of ${labelsToPrint.length} labels were submitted. The last request may have reached Windows; verify the printer before retrying. `
        : '';
      setPrintError(
        `${message}${requestError.message || 'QZ Tray could not submit the PRN4 labels.'}`,
      );
    } finally {
      setPrinting(false);
    }
  }

  const canPrint =
    !loading &&
    !batchLoading &&
    !batchError &&
    !error &&
    !qzConnecting &&
    !qzError &&
    qzConnected &&
    Boolean(selectedPrinter) &&
    barcodePrinters.includes(selectedPrinter) &&
    Boolean(String(companyName).trim()) &&
    batchSelectionsComplete &&
    validCopies &&
    preparedProducts.length <= MAX_PRODUCTS_PER_JOB &&
    printLabels.length <= MAX_LABELS_PER_JOB &&
    printLabels.length > 0;
  const canPrintCalibration = canPrint && preparedProducts.length >= LABELS_PER_ROW;
  const printerStatus = qzConnecting
    ? 'Connecting to QZ Tray'
    : qzError
      ? 'Connection failed'
      : qzConnected && selectedPrinter && barcodePrinters.includes(selectedPrinter)
        ? 'Barcode printer detected'
        : qzConnected
          ? 'Select a barcode printer'
          : 'QZ Tray disconnected';
  const storeNameLines = getStoreNameLines(companyName);

  return (
    <div className="barcode-label-print">
      <style>{LABEL_PREVIEW_STYLES}</style>
      <header className="barcode-label-print__intro">
        <div className="barcode-label-print__intro-main">
          <span className="barcode-label-print__intro-icon" aria-hidden="true">
            <FiPrinter />
          </span>
          <div>
            <span className="barcode-label-print__eyebrow">Barcode label station</span>
            <h2>Prepare print run</h2>
            <p className="barcode-label-print__intro-copy">
              Set copies, review four 25 × 25 mm labels per row, then print.
            </p>
          </div>
        </div>
        <div
          className="barcode-label-print__summary"
          role="group"
          aria-label="Print job summary"
        >
          <div className="barcode-label-print__metric">
            <strong>{preparedProducts.length}</strong><span>Products</span>
          </div>
          <div className="barcode-label-print__metric">
            <strong>{printLabels.length}</strong><span>Labels</span>
          </div>
          <div className="barcode-label-print__metric">
            <strong>{previewRows.length}</strong><span>Rows</span>
          </div>
        </div>
      </header>

      <section
        aria-label="QZ Tray barcode printer"
        className="barcode-label-print__section barcode-label-print__printer-settings"
      >
        <div className="barcode-label-print__section-heading">
          <div>
            <span className="barcode-label-print__eyebrow">QZ Tray</span>
            <h3 className="barcode-label-print__section-title">Barcode printer connection</h3>
          </div>
          <span
            className={`barcode-label-print__status ${qzConnected && selectedPrinter && barcodePrinters.includes(selectedPrinter) ? 'barcode-label-print__status--ready' : 'barcode-label-print__status--setup'}`}
          >
            {printerStatus}
          </span>
        </div>
        <div className="barcode-label-print__section-body">
          <div className="barcode-label-print__printer-identity">
            <FiPrinter aria-hidden="true" />
            <span>
              {selectedPrinter || 'No barcode printer selected'} · 203 DPI
            </span>
          </div>
          <div className="barcode-label-print__specs" aria-label="PRN4 print dimensions">
            <div className="barcode-label-print__spec">
              <span>Print width</span>
              <strong>{PRN4_LAYOUT.printWidthDots} dots · {MEDIA_WIDTH_MM.toFixed(1)} mm</strong>
            </div>
            <div className="barcode-label-print__spec">
              <span>Label size</span>
              <strong>{PRN4_LAYOUT.labelWidthDots} × {PRN4_LAYOUT.labelHeightDots} dots · nominal 25 × 25 mm</strong>
            </div>
            <div className="barcode-label-print__spec">
              <span>Vertical gap</span>
              <strong>{PRN4_LAYOUT.verticalGapDots} dots · {dotsToMm(PRN4_LAYOUT.verticalGapDots).toFixed(2)} mm</strong>
            </div>
            <div className="barcode-label-print__spec">
              <span>Row pitch</span>
              <strong>{PRN4_LAYOUT.labelHeightDots + PRN4_LAYOUT.verticalGapDots} dots · {ROW_PITCH_MM.toFixed(2)} mm</strong>
            </div>
          </div>
          <p className="barcode-label-print__note">
            Each row prints four 25 × 25 mm labels across approximately 100 mm of media. QZ Tray converts the monochrome row image into native EPL graphics, with the saved product barcode inside each QR code. Thermal bill printing is separate.
          </p>
          <div className="barcode-label-print__printer-controls">
            <label>
              Barcode printer
              <select
                aria-label="Barcode printer"
                value={selectedPrinter}
                onChange={handlePrinterChange}
                disabled={!qzConnected || barcodePrinters.length === 0}
              >
                {!selectedPrinter && <option value="">Select a printer</option>}
                {barcodePrinters.map((printer) => (
                  <option value={printer} key={printer}>{printer}</option>
                ))}
              </select>
            </label>
            <Button
              variant="secondary"
              icon={<FiPrinter />}
              onClick={handleConnectQZ}
              disabled={qzConnecting}
            >
              {qzConnecting ? 'Connecting…' : qzConnected ? 'Refresh Printers' : 'Connect QZ Tray'}
            </Button>
          </div>
          {qzConnecting && (
            <div role="status" className="barcode-label-print__message">
              Connecting to QZ Tray and discovering printers…
            </div>
          )}
          {qzError && (
            <div role="alert" className="barcode-label-print__message barcode-label-print__error">
              {qzError}
            </div>
          )}
          {qzConnected && barcodePrinters.length > 0 && (
            <div className="barcode-label-print__message">
              QZ Tray is connected. Select the TVS label printer here; thermal bill printer settings are unaffected.
            </div>
          )}
          {qzConnected && qzSigningMode === 'trust-prompt' && (
            <div className="barcode-label-print__message barcode-label-print__warning">
              Production signing is not configured. QZ Tray may ask you to trust this site and confirm print requests.
            </div>
          )}
        </div>
      </section>

      <section
        className="barcode-label-print__section"
        aria-label="TSPL test label preview"
      >
        <div className="barcode-label-print__section-heading">
          <div>
            <span className="barcode-label-print__eyebrow">TSPL test</span>
            <h3 className="barcode-label-print__section-title">Printer test label preview</h3>
            <p>25 × 25 mm · text-only QZ connection test</p>
          </div>
          <Button
            variant="secondary"
            icon={<FiPrinter />}
            onClick={handlePrintTsplTest}
            loading={printingTsplTest}
            disabled={
              !qzConnected ||
              !selectedPrinter ||
              !barcodePrinters.includes(selectedPrinter)
            }
          >
            Print text-only test label
          </Button>
        </div>
        <div className="barcode-label-print__section-body">
          <p className="barcode-label-print__note">
            This TSPL test checks QZ submission only and prints no barcode. Product
            labels use the saved product barcode as a QR code in the four-column
            PRN4/EPL job below.
          </p>
          {tsplTestError && (
            <div role="alert" className="barcode-label-print__message barcode-label-print__error">
              {tsplTestError}
            </div>
          )}
          {tsplTestStatus && (
            <div role="status" className="barcode-label-print__message barcode-label-print__success">
              {tsplTestStatus}
            </div>
          )}
        </div>
      </section>

      {preparedProducts.length > 0 && (
        <section
          aria-label="Product copy quantities"
          className="barcode-label-print__section"
        >
          <div className="barcode-label-print__section-heading">
            <div>
              <span className="barcode-label-print__eyebrow">Print quantity</span>
              <h3 className="barcode-label-print__section-title">Copies per product</h3>
              <p>Choose 1–{MAX_COPIES_PER_PRODUCT} copies for each selected product.</p>
            </div>
            <span className="barcode-label-print__status">
              {printLabels.length} {printLabels.length === 1 ? 'label' : 'labels'}
            </span>
          </div>
          <div className="barcode-label-print__copies">
            {preparedProducts.map((item) => {
              const id = productIdOf(item);
              const batches = batchOptionsByProduct[id] || [];
              const selectedBatchId = selectedBatchByProduct[id] || '';
              return (
                <div key={id} className="barcode-label-print__copy-row">
                  <span className="barcode-label-print__copy-name" title={item.name}>
                    {item.name}
                  </span>
                  <label className="barcode-label-print__copy-control barcode-label-print__copy-control--batch">
                    Batch
                    <select
                      value={selectedBatchId}
                      onChange={(event) => {
                        setSelectedBatchByProduct((current) => ({
                          ...current,
                          [id]: event.target.value,
                        }));
                        setCalibrationPrinted(false);
                        setCalibrationConfirmed(false);
                      }}
                      aria-label={`Batch for ${item.name}`}
                      disabled={batchLoading || batches.length === 0}
                    >
                      <option value="">
                        {batches.length ? 'Select batch' : 'No available batch'}
                      </option>
                      {batches.map((batch) => {
                        const batchId = batchIdOf(batch);
                        const batchName =
                          batch.batchNumber || batch.batchNo || `Batch ${batchId}`;
                        return (
                          <option key={batchId} value={batchId}>
                            {batchName} · MRP {formatCurrency(batch.mrp)} · Sale {formatCurrency(batch.salePrice)} · Available {formatQuantity(batch.availableQuantity)} {getProductBaseUnit(item)}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                  <label className="barcode-label-print__copy-control barcode-label-print__copy-control--copies">
                    Copies
                    <input
                      type="number"
                      min="1"
                      max={MAX_COPIES_PER_PRODUCT}
                      step="1"
                      value={copiesByProduct[id] ?? defaultCopies}
                      onChange={(event) => handleCopyCountChange(id, event.target.value)}
                      aria-label={`Copies for ${item.name}`}
                    />
                  </label>
                  {!batchLoading && batches.length === 0 && (
                    <span className="barcode-label-print__copy-name" role="status">
                      No available batch; product default prices will be used
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {loading && (
        <div role="status" className="barcode-label-print__message">
          Preparing saved product barcodes…
        </div>
      )}
      {batchLoading && (
        <div role="status" className="barcode-label-print__message">
          Loading available product batches…
        </div>
      )}
      {batchError && (
        <div role="alert" className="barcode-label-print__message barcode-label-print__error">
          {batchError}
        </div>
      )}
      {error && (
        <div role="alert" className="barcode-label-print__message barcode-label-print__error">
          {error}
        </div>
      )}
      {warning && (
        <div role="status" className="barcode-label-print__message barcode-label-print__warning">
          {warning}
        </div>
      )}
      {printError && (
        <div role="alert" className="barcode-label-print__message barcode-label-print__error">
          {printError}
        </div>
      )}
      {printStatus && (
        <div role="status" className="barcode-label-print__message barcode-label-print__success">
          <FiCheckCircle aria-hidden="true" />
          <span>{printStatus}</span>
        </div>
      )}
      {preparedProducts.length > 0 && preparedProducts.length < LABELS_PER_ROW && (
        <div className="barcode-label-print__message">
          Print All Labels works directly. An optional calibration row requires four different products.
        </div>
      )}
      {calibrationPrinted && (
        <label className="barcode-label-print__confirmation">
          <input
            type="checkbox"
            checked={calibrationConfirmed}
            onChange={(event) => setCalibrationConfirmed(event.target.checked)}
          />
          <span>I physically verified the four-column order, label size, row pitch, and QR scans.</span>
        </label>
      )}
      {!loading && !String(companyName).trim() && (
        <div role="alert" className="barcode-label-print__message barcode-label-print__error">
          Store name is unavailable. Check the company settings before printing.
        </div>
      )}
      {!validCopies && (
        <div role="alert" className="barcode-label-print__message barcode-label-print__error">
          Enter a whole number of copies from 1 to {MAX_COPIES_PER_PRODUCT} for each product.
        </div>
      )}
      {(preparedProducts.length > MAX_PRODUCTS_PER_JOB ||
        printLabels.length > MAX_LABELS_PER_JOB) && (
        <div role="alert" className="barcode-label-print__message barcode-label-print__error">
          A barcode job supports at most {MAX_PRODUCTS_PER_JOB} products and {MAX_LABELS_PER_JOB} labels. Reduce the selection or copy counts and print in smaller jobs.
        </div>
      )}

      <section
        className="barcode-label-print__section"
        aria-label="EPL product label preview"
      >
        <div className="barcode-label-print__section-heading">
          <div>
            <span className="barcode-label-print__eyebrow">Review before printing</span>
            <h3 className="barcode-label-print__section-title">EPL product label preview</h3>
            <p>Four labels per row · unused positions remain blank</p>
          </div>
        </div>
        <div className="barcode-label-print__section-body">
          <div className="barcode-label-print__preview">
            <div className="barcode-label-print__sheets">
          {previewRows.map((row, pageIndex) => (
            <div className="barcode-label-sheet" key={`page-${pageIndex}`}>
              {row.map((entry, columnIndex) => {
                if (!entry) {
                  return (
                    <div
                      className="barcode-label barcode-label--empty"
                      key={`blank-${pageIndex}-${columnIndex}`}
                      aria-hidden="true"
                    />
                  );
                }
                const { product: item, key } = entry;
                const barcode = String(item.barcode);
                const selectedBatch = selectedBatchForProduct(item);
                const mrp = selectedBatch?.mrp ?? item.MRP ?? item.mrp;
                const sellingPrice =
                  selectedBatch?.salePrice ??
                  item.sellingPrice ??
                  item.salesPrice;
                const actualSellingPrice = splitGstPrice(
                  sellingPrice,
                  selectedBatch?.sellingPriceType || item.sellingPriceType,
                  selectedBatch?.gstPercentage ?? item.taxRate ?? 0,
                )?.total;
                return (
                  <div
                    className="barcode-label"
                    key={key}
                    ref={(element) => {
                      const id = productIdOf(item);
                      if (element && !labelRefs.current.has(id)) {
                        labelRefs.current.set(id, element);
                      } else if (!element && labelRefs.current.get(id)) {
                        labelRefs.current.delete(id);
                      }
                    }}
                  >
                    <span
                      className="barcode-label__store-first"
                      ref={(element) => fitBarcodeLabelText(element, 5.5, 4.5)}
                    >
                      {storeNameLines[0]}
                    </span>
                    <span
                      className="barcode-label__store-second"
                      ref={(element) => fitBarcodeLabelText(element, 5.5, 4.5)}
                    >
                      {storeNameLines[1]}
                    </span>
                    <div
                      className="barcode-label__product"
                      ref={(element) => fitBarcodeLabelText(element, 5, 4)}
                    >
                      {item.name}
                    </div>
                    <div
                      className="barcode-label__qr"
                      role="img"
                      aria-label={`QR code ${barcode} for ${item.name}`}
                    >
                      <QRCodeSVG
                        value={barcode}
                        size={PRN4_LAYOUT.qrSizeDots}
                        level="L"
                        bgColor="transparent"
                        includeMargin
                        shapeRendering="crispEdges"
                      />
                    </div>
                    <div
                      className="barcode-label__mrp"
                      ref={(element) => fitBarcodeLabelText(element, 4.5, 4)}
                    >
                      MRP:{' '}
                      <span className="barcode-label__mrp-value">
                        {mrp === null || mrp === undefined ? '—' : `${formatCurrency(mrp)}/-`}
                      </span>
                    </div>
                    <div
                      className="barcode-label__selling-price"
                      ref={(element) => fitBarcodeLabelText(element, 6, 4.5)}
                    >
                      RS : {Number.isFinite(actualSellingPrice)
                        ? `${formatCurrency(actualSellingPrice)}/-`
                        : '—'}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
            </div>
          </div>
        </div>
      </section>

      {SHOW_PNG_DEBUG_TOOLS && (
        <section
          aria-label="Development PNG diagnostics"
          className="barcode-label-print__section"
        >
          <div className="barcode-label-print__section-heading">
            <div>
              <span className="barcode-label-print__eyebrow">Development only</span>
              <h3 className="barcode-label-print__section-title">Final PNG diagnostics</h3>
              <p>Generate the exact 800 × 200-dot calibration row before printing.</p>
            </div>
          </div>
          <div className="barcode-label-print__section-body">
            <div className="barcode-label-print__debug-actions">
              <Button
                variant="secondary"
                onClick={handlePreviewPng}
                loading={generatingDebugPng}
                disabled={loading || preparedProducts.length < LABELS_PER_ROW}
              >
                Generate calibration PNG preview
              </Button>
              <Button
                variant="secondary"
                icon={<FiPrinter />}
                onClick={handlePrintTextComparison}
                loading={printingTextComparison}
                disabled={
                  !qzConnected ||
                  !selectedPrinter ||
                  !barcodePrinters.includes(selectedPrinter) ||
                  preparedProducts.length < LABELS_PER_ROW
                }
              >
                Print text clarity comparison (3 rows)
              </Button>
              {debugRowBase64 && (
                <a
                  download="prn4-calibration-row.png"
                  href={`data:image/png;base64,${debugRowBase64}`}
                  className="btn btn--secondary"
                >
                  Download PNG
                </a>
              )}
            </div>
            <p className="barcode-label-print__note">
              Comparison order: A uses the original typeface; B uses the reference styling with threshold 140; C uses the same styling with threshold 155. The reference keeps the serif store name and regular MRP while bolding product names and selling prices; QR artwork is unchanged.
            </p>
            {textComparisonError && (
              <div role="alert" className="barcode-label-print__message barcode-label-print__error">
                {textComparisonError}
              </div>
            )}
            {textComparisonStatus && (
              <div role="status" className="barcode-label-print__message barcode-label-print__success">
                {textComparisonStatus}
              </div>
            )}
            {debugPngError && (
              <div role="alert" className="barcode-label-print__message barcode-label-print__error">
                {debugPngError}
              </div>
            )}
            {debugRowBase64 && (
              <div className="barcode-label-print__debug-row">
                <img
                  alt="Final PRN4 calibration PNG, 800 by 200 printer dots, without label borders"
                  src={`data:image/png;base64,${debugRowBase64}`}
                  width="800"
                  height="200"
                />
              </div>
            )}
          </div>
        </section>
      )}

      <div className="barcode-label-print__actions">
        <p className="barcode-label-print__action-note">
          {calibrationConfirmed
            ? 'Calibration verified. You can print all selected labels.'
            : 'Print All Labels works directly; the calibration row is optional.'}
        </p>
        <div className="barcode-label-print__action-buttons">
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button
            variant="secondary"
            icon={<FiPrinter />}
            onClick={() => handlePrint(true)}
            disabled={!canPrintCalibration || printing}
          >
            {printing ? 'Sending…' : 'Print Calibration Row'}
          </Button>
          <Button
            variant="primary"
            icon={<FiPrinter />}
            onClick={() => handlePrint()}
            disabled={!canPrint || printing}
          >
            {printing ? 'Sending…' : 'Print All Labels'}
          </Button>
        </div>
      </div>
    </div>
  );
}
