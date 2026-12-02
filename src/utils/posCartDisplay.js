function getCartLineId(item) {
  return String(item?.cartLineId || item?.productId || '');
}

export function reconcileCartDisplayOrder(currentOrder, items) {
  const itemIds = (Array.isArray(items) ? items : []).map(getCartLineId);
  if (!Array.isArray(currentOrder)) return itemIds;
  const itemIdSet = new Set(itemIds);
  const orderedIds = currentOrder.filter((id) => itemIdSet.has(String(id)));
  const orderedIdSet = new Set(orderedIds.map(String));
  return [
    ...orderedIds,
    ...itemIds.filter((id) => !orderedIdSet.has(id)),
  ];
}

export function recordAddedCartLines(currentOrder, previousItems, nextItems) {
  const previousIds = (Array.isArray(previousItems) ? previousItems : []).map(getCartLineId);
  const nextIds = (Array.isArray(nextItems) ? nextItems : []).map(getCartLineId);
  const previousIdSet = new Set(previousIds);
  const addedIds = nextIds.filter((id) => !previousIdSet.has(id)).reverse();
  const baseOrder = reconcileCartDisplayOrder(currentOrder, previousItems);
  const nextIdSet = new Set(nextIds);
  const baseIdSet = new Set(baseOrder.map(String));
  return [
    ...addedIds,
    ...baseOrder.filter((id) => nextIdSet.has(String(id))),
    ...nextIds.filter((id) => !baseIdSet.has(id) && !addedIds.includes(id)),
  ];
}

export function sortCartItemsForDisplay(items, order) {
  const ranks = new Map((order || []).map((id, index) => [String(id), index]));
  return (Array.isArray(items) ? items : [])
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const rankA = ranks.get(getCartLineId(a.item));
      const rankB = ranks.get(getCartLineId(b.item));
      return (rankA ?? Number.MAX_SAFE_INTEGER) - (rankB ?? Number.MAX_SAFE_INTEGER) ||
        a.index - b.index;
    })
    .map(({ item }) => item);
}
