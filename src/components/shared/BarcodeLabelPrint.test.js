import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ensureProductBarcodeAPI } from '../../api/products';
import {
  connectQZ,
  getBarcodePrinters,
  getBarcodePrintStatus,
  getSelectedBarcodePrinter,
  printBarcodeLabels,
  printTsplTestLabel,
  selectBarcodePrinter,
} from '../../services/qzBarcodePrintService';
import { renderPrn4EplRows } from '../../utils/prn4Epl';
import { loadBatchesCached } from '../../utils/productBatchCache';
import BarcodeLabelPrint, { fitBarcodeLabelText } from './BarcodeLabelPrint';

jest.mock('qrcode.react', () => {
  const React = require('react');
  return {
    QRCodeSVG: ({ size, value, shapeRendering, bgColor, includeMargin }) => React.createElement('svg', {
      width: size,
      height: size,
      'data-value': value,
      'data-bg-color': bgColor,
      'data-include-margin': String(includeMargin),
      shapeRendering,
    }),
  };
});

jest.mock('../../api/products', () => ({
  ensureProductBarcodeAPI: jest.fn(),
}));

jest.mock('../../utils/productBatchCache', () => ({
  loadBatchesCached: jest.fn(),
}));

jest.mock('../../services/qzBarcodePrintService', () => ({
  connectQZ: jest.fn(),
  disconnectQZ: jest.fn(),
  getBarcodePrinters: jest.fn(),
  getBarcodePrintStatus: jest.fn(),
  getSelectedBarcodePrinter: jest.fn(),
  isQZConnected: jest.fn(),
  printBarcodeLabels: jest.fn(),
  printTsplTestLabel: jest.fn(),
  selectBarcodePrinter: jest.fn(),
}));

jest.mock('../../utils/prn4Epl', () => {
  const actualModule = jest.requireActual('../../utils/prn4Epl');
  return {
    ...actualModule,
    renderPrn4EplRows: jest.fn(),
  };
});

