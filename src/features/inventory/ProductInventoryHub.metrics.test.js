import { getProductInventoryMetrics } from './productInventoryMetrics';

describe('getProductInventoryMetrics', () => {
  test('uses the product stock total and counts non-archived stocked batches for merchandise', () => {
    const metrics = getProductInventoryMetrics(
      { stockQuantity: 18 },
      'MERCHANDISE',
      [
        { reconciliationStatus: 'VERIFIED', availableQuantity: 7 },
        { reconciliationStatus: 'PENDING', availableQuantity: 3 },
        { reconciliationStatus: 'ARCHIVED', availableQuantity: 8 },
      ],
    );

    expect(metrics).toEqual({ availableQuantity: 18, activeBatchCount: 2 });
  });

  test('includes all non-archived batch stock for raw materials and finished goods', () => {
    const metrics = getProductInventoryMetrics(
      { stockQuantity: 99 },
      'FINISHED_GOOD',
      [
        { reconciliationStatus: 'VERIFIED', availableQuantity: 4 },
        { reconciliationStatus: 'PENDING', availableQuantity: 5 },
        { reconciliationStatus: 'ARCHIVED', availableQuantity: 6 },
      ],
    );

    expect(metrics).toEqual({ availableQuantity: 9, activeBatchCount: 2 });
  });
});
