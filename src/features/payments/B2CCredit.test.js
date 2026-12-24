import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import B2CCredit from './B2CCredit';
import {
  fetchB2CCreditAccountsAPI,
  fetchB2CCustomerCreditLedgerAPI,
  recordB2CCreditPaymentAPI,
} from '../../api/payments';

jest.mock('../../api/payments', () => ({
  fetchB2CCreditAccountsAPI: jest.fn(),
  fetchB2CCustomerCreditLedgerAPI: jest.fn(),
  recordB2CCreditPaymentAPI: jest.fn(),
}));

const accountsResponse = {
  data: {
    summary: { totalOutstanding: 60, customerCount: 1, openInvoiceCount: 1 },
    accounts: [{
      id: 7,
      name: 'Anu',
      phone: '9876543210',
      totalOutstanding: 60,
      openInvoiceCount: 1,
    }],
  },
};

const ledgerResponse = {
  data: {
    customer: { id: 7, name: 'Anu', phone: '9876543210' },
    invoices: [{
      id: 31,
      invoiceNumber: 'INV-31',
      saleDate: '2026-12-01',
      totalAmount: 100,
      amountPaid: 40,
      balanceDue: 60,
      paymentStatus: 'Partial',
    }],
    payments: [],
  },
};

describe('B2CCredit', () => {
  beforeEach(() => {
    fetchB2CCreditAccountsAPI.mockResolvedValue(accountsResponse);
    fetchB2CCustomerCreditLedgerAPI.mockResolvedValue(ledgerResponse);
    recordB2CCreditPaymentAPI.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  test('records an invoice repayment and refreshes the customer balance', async () => {
    render(<B2CCredit />);

    fireEvent.click(await screen.findByText('Anu'));
    fireEvent.click(await screen.findByRole('button', { name: 'Record payment' }));
    fireEvent.change(screen.getByLabelText('Amount received'), {
      target: { value: '25' },
    });
    fireEvent.change(screen.getByLabelText('Repayment note'), {
      target: { value: 'Part payment' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save repayment' }));

    await waitFor(() => {
      expect(recordB2CCreditPaymentAPI).toHaveBeenCalledWith(
        31,
        expect.objectContaining({
          amount: 25,
          paymentMode: 'Cash',
          notes: 'Part payment',
          idempotencyKey: expect.any(String),
        }),
      );
    });
    expect(fetchB2CCreditAccountsAPI).toHaveBeenCalledTimes(2);
    expect(fetchB2CCustomerCreditLedgerAPI).toHaveBeenCalledTimes(2);
  });
});