describe('BarcodeLabelPrint', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    connectQZ.mockResolvedValue({ connected: true, signed: false });
    getBarcodePrinters.mockResolvedValue(['TVS LP 46 NEO', 'Office Printer']);
    getBarcodePrintStatus.mockResolvedValue({
      connected: true,
      printerName: 'TVS LP 46 NEO',
      printerDetected: true,
      status: 'Barcode printer detected',
    });
    getSelectedBarcodePrinter.mockReturnValue('');
    selectBarcodePrinter.mockImplementation((printerName) => printerName);
    loadBatchesCached.mockImplementation(async (productId) => ({
      data: [{
        id: `batch-${productId}`,
        batchNumber: `LOT-${productId}`,
        availableQuantity: 10,
      }],
    }));
    printBarcodeLabels.mockImplementation(async ({ labels }) => ({
      labelsQueued: labels,
      status: 'submitted',
    }));
    printTsplTestLabel.mockResolvedValue({
      status: 'submitted',
      printerName: 'TVS LP 46 NEO',
    });
    renderPrn4EplRows.mockImplementation(async (labels) => {
      const rows = [];
      for (let index = 0; index < labels.length; index += 4) {
        rows.push({
          imageBase64: 'iVBORw0KGgo=',
          labels: Math.min(4, labels.length - index),
        });
      }
      return rows;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function connectLocalPrinter() {
    fireEvent.click(screen.getByRole('button', { name: 'Connect QZ Tray' }));
    await screen.findByText('Barcode printer detected');
  }

  test('uses an existing barcode in the QR code without generating or replacing it', async () => {
    const product = {
      id: 1,
      name: 'Sugar 1kg',
      barcode: '00123456789012',
      MRP: 65,
      salesPrice: 60,
    };
    const { container } = render(
      <BarcodeLabelPrint
        product={product}
        quantity={2}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    await waitFor(() => {
      expect(container.querySelectorAll('.barcode-label:not(.barcode-label--empty)'))
        .toHaveLength(2);
    });
    expect(ensureProductBarcodeAPI).not.toHaveBeenCalled();
    expect(container.querySelectorAll('.barcode-label:not(.barcode-label--empty)')).toHaveLength(2);
    expect(container.querySelector('[aria-label="QR code 00123456789012 for Sugar 1kg"]'))
      .toBeInTheDocument();
    expect(container.querySelector('.barcode-label__qr svg')).toHaveAttribute('width', '87');
    expect(container.querySelector('.barcode-label__qr svg')).toHaveAttribute('height', '87');
    expect(container.querySelector('.barcode-label__qr svg'))
      .toHaveAttribute('data-value', '00123456789012');
    expect(container.querySelector('.barcode-label__qr svg'))
      .toHaveAttribute('shape-rendering', 'crispEdges');
    expect(container.querySelector('.barcode-label__qr svg'))
      .toHaveAttribute('data-bg-color', 'transparent');
    expect(container.querySelector('.barcode-label__qr svg'))
      .toHaveAttribute('data-include-margin', 'true');
    expect(container.querySelector('.barcode-label__qr'))
      .toHaveStyle({ background: 'transparent' });
    expect(container.querySelector('.barcode-label__qr canvas')).not.toBeInTheDocument();
    const previewStyles = container.querySelector('style').textContent;
    expect(previewStyles).toContain('font-size: 5.5pt;');
    expect(previewStyles).toContain('font-size: 5pt;');
    expect(previewStyles).toContain('font-size: 4.5pt;');
    expect(previewStyles).toContain('font-size: 6pt;');
    expect(previewStyles).toContain('border: none;');
    expect(previewStyles).toContain('border-radius: 0;');
    expect(container.textContent).toContain('SHREE KAMACHI');
    expect(container.textContent).toContain('AMMAN STORE');
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Batch for Sugar 1kg' }))
        .toHaveTextContent('Available 10 PCS');
    });
    expect(container.querySelector('.barcode-label__batch-stock')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Print Calibration Row' })).toBeDisabled();
  });

  test('requires choosing among multiple batches and previews the selected batch prices', async () => {
    loadBatchesCached.mockResolvedValueOnce({
      data: [
        {
          id: 'batch-old',
          batchNumber: 'LOT-OLD',
          MRP: 100,
          salePrice: 90,
          availableQuantity: 5,
        },
        {
          id: 'batch-new',
          batchNumber: 'LOT-NEW',
          MRP: 200,
          salePrice: 180,
          availableQuantity: 2,
        },
      ],
    });
    const { container } = render(
      <BarcodeLabelPrint
        product={{
          id: 8,
          name: 'Knife',
          barcode: '10000000000008',
          MRP: 75,
          salesPrice: 70,
        }}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    await connectLocalPrinter();
    const batchSelect = await screen.findByRole('combobox', {
      name: 'Batch for Knife',
    });
    expect(batchSelect).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Print All Labels' })).toBeDisabled();

    fireEvent.change(batchSelect, { target: { value: 'batch-new' } });
    expect(batchSelect).toHaveTextContent('Available 2 PCS');
    expect(container.querySelector('.barcode-label__batch-stock')).not.toBeInTheDocument();
    expect(container.querySelector('.barcode-label__mrp'))
      .toHaveTextContent('₹200.00');
    expect(container.querySelector('.barcode-label__selling-price'))
      .toHaveTextContent('₹180.00');
    expect(screen.getByRole('button', { name: 'Print All Labels' })).toBeEnabled();
  });

  test('organizes the print flow into a summary, setup, quantity, and preview', async () => {
    const products = Array.from({ length: 4 }, (_, index) => ({
      id: index + 30,
      name: `Product ${index + 1}`,
      barcode: `100000000000${index + 30}`,
    }));
    render(
      <BarcodeLabelPrint
        products={products}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    expect(await screen.findByText('QZ Tray disconnected')).toBeInTheDocument();
    await screen.findByRole('region', { name: 'Product copy quantities' });
    expect(screen.getByRole('heading', { name: 'Prepare print run' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Print job summary' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'QZ Tray barcode printer' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Product copy quantities' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'EPL product label preview' })).toBeInTheDocument();
  });

  test('lays labels out in four-column rows without duplicating a partial last row', async () => {
    const products = Array.from({ length: 5 }, (_, index) => ({
      id: index + 10,
      name: `Product ${index + 1}`,
      barcode: `1000000000000${index}`,
    }));
    const { container } = render(
      <BarcodeLabelPrint
        products={products}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    await waitFor(() => {
      expect(container.querySelectorAll('.barcode-label-sheet')).toHaveLength(2);
    });

    const rows = container.querySelectorAll('.barcode-label-sheet');
    expect(rows[0].querySelectorAll('.barcode-label:not(.barcode-label--empty)')).toHaveLength(4);
    expect(rows[1].querySelectorAll('.barcode-label:not(.barcode-label--empty)')).toHaveLength(1);
    expect(rows[1].querySelectorAll('.barcode-label')).toHaveLength(4);
    expect(
      Array.from(container.querySelectorAll('.barcode-label__product'))
        .map((element) => element.textContent),
    ).toEqual(['Product 4', 'Product 3', 'Product 2', 'Product 1', 'Product 5']);
    expect(container.querySelector('style').textContent).toContain(
      'grid-template-columns: repeat(4, 25.0246mm)',
    );
    expect(container.querySelector('style').textContent).toContain(
      'width: 25.0246mm',
    );
    expect(container.querySelector('style').textContent).toContain(
      'height: 25.0246mm',
    );
    expect(container.querySelector('style').textContent).toContain(
      'width: 100.0985mm',
    );
  });

  test('keeps bulk printing enabled when a calibration row is available', async () => {
    const products = Array.from({ length: 5 }, (_, index) => ({
      id: index + 20,
      name: `Calibration ${index + 1}`,
      barcode: `100000000000${index + 20}`,
      MRP: 60,
      salesPrice: 55,
    }));
    render(
      <BarcodeLabelPrint
        products={products}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    await connectLocalPrinter();
    const calibrationButton = await screen.findByRole('button', {
      name: 'Print Calibration Row',
    });
    const bulkButton = screen.getByRole('button', { name: 'Print All Labels' });
    expect(calibrationButton).toBeEnabled();
    expect(bulkButton).toBeEnabled();

    fireEvent.click(calibrationButton);
    await waitFor(() => {
      expect(renderPrn4EplRows).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ productId: '20' }),
          expect.objectContaining({ productId: '21' }),
          expect.objectContaining({ productId: '22' }),
          expect.objectContaining({ productId: '23' }),
        ]),
        expect.any(Map),
      );
      expect(printBarcodeLabels).toHaveBeenCalledWith({
        imageBase64: 'iVBORw0KGgo=',
        labels: 4,
        printerName: 'TVS LP 46 NEO',
      });
    });

    const confirmation = await screen.findByRole('checkbox', {
      name: 'I physically verified the four-column order, label size, row pitch, and QR scans.',
    });
    fireEvent.click(confirmation);
    expect(bulkButton).toBeEnabled();
    fireEvent.click(bulkButton);
    await waitFor(() => {
      expect(printBarcodeLabels).toHaveBeenLastCalledWith({
        imageBase64: 'iVBORw0KGgo=',
        labels: 1,
        printerName: 'TVS LP 46 NEO',
      });
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      '5 PRN4 labels submitted to QZ Tray for TVS LP 46 NEO. Physical output is not yet verified.',
    );
  });

  test('prints ten selected products without requiring a calibration row', async () => {
    const products = Array.from({ length: 10 }, (_, index) => ({
      id: index + 90,
      name: `Selected product ${index + 1}`,
      barcode: `300000000000${index + 90}`,
    }));
    render(
      <BarcodeLabelPrint
        products={products}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    await connectLocalPrinter();
    const printButton = screen.getByRole('button', { name: 'Print All Labels' });
    await waitFor(() => expect(printButton).toBeEnabled());
    fireEvent.click(printButton);

    await waitFor(() => {
      expect(printBarcodeLabels).toHaveBeenCalledTimes(3);
    });
    expect(printBarcodeLabels.mock.calls.map(([request]) => request.labels))
      .toEqual([4, 4, 2]);
    expect(await screen.findByRole('status')).toHaveTextContent(
      '10 PRN4 labels submitted to QZ Tray for TVS LP 46 NEO. Physical output is not yet verified.',
    );
    expect(screen.queryByRole('checkbox', {
      name: 'I physically verified the four-column order, label size, row pitch, and QR scans.',
    })).not.toBeInTheDocument();
  });

  test('prints a single selected product directly without requiring a calibration row', async () => {
    render(
      <BarcodeLabelPrint
        product={{ id: 8, name: 'Soap', barcode: '10000000000008' }}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    await connectLocalPrinter();
    const printButton = await screen.findByRole('button', {
      name: 'Print All Labels',
    });
    expect(screen.getByRole('button', { name: 'Print Calibration Row' }))
      .toBeDisabled();
    expect(printButton).toBeEnabled();

    fireEvent.click(printButton);
    await waitFor(() => {
      expect(renderPrn4EplRows).toHaveBeenCalledWith(
        [expect.objectContaining({ productId: '8' })],
        expect.any(Map),
      );
      expect(printBarcodeLabels).toHaveBeenCalledWith({
        imageBase64: 'iVBORw0KGgo=',
        labels: 1,
        printerName: 'TVS LP 46 NEO',
      });
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      '1 PRN4 labels submitted to QZ Tray for TVS LP 46 NEO. Physical output is not yet verified.',
    );
  });

  test('prints a product without batches using its product-level prices', async () => {
    loadBatchesCached.mockResolvedValueOnce({ data: [] });
    const { container } = render(
      <BarcodeLabelPrint
        product={{
          id: 18,
          name: 'Unbatched Product',
          barcode: '10000000000018',
          MRP: 65,
          salesPrice: 60,
        }}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    await connectLocalPrinter();
    expect(await screen.findByRole('status')).toHaveTextContent(
      'No available batch; product default prices will be used',
    );
    const printButton = screen.getByRole('button', { name: 'Print All Labels' });
    await waitFor(() => expect(printButton).toBeEnabled());
    expect(container.querySelector('.barcode-label__mrp')).toHaveTextContent('₹65.00');
    expect(container.querySelector('.barcode-label__selling-price')).toHaveTextContent('₹60.00');

    fireEvent.click(printButton);
    await waitFor(() => {
      expect(printBarcodeLabels).toHaveBeenCalledWith({
        imageBase64: 'iVBORw0KGgo=',
        labels: 1,
        printerName: 'TVS LP 46 NEO',
      });
    });
  });

  test('connects to QZ Tray, discovers printers, and selects the configured label printer', async () => {
    render(
      <BarcodeLabelPrint
        product={{ id: 8, name: 'Soap', barcode: '10000000000008' }}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    await connectLocalPrinter();
    expect(connectQZ).toHaveBeenCalledTimes(1);
    expect(getBarcodePrinters).toHaveBeenCalledTimes(1);
    expect(selectBarcodePrinter).toHaveBeenCalledWith('TVS LP 46 NEO');
    expect(screen.getByText('TVS LP 46 NEO · 203 DPI')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Barcode printer' })).toHaveValue('TVS LP 46 NEO');
  });

  test('shows a text-only TSPL connectivity test beside the QR-only EPL workflow', async () => {
    render(
      <BarcodeLabelPrint
        product={{ id: 8, name: 'Soap', barcode: '10000000000008' }}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    expect(screen.getByRole('region', { name: 'TSPL test label preview' }))
      .toHaveTextContent('text-only QZ connection test');
    expect(screen.getByRole('region', { name: 'EPL product label preview' }))
      .toHaveTextContent('Four labels per row');
    expect(screen.getByRole('button', { name: 'Print text-only test label' }))
      .toBeDisabled();

    await connectLocalPrinter();
    fireEvent.click(screen.getByRole('button', { name: 'Print text-only test label' }));

    await waitFor(() => expect(printTsplTestLabel).toHaveBeenCalledWith('TVS LP 46 NEO'));
    expect(await screen.findByText(
      'TSPL test label submitted to TVS LP 46 NEO. Confirm the output on the printer.',
    )).toBeInTheDocument();
  });

  test('previews and offers the composed borderless calibration PNG only outside production', async () => {
    const products = Array.from({ length: 4 }, (_, index) => ({
      id: index + 70,
      name: `PNG product ${index + 1}`,
      barcode: `100000000000${index + 70}`,
    }));
    render(
      <BarcodeLabelPrint
        products={products}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    const previewButton = await screen.findByRole('button', {
      name: 'Generate calibration PNG preview',
    });
    await waitFor(() => expect(previewButton).toBeEnabled());
    fireEvent.click(previewButton);

    const preview = await screen.findByRole('img', {
      name: 'Final PRN4 calibration PNG, 800 by 200 printer dots, without label borders',
    });
    expect(preview).toHaveAttribute('width', '800');
    expect(preview).toHaveAttribute('height', '200');
    expect(screen.getByRole('link', { name: 'Download PNG' }))
      .toHaveAttribute('download', 'prn4-calibration-row.png');
    expect(renderPrn4EplRows).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ productId: '70' }),
        expect.objectContaining({ productId: '71' }),
        expect.objectContaining({ productId: '72' }),
        expect.objectContaining({ productId: '73' }),
      ]),
      expect.any(Map),
    );
  });

  test('prints three text-rendering comparisons using the same four labels and QZ path', async () => {
    const products = Array.from({ length: 4 }, (_, index) => ({
      id: index + 80,
      name: `Comparison product ${index + 1}`,
      barcode: `200000000000${index + 80}`,
    }));
    render(
      <BarcodeLabelPrint
        products={products}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    await connectLocalPrinter();
    const comparisonButton = await screen.findByRole('button', {
      name: 'Print text clarity comparison (3 rows)',
    });
    await waitFor(() => expect(comparisonButton).toBeEnabled());
    fireEvent.click(comparisonButton);

    await waitFor(() => expect(printBarcodeLabels).toHaveBeenCalledTimes(3));
    expect(renderPrn4EplRows).toHaveBeenNthCalledWith(
      1,
      expect.arrayContaining([expect.objectContaining({ productId: '80' })]),
      expect.any(Map),
      { typeface: 'current', textThreshold: null },
    );
    expect(renderPrn4EplRows).toHaveBeenNthCalledWith(
      2,
      expect.any(Array),
      expect.any(Map),
      { typeface: 'arial-black', textThreshold: 140 },
    );
    expect(renderPrn4EplRows).toHaveBeenNthCalledWith(
      3,
      expect.any(Array),
      expect.any(Map),
      { typeface: 'arial-black', textThreshold: 155 },
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Rows A, B, and C submitted to TVS LP 46 NEO in that order.',
    );
  });

  test('scales overflowing label text down to the configured minimum font size', () => {
    const element = {
      style: {},
      clientWidth: 100,
      scrollWidth: 140,
    };

    expect(fitBarcodeLabelText(element, 7, 4.5)).toBe(5);
    expect(element.style.fontSize).toBe('5.00pt');
  });

  test('does not enable printing before QZ Tray is connected and a printer selected', async () => {
    render(
      <BarcodeLabelPrint
        product={{ id: 8, name: 'Soap', barcode: '10000000000008' }}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    expect(screen.getByRole('button', { name: 'Print All Labels' })).toBeDisabled();
    expect(printBarcodeLabels).not.toHaveBeenCalled();
  });

  test('shows the selected batch selling price with GST included, without applying a product discount', async () => {
    loadBatchesCached.mockResolvedValueOnce({
      data: [{
        id: 'batch-gst-exclusive',
        batchNumber: 'LOT-GST',
        MRP: 120,
        salePrice: 100,
        gstPercentage: 18,
        availableQuantity: 4,
      }],
    });
    const { container } = render(
      <BarcodeLabelPrint
        product={{
          id: 8,
          name: 'Discounted Soap',
          barcode: '10000000000008',
          salesPrice: 100,
          sellingPriceType: 'WITHOUT_GST',
          taxRate: 18,
          discount: 10,
        }}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    await waitFor(() => {
      expect(container.querySelector('.barcode-label__selling-price'))
        .toHaveTextContent('RS : ₹118.00/-');
    });
  });

  test('does not add GST twice when the selected batch price already includes GST', async () => {
    loadBatchesCached.mockResolvedValueOnce({
      data: [{
        id: 'batch-gst-inclusive',
        batchNumber: 'LOT-INCLUSIVE',
        MRP: 120,
        salePrice: 118,
        gstPercentage: 18,
        sellingPriceType: 'WITH_GST',
        availableQuantity: 4,
      }],
    });
    const { container } = render(
      <BarcodeLabelPrint
        product={{
          id: 9,
          name: 'GST Inclusive Soap',
          barcode: '10000000000009',
          sellingPriceType: 'WITH_GST',
          taxRate: 18,
        }}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    await waitFor(() => {
      expect(container.querySelector('.barcode-label__selling-price'))
        .toHaveTextContent('RS : ₹118.00/-');
    });
  });

  test('saves a missing barcode before showing printable labels', async () => {
    ensureProductBarcodeAPI.mockResolvedValue({
      id: 2,
      name: 'Rice 1kg',
      barcode: '00012345678901',
      MRP: 75,
      salesPrice: 70,
    });
    const onBarcodeSaved = jest.fn();
    render(
      <BarcodeLabelPrint
        product={{ id: 2, name: 'Rice 1kg', MRP: 75, salesPrice: 70 }}
        companyName="SHREE KAMACHI AMMAN STORE"
        onBarcodeSaved={onBarcodeSaved}
      />,
    );

    expect(await screen.findByLabelText('QR code 00012345678901 for Rice 1kg'))
      .toBeInTheDocument();
    expect(ensureProductBarcodeAPI).toHaveBeenCalledWith('2');
    expect(onBarcodeSaved).toHaveBeenCalledWith([
      expect.objectContaining({ barcode: '00012345678901' }),
    ]);
    expect(screen.getByRole('button', { name: 'Print Calibration Row' })).toBeDisabled();
  });

  test('does not allow printing when barcode persistence fails', async () => {
    ensureProductBarcodeAPI.mockRejectedValue(new Error('Barcode save failed'));
    render(
      <BarcodeLabelPrint
        product={{ id: 3, name: 'Soap' }}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Barcode save failed');
    expect(screen.getByRole('button', { name: 'Print Calibration Row' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Print All Labels' })).toBeDisabled();
  });

  test('allows copy counts to be set for multiple selected products', async () => {
    const products = [
      { id: 4, name: 'Soap', barcode: '10000000000001' },
      { id: 5, name: 'Rice', barcode: '10000000000002' },
      { id: 6, name: 'Oil', barcode: '10000000000003' },
      { id: 7, name: 'Water', barcode: '10000000000004' },
    ];
    const { container } = render(
      <BarcodeLabelPrint
        products={products}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    await connectLocalPrinter();
    const soapCopies = await screen.findByRole('spinbutton', { name: 'Copies for Soap' });
    const riceCopies = screen.getByRole('spinbutton', { name: 'Copies for Rice' });
    const oilCopies = screen.getByRole('spinbutton', { name: 'Copies for Oil' });
    const waterCopies = screen.getByRole('spinbutton', { name: 'Copies for Water' });
    fireEvent.change(soapCopies, { target: { value: '2' } });
    fireEvent.change(riceCopies, { target: { value: '3' } });
    fireEvent.change(oilCopies, { target: { value: '3' } });
    fireEvent.change(waterCopies, { target: { value: '4' } });

    await waitFor(() => {
      expect(container.querySelectorAll('.barcode-label')).toHaveLength(12);
    });
    const rows = container.querySelectorAll('.barcode-label-sheet');
    expect(rows).toHaveLength(3);
    rows.forEach((row) => {
      expect(row.querySelectorAll('.barcode-label')).toHaveLength(4);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Print All Labels' }));
    await waitFor(() => {
      expect(printBarcodeLabels).toHaveBeenCalledTimes(3);
      expect(printBarcodeLabels).toHaveBeenLastCalledWith({
        imageBase64: 'iVBORw0KGgo=',
        labels: 4,
        printerName: 'TVS LP 46 NEO',
      });
    });
  });

  test('submits each four-column EPL row separately without resending accepted labels', async () => {
    const products = Array.from({ length: 4 }, (_, index) => ({
      id: index + 50,
      name: `Batch product ${index + 1}`,
      barcode: `100000000000${index + 50}`,
    }));
    render(
      <BarcodeLabelPrint
        products={products}
        companyName="SHREE KAMACHI AMMAN STORE"
      />,
    );

    await connectLocalPrinter();
    for (const product of products) {
      fireEvent.change(
        screen.getByRole('spinbutton', { name: `Copies for ${product.name}` }),
        { target: { value: '5' } },
      );
    }

    fireEvent.click(screen.getByRole('button', { name: 'Print All Labels' }));

    await waitFor(() => {
      expect(printBarcodeLabels).toHaveBeenCalledTimes(5);
    });
    expect(printBarcodeLabels.mock.calls.map(([request]) => request)).toEqual(
      Array.from({ length: 5 }, () => ({
        imageBase64: 'iVBORw0KGgo=',
        labels: 4,
        printerName: 'TVS LP 46 NEO',
      })),
    );
  });
});
