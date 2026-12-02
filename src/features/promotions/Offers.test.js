import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import useAppStore from '../../store/appStore';
import { useToast } from '../../hooks/useToast';
import {
  createPromotionOfferAPI,
  fetchPromotionOffersAPI,
} from '../../api/promotions';
import { fetchProductBatchesAPI } from '../../api/products';
import Offers from './Offers';

jest.mock('../../store/appStore', () => jest.fn());
jest.mock('../../hooks/useToast', () => ({
  useToast: jest.fn(),
}));
jest.mock('../../api/promotions', () => ({
  archivePromotionOfferAPI: jest.fn(),
  createPromotionOfferAPI: jest.fn(),
  fetchPromotionOffersAPI: jest.fn(),
  updatePromotionOfferAPI: jest.fn(),
}));
jest.mock('../../api/products', () => ({
  fetchProductBatchesAPI: jest.fn(),
}));
const mockError = jest.fn();
const mockSuccess = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  useAppStore.mockImplementation((selector) => selector({
    products: [
      { id: 11, name: 'Qualifying product' },
      { id: 22, name: 'Gift product' },
    ],
    categories: [],
  }));
  useToast.mockReturnValue({
    error: mockError,
    success: mockSuccess,
    toasts: [],
  });
  fetchPromotionOffersAPI.mockResolvedValue({ data: [] });
  fetchProductBatchesAPI.mockResolvedValue([]);
  createPromotionOfferAPI.mockResolvedValue({ success: true });
});

test('FREE_GIFT configuration collects a qualifying quantity and persists the gift quantity', async () => {
  render(<Offers />);
  await waitFor(() => expect(fetchPromotionOffersAPI).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: /new offer/i }));

  fireEvent.change(screen.getByLabelText('Offer name *'), {
    target: { value: 'Buy 3, get a gift' },
  });
  fireEvent.change(screen.getByLabelText('Offer type *'), {
    target: { value: 'FREE_GIFT' },
  });
  fireEvent.change(screen.getByLabelText('Product *'), {
    target: { value: '11' },
  });

  const threshold = screen.getByLabelText('Paid quantity to qualify *');
  fireEvent.change(threshold, { target: { value: '3' } });
  fireEvent.change(screen.getByLabelText('Gift quantity *'), {
    target: { value: '2' },
  });
  fireEvent.change(screen.getByLabelText('Gift product *'), {
    target: { value: '22' },
  });

  fireEvent.click(screen.getByRole('button', { name: /create offer/i }));

  await waitFor(() => expect(createPromotionOfferAPI).toHaveBeenCalledWith(
    expect.objectContaining({
      offerType: 'FREE_GIFT',
      productId: 11,
      buyQuantity: 3,
      freeQuantity: 0,
      giftProductId: 22,
      giftQuantity: 2,
    }),
  ));
});

test('eligible batch scope is restored when editing an offer', async () => {
  fetchProductBatchesAPI.mockResolvedValue([
    { id: 51, batchNumber: 'LOT-51', availableQuantity: 8 },
  ]);
  fetchPromotionOffersAPI.mockResolvedValue({
    data: [{
      id: 9,
      name: 'Scoped offer',
      offerType: 'BUY_X_GET_Y_FREE',
      productId: 11,
      batchId: 51,
      batchIds: [51],
      batch: { id: 51, batchNumber: 'LOT-51' },
      buyQuantity: 2,
      freeQuantity: 1,
      isActive: true,
    }],
  });
  render(<Offers />);
  await waitFor(() => expect(fetchPromotionOffersAPI).toHaveBeenCalled());
  fireEvent.click(await screen.findByRole('button', { name: /edit scoped offer/i }));

  await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy());
  const batchPicker = screen.getByRole('button', {
    name: 'Eligible batches (optional)',
  });
  expect(batchPicker.textContent).toContain('1 batch selected');
  expect(screen.getByText('LOT-51')).toBeTruthy();
  fireEvent.click(batchPicker);
  expect(screen.getByRole('checkbox', { name: /LOT-51/ }).checked).toBe(true);
  expect(screen.getByText(/Qualifying product · Batch: LOT-51/)).toBeTruthy();
});

test('new offers submit every selected product batch as the optional scope', async () => {
  fetchProductBatchesAPI.mockResolvedValue([
    { id: 51, batchNumber: 'LOT-51', availableQuantity: 8 },
    { id: 52, batchNumber: 'LOT-52', availableQuantity: 4 },
  ]);
  render(<Offers />);
  await waitFor(() => expect(fetchPromotionOffersAPI).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: /new offer/i }));
  fireEvent.change(screen.getByLabelText('Offer name *'), {
    target: { value: 'Lot-specific offer' },
  });
  fireEvent.change(screen.getByLabelText('Product *'), {
    target: { value: '11' },
  });
  const eligibleBatches = screen.getByRole('button', {
    name: 'Eligible batches (optional)',
  });
  await waitFor(() => expect(eligibleBatches.disabled).toBe(false));
  await userEvent.click(eligibleBatches);
  const firstBatch = await screen.findByRole('checkbox', { name: /LOT-51/ });
  const secondBatch = screen.getByRole('checkbox', { name: /LOT-52/ });
  await userEvent.click(firstBatch);
  await userEvent.click(secondBatch);
  expect(firstBatch.checked).toBe(true);
  expect(secondBatch.checked).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: /create offer/i }));

  await waitFor(() => expect(createPromotionOfferAPI).toHaveBeenCalledWith(
    expect.objectContaining({ productId: 11, batchId: null, batchIds: [51, 52] }),
  ));
});
