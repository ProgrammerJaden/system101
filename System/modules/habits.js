import { addDays, addMonthsClamped, iso, localDate } from './shared-utils.js';

export function addHabitInterval(date, interval, unit) {
  if (unit === 'days') return addDays(date, interval);
  if (unit === 'weeks') return addDays(date, interval * 7);
  return addMonthsClamped(date, interval * (unit === 'years' ? 12 : 1));
}

export function getHabitRange(habit, dateKey, fallbackDate) {
  const reference = localDate(dateKey) || localDate(fallbackDate);
  const referenceKey = iso(reference);
  let start;
  let end;

  if (habit.cadence === 'daily') {
    start = new Date(reference);
    end = new Date(reference);
  } else if (habit.cadence === 'weekly') {
    start = addDays(reference, -((reference.getDay() + 6) % 7));
    end = addDays(start, 6);
  } else if (habit.cadence === 'monthly') {
    start = new Date(reference.getFullYear(), reference.getMonth(), 1);
    end = new Date(reference.getFullYear(), reference.getMonth() + 1, 0);
  } else if (habit.cadence === 'yearly') {
    start = new Date(reference.getFullYear(), 0, 1);
    end = new Date(reference.getFullYear(), 11, 31);
  } else {
    const anchor = localDate(habit.startDate) || reference;
    const interval = habit.interval;
    let cycles = 0;
    if (reference >= anchor) {
      if (habit.intervalUnit === 'days' || habit.intervalUnit === 'weeks') {
        const anchorUtc = Date.UTC(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
        const referenceUtc = Date.UTC(reference.getFullYear(), reference.getMonth(), reference.getDate());
        const intervalDays = interval * (habit.intervalUnit === 'weeks' ? 7 : 1);
        cycles = Math.floor((referenceUtc - anchorUtc) / (intervalDays * 86400000));
      } else {
        const monthDifference = (reference.getFullYear() - anchor.getFullYear()) * 12
          + reference.getMonth() - anchor.getMonth();
        const intervalMonths = interval * (habit.intervalUnit === 'years' ? 12 : 1);
        cycles = Math.floor(monthDifference / intervalMonths);
      }
    }
    start = addHabitInterval(anchor, cycles * interval, habit.intervalUnit);
    while (start > reference && cycles > 0) {
      cycles -= 1;
      start = addHabitInterval(anchor, cycles * interval, habit.intervalUnit);
    }
    let next = addHabitInterval(start, interval, habit.intervalUnit);
    while (next <= reference) {
      start = next;
      next = addHabitInterval(start, interval, habit.intervalUnit);
    }
    end = addDays(next, -1);
  }

  const periodStart = iso(start);
  const periodEnd = iso(end);
  if (habit.startDate && habit.startDate > periodStart) start = localDate(habit.startDate);
  if (habit.endDate && habit.endDate < periodEnd) end = localDate(habit.endDate);
  const startKey = iso(start);
  const endKey = iso(end);
  return {
    start,
    end,
    startKey,
    endKey,
    active: startKey <= endKey && referenceKey >= startKey && referenceKey <= endKey
  };
}

export function habitCadenceLabel(habit) {
  if (habit.cadence === 'custom') {
    return `every ${habit.interval} ${habit.intervalUnit.replace(/s$/, habit.interval === 1 ? '' : 's')}`;
  }
  return { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[habit.cadence] || habit.cadence;
}

export function habitTargetLabel(habit) {
  const unit = habit.cadence === 'custom'
    ? `every ${habit.interval} ${habit.intervalUnit.replace(/s$/, habit.interval === 1 ? '' : 's')}`
    : `per ${{ daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[habit.cadence]}`;
  return `${habit.target} ${habit.target === 1 ? 'time' : 'times'} ${unit}`;
}
