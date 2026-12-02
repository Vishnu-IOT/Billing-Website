import {
  reconcileCartDisplayOrder,
  recordAddedCartLines,
  sortCartItemsForDisplay,
} from './posCartDisplay';

const line = (cartLineId) => ({ cartLineId });

test('preserves existing order and places only newly added cart lines first', () => {
  const existing = [line('dove'), line('lux'), line('rice')];
  const afterAdd = [...existing, line('surf')];
  const order = recordAddedCartLines(
    ['dove', 'lux', 'rice'],
    existing,
    afterAdd,
  );

  expect(order).toEqual(['surf', 'dove', 'lux', 'rice']);
  expect(sortCartItemsForDisplay(afterAdd, order)).toEqual([
    line('surf'),
    ...existing,
  ]);
});

test('does not move an existing line when its quantity changes', () => {
  const items = [line('dove'), line('lux')];
  expect(
    recordAddedCartLines(['dove', 'lux'], items, items),
  ).toEqual(['dove', 'lux']);
});

test('restored cart lines retain their stored order and removed lines are dropped', () => {
  expect(reconcileCartDisplayOrder(null, [line('rice'), line('lux')])).toEqual([
    'rice',
    'lux',
  ]);
  expect(reconcileCartDisplayOrder(['surf', 'dove', 'lux'], [line('dove'), line('lux')]))
    .toEqual(['dove', 'lux']);
});

test('rapidly added lines appear newest first without changing cart storage order', () => {
  const before = [line('dove')];
  const after = [...before, line('lux'), line('rice')];
  expect(recordAddedCartLines(['dove'], before, after)).toEqual([
    'rice',
    'lux',
    'dove',
  ]);
  expect(after.map(({ cartLineId }) => cartLineId)).toEqual([
    'dove',
    'lux',
    'rice',
  ]);
});
