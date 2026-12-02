import React from 'react';
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import ThermalSalesReturnBill from './ThermalSalesReturnBill';

test('keeps long return receipts narrow and preserves every returned item', () => {
  const receipt = {
    code: 'RC-1001',
    sourceInvoiceNumber: 'INV-1001',
    createdAt: '2026-12-01T10:00:00.000Z',
    totalAmount: 125,
    remainingAmount: 125,
    grossReturnedAmount: 125,
    items: Array.from({ length: 10 }, (_, index) => ({
      saleItemId: index + 1,
      productName: `Returned product ${index + 1}`,
      quantity: 1,
      quantityUnit: 'PCS',
      returnedAmount: 12.5,
      itemType: 'PRODUCT',
      returnCondition: 'GOOD',
    })),
  };
  const { container } = render(
    <ThermalSalesReturnBill
      receipt={receipt}
      company={{ legal_name: 'Shree Kamachi Amman Store' }}
      printerWidth="58"
    />,
  );

  expect(container.querySelector('.sales-return-thermal').style.width).toBe('220px');
  expect(container.querySelectorAll('.return-thermal-item')).toHaveLength(10);
  expect(screen.getByText('Returned product 10')).toBeInTheDocument();
  expect(screen.getByText('Returned items (10)')).toBeInTheDocument();
  expect(container.querySelector('style').textContent).toContain('break-inside: avoid');
  expect(screen.getByRole('button', { name: 'Print Thermal Return Bill' })).toBeTruthy();
});
