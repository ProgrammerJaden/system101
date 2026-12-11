import { iso } from './shared-utils.js';

export function formatCurrency(amount, currency) {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    maximumFractionDigits: 2
  }).format(amount);
}

export function getFinancePeriods(range, selectedMonth) {
  const [year, month] = selectedMonth.split('-').map(Number);
  if (range === 'yearly') {
    return Array.from({ length: 5 }, (_, index) => {
      const periodYear = year - 4 + index;
      return { label: String(periodYear), start: `${periodYear}-01-01`, end: `${periodYear}-12-31` };
    });
  }
  if (range === 'weekly') {
    const first = new Date(year, month - 1, 1);
    first.setDate(first.getDate() - ((first.getDay() + 6) % 7));
    const last = new Date(year, month, 0);
    const periods = [];
    for (let start = new Date(first); start <= last; start.setDate(start.getDate() + 7)) {
      const end = new Date(start);
      end.setDate(end.getDate() + 6);
      periods.push({ label: start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), start: iso(start), end: iso(end) });
    }
    return periods;
  }
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(year, month - 6 + index, 1);
    const periodYear = date.getFullYear();
    const periodMonth = String(date.getMonth() + 1).padStart(2, '0');
    const finalDay = new Date(periodYear, date.getMonth() + 1, 0).getDate();
    return {
      label: date.toLocaleDateString(undefined, { month: 'short' }),
      start: `${periodYear}-${periodMonth}-01`,
      end: `${periodYear}-${periodMonth}-${String(finalDay).padStart(2, '0')}`
    };
  });
}
