import {
  calculatePackSellingPrice,
  convertPackQuantity,
  isGramPackUnit,
  packQuantityToKilograms,
} from './productPackUnits';

describe('product pack quantity units', () => {
  test('converts grams to kilograms for the inventory API', () => {
    expect(packQuantityToKilograms(250, 'GRAM')).toBe(0.25);
    expect(packQuantityToKilograms(250, 'G')).toBe(0.25);
  });

  test('switches between grams and kilograms without changing quantity', () => {
    expect(convertPackQuantity(0.25, 'KG', 'GRAM')).toBe(250);
    expect(convertPackQuantity(250, 'GRAM', 'KG')).toBe(0.25);
    expect(convertPackQuantity(0.25, 'KG', 'G')).toBe(250);
  });

  test('recognizes the supported gram unit codes', () => {
    expect(isGramPackUnit('GRAM')).toBe(true);
    expect(isGramPackUnit('G')).toBe(true);
    expect(isGramPackUnit('KG')).toBe(false);
  });

  test('prices a linked pack proportionally from the bulk price per kilogram', () => {
    expect(calculatePackSellingPrice(100, 0.25)).toBe(25);
    expect(calculatePackSellingPrice(100, 0.333)).toBe(33.3);
  });

  test('rejects missing or invalid bulk price and pack size', () => {
    expect(calculatePackSellingPrice(undefined, 0.25)).toBeNull();
    expect(calculatePackSellingPrice(100, 0)).toBeNull();
    expect(calculatePackSellingPrice(-1, 0.25)).toBeNull();
  });
});
