import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import BatchPriceHistory from './BatchPriceHistory';
import { loadBatchesCached } from '../../utils/productBatchCache';
import { fetchPartyProductSalesPriceHistoryAPI } from '../../api/products';

jest.mock('../../utils/productBatchCache', () => ({
  loadBatchesCached: jest.fn(),
}));

jest.mock('../../api/products', () => ({
  fetchPartyProductSalesPriceHistoryAPI: jest.fn(),
}));

const batches = [
  {
    id: 2,
    batchNumber: 'PUR-2',
    purchaseDate: '2026-02-02T00:00:00.000Z',
    mrp: 125,
    salePrice: 110,
    purchasePrice: 80,
  },
  {
    id: 1,
    batchNumber: 'PUR-1',
    purchaseDate: '2026-01-02T00:00:00.000Z',
    mrp: 120,
    salePrice: 105,
    purchasePrice: 75,
  },
];

beforeEach(() => {
  jest.clearAllMocks();
  loadBatchesCached.mockResolvedValue(batches);
  fetchPartyProductSalesPriceHistoryAPI.mockResolvedValue(
    Array.from({ length: 6 }, (_, index) => ({
      id: 21 + index,
      invoiceNumber: `B2B-${String(21 + index).padStart(3, '0')}`,
      saleDate: '2026-03-02T00:00:00.000Z',
      price: 99 - index,
      priceType: 'WITH_GST',
      quantity: 2,
    })),
  );
});

test.each([
  ['sales', 'Sales Price', '₹110.00'],
  ['purchase', 'Purchase Price', '₹80.00'],
])('hover shows MRP and the historical %s price', async (priceType, header, price) => {
  render(
    <BatchPriceHistory productId={12} priceType={priceType}>
      <input aria-label="Price" />
    </BatchPriceHistory>,
  );

  fireEvent.mouseEnter(screen.getByLabelText('Price'));

  expect(await screen.findByRole('columnheader', { name: header })).toBeTruthy();
  expect(screen.getByRole('columnheader', { name: 'MRP' })).toBeTruthy();
  expect(screen.getByText('PUR-2')).toBeTruthy();
  expect(screen.getByText(price)).toBeTruthy();
  await waitFor(() => {
    expect(loadBatchesCached).toHaveBeenCalledWith(12, { historyOnly: true });
  });
});

test('party-scoped sales rate hover shows recent sales invoices for that party and product', async () => {
  render(
    <BatchPriceHistory productId={12} priceType="sales" partyId={7}>
      <input aria-label="Rate" />
    </BatchPriceHistory>,
  );

  fireEvent.mouseEnter(screen.getByLabelText('Rate'));

  const historyPopover = await screen.findByLabelText(
    'Last five sales prices for this party and product',
  );
  await waitFor(() => {
    expect(historyPopover.querySelectorAll('tbody tr')).toHaveLength(5);
  });
  expect(await screen.findByText('B2B-021')).toBeTruthy();
  expect(screen.getByText('₹99.00')).toBeTruthy();
  await waitFor(() => {
    expect(fetchPartyProductSalesPriceHistoryAPI).toHaveBeenCalledWith(12, 7);
  });
  expect(loadBatchesCached).not.toHaveBeenCalled();
});

test('touch opens the history popup and a touch outside closes it', async () => {
  render(
    <BatchPriceHistory productId={12} priceType="purchase">
      <input aria-label="Price" />
    </BatchPriceHistory>,
  );

  fireEvent.touchStart(screen.getByLabelText('Price'));
  expect(await screen.findByText('Last 5 batches')).toBeTruthy();

  fireEvent.touchStart(document.body);
  await waitFor(() => {
    expect(screen.queryByText('Last 5 batches')).toBeNull();
  });
});
