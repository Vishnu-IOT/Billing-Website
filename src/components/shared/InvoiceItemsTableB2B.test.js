import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { InvoiceItemsTable } from './InvoiceItemsTable';
import useInvoiceColumnStore, {
  DEFAULT_COLUMNS,
} from '../../store/invoiceColumnStore';

jest.mock('./BatchSelector', () => ({
  __esModule: true,
  default: ({ side, requestedQuantity, autoSelectFirst, onSelect }) =>
    require('react').createElement(
      'button',
      {
        type: 'button',
        'aria-label': `select-${side}-batch`,
        'data-requested-quantity': requestedQuantity,
        'data-auto-select-first': autoSelectFirst,
        onClick: () =>
          onSelect({
            id: 12,
            batchNumber: 'B-12',
            salePrice: 24,
            sellingPriceType: 'WITH_GST',
            MRP: 30,
            gstPercentage: 5,
          }),
      },
      'Select batch',
    ),
}));

jest.mock('./BatchPriceHistory', () => ({
  __esModule: true,
  default: ({ children, priceType, partyId }) =>
    require('react').cloneElement(children, {
      'data-history-price-type': priceType,
      'data-history-party-id': partyId,
    }),
}));

describe('InvoiceItemsTable B2B sales columns', () => {
  beforeEach(() => {
    window.innerWidth = 1024;
    useInvoiceColumnStore.setState({
      columns: DEFAULT_COLUMNS.map((column) => ({ ...column })),
    });
  });

  test('matches purchase columns and exposes an editable final sales amount', () => {
    const onUpdateItem = jest.fn();
    const { container } = render(
      <InvoiceItemsTable
        items={[
          {
            productName: 'Test Product',
            quantity: 1,
            price: 10,
            total: 10,
          },
        ]}
        products={[]}
        categories={[]}
        brands={[]}
        onUpdateItem={onUpdateItem}
        onRemoveItem={jest.fn()}
        onAddItem={jest.fn()}
        matchPurchaseColumns
      />,
    );

    const headers = Array.from(
      container.querySelectorAll('.invoice-table thead th'),
    )
      .map((header) => header.textContent)
      .filter(Boolean);

    const expectedHeaders = DEFAULT_COLUMNS.filter(
      (column) => column.visible || column.id === 'total',
    ).map((column) =>
      column.id === 'total' ? 'Final Amount' : column.label,
    );
    expect(headers).toEqual(expectedHeaders);
    expect(
      screen.getByLabelText('Free quantity not applicable to sales'),
    ).toBeTruthy();
    expect(screen.queryByLabelText(/Final purchase amount/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Final sales amount/), {
      target: { value: '25' },
    });
    expect(onUpdateItem).toHaveBeenCalledWith(0, 'finalAmount', '25');
  });

  test('enables barcode search and selects the batch selling price as the sales rate', () => {
    const onUpdateItem = jest.fn();
    render(
      <InvoiceItemsTable
        items={[
          {
            productId: 1,
            productName: 'Test Product',
            quantity: 2,
            price: 18,
            salePrice: 18,
            total: 36,
          },
        ]}
        products={[
          {
            id: 1,
            name: 'Test Product',
            sellingPrice: 18,
            sellingPriceType: 'WITHOUT_GST',
          },
        ]}
        categories={[]}
        brands={[]}
        onUpdateItem={onUpdateItem}
        onRemoveItem={jest.fn()}
        onAddItem={jest.fn()}
        gstPricing
        priceSide="sales"
        matchPurchaseColumns
        partyId={7}
        onBarcodeScan={jest.fn()}
      />,
    );

    expect(
      screen.getByRole('combobox', {
        name: 'Search product or scan barcode',
      }),
    ).toBeTruthy();
    const batchButton = screen.getByRole('button', {
      name: 'select-sales-batch',
    });
    expect(batchButton.getAttribute('data-requested-quantity')).toBe('2');
    expect(batchButton.getAttribute('data-auto-select-first')).toBe('true');
    expect(screen.getByPlaceholderText('Price').getAttribute('data-history-party-id'))
      .toBe('7');
    expect(screen.getByPlaceholderText('MRP').getAttribute('data-history-price-type'))
      .toBe('purchase');
    fireEvent.click(batchButton);

    expect(onUpdateItem).toHaveBeenCalledWith(0, 'productBatchId', 12);
    expect(onUpdateItem).toHaveBeenCalledWith(0, 'price', 24);
    expect(onUpdateItem).toHaveBeenCalledWith(0, 'salePrice', 24);
    expect(onUpdateItem).toHaveBeenCalledWith(0, 'priceType', 'WITH_GST');
  });

  test('rate edits update only the B2B invoice line rate field', () => {
    const onUpdateItem = jest.fn();
    render(
      <InvoiceItemsTable
        items={[
          {
            productId: 1,
            productName: 'Test Product',
            quantity: 1,
            price: 18,
            salePrice: 18,
            total: 18,
          },
        ]}
        products={[
          {
            id: 1,
            name: 'Test Product',
            sellingPrice: 18,
            sellingPriceType: 'WITHOUT_GST',
          },
        ]}
        categories={[]}
        brands={[]}
        onUpdateItem={onUpdateItem}
        onRemoveItem={jest.fn()}
        onAddItem={jest.fn()}
        gstPricing
        priceSide="sales"
        matchPurchaseColumns
      />,
    );

    fireEvent.change(screen.getByPlaceholderText('Price'), {
      target: { value: '21.5' },
    });

    expect(onUpdateItem).toHaveBeenCalledWith(0, 'price', '21.5');
  });
});
