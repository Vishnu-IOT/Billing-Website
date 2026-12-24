export const isGramPackUnit = (unit) => unit === 'GRAM' || unit === 'G';

export const packQuantityToKilograms = (quantity, unit) =>
  Number(quantity) / (isGramPackUnit(unit) ? 1000 : 1);

export const convertPackQuantity = (quantity, fromUnit, toUnit) => {
  const kilograms = packQuantityToKilograms(quantity, fromUnit);
  return isGramPackUnit(toUnit)
    ? Number((kilograms * 1000).toFixed(3))
    : Number(kilograms.toFixed(3));
};

export const calculatePackSellingPrice = (pricePerKilogram, packSizeKilograms) => {
  if (
    pricePerKilogram === null ||
    pricePerKilogram === undefined ||
    pricePerKilogram === '' ||
    packSizeKilograms === null ||
    packSizeKilograms === undefined ||
    packSizeKilograms === ''
  ) {
    return null;
  }

  const price = Number(pricePerKilogram);
  const packSize = Number(packSizeKilograms);
  if (!Number.isFinite(price) || price < 0 || !Number.isFinite(packSize) || packSize <= 0) {
    return null;
  }

  return Number((price * packSize).toFixed(2));
};
