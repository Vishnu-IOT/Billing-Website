import {
  formatDateForInput,
  formatTime12Hour,
  parseDateFromInput,
  todayISO,
} from './date';

describe('DD/MM/YYYY date inputs', () => {
  test('formats the local calendar day without shifting it to the previous UTC date', () => {
    const localDate = {
      getFullYear: () => 2026,
      getMonth: () => 10,
      getDate: () => 1,
      toISOString: () => '2026-10-31T18:30:00.000Z',
    };

    expect(todayISO(localDate)).toBe('2026-11-01');
  });

  test('formats API date values for display', () => {
    expect(formatDateForInput('2026-11-12')).toBe('12/11/2026');
    expect(formatDateForInput('2026-11-12T08:30:00.000Z')).toBe('12/11/2026');
  });

  test('parses valid DD/MM/YYYY values to ISO dates', () => {
    expect(parseDateFromInput('12/11/2026')).toBe('2026-11-12');
    expect(parseDateFromInput('1/2/2026')).toBe('2026-02-01');
    expect(parseDateFromInput('2026-11-12')).toBe('2026-11-12');
  });

  test('rejects invalid and ambiguous date values', () => {
    expect(parseDateFromInput('31/02/2026')).toBeNull();
    expect(parseDateFromInput('12/13/2026')).toBeNull();
    expect(parseDateFromInput('12/11/26')).toBeNull();
    expect(parseDateFromInput('')).toBe('');
  });
});

describe('12-hour invoice time formatting', () => {
  test('formats local times consistently with uppercase AM/PM', () => {
    expect(formatTime12Hour(new Date(2026, 2, 20, 9, 5))).toBe('09:05 AM');
    expect(formatTime12Hour(new Date(2026, 2, 20, 12, 0))).toBe('12:00 PM');
    expect(formatTime12Hour(new Date(2026, 2, 20, 0, 7))).toBe('12:07 AM');
    expect(formatTime12Hour(new Date(2026, 2, 20, 15, 45))).toBe('03:45 PM');
  });

  test('does not use the current time for missing or invalid values', () => {
    expect(formatTime12Hour(null)).toBe('—');
    expect(formatTime12Hour('')).toBe('—');
    expect(formatTime12Hour('not-a-date')).toBe('—');
    expect(formatTime12Hour(new Date(Number.NaN))).toBe('—');
  });

  test('keeps a historical timestamp stable regardless of current time', () => {
    const historicalTime = new Date(2020, 0, 2, 8, 30);
    jest.useFakeTimers().setSystemTime(new Date(2026, 10, 1, 23, 59));
    try {
      expect(formatTime12Hour(historicalTime)).toBe('08:30 AM');
    } finally {
      jest.useRealTimers();
    }
  });
});
