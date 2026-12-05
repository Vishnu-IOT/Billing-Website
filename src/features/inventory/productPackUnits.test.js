import {
  convertPackQuantity,
  packQuantityToKilograms,
} from './productPackUnits';

describe('product pack quantity units', () => {
  test('converts grams to kilograms for the inventory API', () => {
    expect(packQuantityToKilograms(250, 'GRAM')).toBe(0.25);
  });

  test('switches between grams and kilograms without changing quantity', () => {
    expect(convertPackQuantity(0.25, 'KG', 'GRAM')).toBe(250);
    expect(convertPackQuantity(250, 'GRAM', 'KG')).toBe(0.25);
  });
});
