import {
  getProductTransactionItems,
  getProductTransactionQuantity,
} from './productTransactionHistory';

describe('product transaction history helpers', () => {
  test('matches sales lines across sales bill response shapes', () => {
    const bill = {
      SalesItems: [],
      items: [
        { id: 1, product: { id: 142 }, quantity: 3 },
        { id: 2, productId: 143, quantity: 1 },
      ],
    };

    expect(getProductTransactionItems(bill, 'sales', 142)).toEqual([
      { id: 1, product: { id: 142 }, quantity: 3 },
    ]);
  });

  test('matches snake-case sale item collections', () => {
    const bill = {
      sales_items: [{ id: 3, product_id: 142, quantity: 2 }],
    };

    expect(getProductTransactionItems(bill, 'sales', 142)).toEqual([
      { id: 3, product_id: 142, quantity: 2 },
    ]);
  });

  test('preserves standard sales and purchase bill item arrays', () => {
    const salesBill = { SalesItems: [{ productId: 142, quantity: 2 }] };
    const purchaseBill = { PurchaseItems: [{ productId: 142, quantity: 8 }] };

    expect(getProductTransactionItems(salesBill, 'sales', 142)).toHaveLength(1);
    expect(getProductTransactionItems(purchaseBill, 'purchase', 142)).toHaveLength(1);
    expect(getProductTransactionQuantity({ totalQuantity: 4 })).toBe(4);
  });
});
