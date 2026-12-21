import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import PriceCheckModal from './PriceCheckModal';

describe('PriceCheckModal compact picker', () => {
  test('renders below-toolbar dialog without an overlay and adds the selected quantity', () => {
    const onConfirm = jest.fn();
    const group = {
      key: 'mrp-63-sale-58',
      mrp: 63,
      salePrice: 58.5,
      taxRate: 5,
      priceType: 'WITH_GST',
      availableQuantity: 3,
      batches: [{ id: 8, availableQuantity: 3 }],
    };

    const { container } = render(
      <PriceCheckModal
        open
        product={{ name: 'Pottu Kadalai', barcode: '81469935362810' }}
        groups={[group]}
        onConfirm={onConfirm}
        onCancel={jest.fn()}
      />,
    );

    expect(screen.getByRole('dialog').getAttribute('aria-modal')).toBe('false');
    expect(container.querySelector('.bf-overlay')).toBeNull();
    expect(screen.getByText('SELECT MRP / SELLING PRICE')).toBeTruthy();
    expect(screen.getByText(/MRP.*63\.00/)).toBeTruthy();
    expect(screen.getByText(/Sell.*58\.50/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('QTY'), {
      target: { value: '2' },
    });
    fireEvent.click(screen.getByRole('button', { name: /ADD TO BILL/ }));

    expect(onConfirm).toHaveBeenCalledWith({
      group,
      quantity: 2,
      batchAllocations: [{ batchId: '8', quantity: 2 }],
    });
  });
});
