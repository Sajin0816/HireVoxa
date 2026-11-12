/**
 * Frontend Salary Utilities for Hirevoxa Job Marketplace
 */

export function parseSalary(budgetRange) {
  if (!budgetRange || typeof budgetRange !== 'string') return null;
  const str = budgetRange.trim();
  if (!str) return null;

  const isHourly = /\/(hr|hour)/i.test(str);
  const isMonthly = /\/(mo|month)/i.test(str);
  const isAnnual = /\/(yr|year|annum)/i.test(str) || /annual/i.test(str);

  let currency = 'USD';
  if (/€|eur/i.test(str)) currency = 'EUR';
  else if (/£|gbp/i.test(str)) currency = 'GBP';
  else if (/r\$|brl/i.test(str)) currency = 'BRL';

  const numberMatches = [...str.matchAll(/(?:[$€£]|USD|EUR|GBP)?\s*([0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)\s*k?\b/gi)];
  if (!numberMatches || numberMatches.length === 0) return null;

  const parsedNumbers = [];
  for (const match of numberMatches) {
    const rawVal = match[1].replace(/,/g, '');
    let val = parseFloat(rawVal);
    if (isNaN(val)) continue;

    const fullMatch = match[0].toLowerCase();
    if (fullMatch.includes('k')) val *= 1000;
    parsedNumbers.push(val);
  }

  if (parsedNumbers.length === 0) return null;

  const min = Math.min(...parsedNumbers);
  const max = Math.max(...parsedNumbers);

  let period = 'month';
  if (isHourly) period = 'hour';
  else if (isMonthly) period = 'month';
  else if (isAnnual) period = 'year';
  else {
    period = min >= 20000 ? 'year' : 'month';
  }

  return { min, max, period, currency };
}

export function formatSalaryBadge(budgetRange) {
  if (!budgetRange) return 'Compensation undisclosed';
  const parsed = parseSalary(budgetRange);
  if (!parsed) return budgetRange;
  return budgetRange;
}

export function formatRelativeTime(dateInput) {
  if (!dateInput) return 'Recently';
  const date = new Date(dateInput);
  if (isNaN(date.getTime())) return 'Recently';
  const diffMs = Date.now() - date.getTime();
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffHours / 24);

  if (diffHours < 1) return 'Just now';
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`;
  return `${Math.floor(diffDays / 30)}mo ago`;
}
