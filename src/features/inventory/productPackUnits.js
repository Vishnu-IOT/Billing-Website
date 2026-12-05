export const packQuantityToKilograms = (quantity, unit) =>
  Number(quantity) / (unit === 'GRAM' ? 1000 : 1);

export const convertPackQuantity = (quantity, fromUnit, toUnit) => {
  const kilograms = packQuantityToKilograms(quantity, fromUnit);
  return toUnit === 'GRAM'
    ? Number((kilograms * 1000).toFixed(3))
    : Number(kilograms.toFixed(3));
};
