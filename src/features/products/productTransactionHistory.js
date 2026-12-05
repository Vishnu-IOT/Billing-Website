const getProductTransactionItems = (bill, type, productId) => {
  const itemFields = type === 'sales'
    ? ['SalesItems', 'saleItems', 'salesItems', 'sales_items', 'items']
    : ['PurchaseItems', 'purchaseItems', 'purchase_items', 'items'];
  const itemArrays = itemFields
    .map((field) => bill?.[field])
    .filter(Array.isArray);
  const items = itemArrays.find((candidate) => candidate.length > 0) || itemArrays[0] || [];

  return items.filter((item) => {
    const itemProductId = item.productId ??
      item.product_id ??
      item.Product?.id ??
      item.product?.id;
    return String(itemProductId) === String(productId);
  });
};

const getProductTransactionQuantity = (item) =>
  Number(item.quantity ?? item.totalQuantity ?? item.paidQuantity ?? 0);

export {
  getProductTransactionItems,
  getProductTransactionQuantity,
};
