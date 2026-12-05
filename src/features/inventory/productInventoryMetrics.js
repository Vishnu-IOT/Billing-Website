const getBatchAvailableQuantity = (batch) =>
  Number(batch?.availableQuantity ?? batch?.quantity ?? 0);

const getProductInventoryMetrics = (product, inventoryType, batches) => {
  const hasBatchData = Array.isArray(batches);
  const productBatches = hasBatchData ? batches : [];
  const isMerchandise = inventoryType === 'MERCHANDISE';
  const activeBatches = productBatches
    .filter((batch) =>
      String(batch.reconciliationStatus || '').toUpperCase() !== 'ARCHIVED')
    .filter((batch) => getBatchAvailableQuantity(batch) > 0);
  const availableBatchQuantity = activeBatches.reduce(
    (total, batch) => total + getBatchAvailableQuantity(batch),
    0,
  );

  return {
    availableQuantity: !hasBatchData || isMerchandise
      ? Number(product?.stockQuantity ?? availableBatchQuantity)
      : availableBatchQuantity,
    activeBatchCount: activeBatches.length,
  };
};

export { getBatchAvailableQuantity, getProductInventoryMetrics };
