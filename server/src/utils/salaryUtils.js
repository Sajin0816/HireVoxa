/**
 * Salary and Compensation Parsing Utilities for Hirevoxa Job Marketplace
 */

/**
 * Parses numeric salary amounts from a budgetRange string.
 * Handles formats:
 * - "$4,000 - $5,500/mo" -> { min: 4000, max: 5500, period: 'month', currency: 'USD' }
 * - "$80,000 - $120,000/yr" -> { min: 80000, max: 120000, period: 'year', currency: 'USD' }
 * - "$60k - $90k" -> { min: 60000, max: 90000, period: 'year', currency: 'USD' }
 * - "$4k - $6k/mo" -> { min: 4000, max: 6000, period: 'month', currency: 'USD' }
 * - "$5,000/mo" -> { min: 5000, max: 5000, period: 'month', currency: 'USD' }
 * - "Competitive" / null / "" -> null (indicates missing / unstated salary)
 *
 * @param {string|null|undefined} budgetRange
 * @returns {{ min: number, max: number, period: 'month'|'year'|'hour', currency: string, normalizedMonthlyMin: number, normalizedMonthlyMax: number } | null}
 */
export function parseSalary(budgetRange) {
  if (!budgetRange || typeof budgetRange !== 'string') return null;
  const str = budgetRange.trim();
  if (!str) return null;

  // Determine period (default to month if '/mo' or '/month', otherwise year if annual/yr or numbers >= 20000)
  const isHourly = /\/(hr|hour)/i.test(str);
  const isMonthly = /\/(mo|month)/i.test(str);
  const isAnnual = /\/(yr|year|annum)/i.test(str) || /annual/i.test(str);

  // Extract currency
  let currency = 'USD';
  if (/€|eur/i.test(str)) currency = 'EUR';
  else if (/£|gbp/i.test(str)) currency = 'GBP';
  else if (/r\$|brl/i.test(str)) currency = 'BRL';

  // Extract numbers
  // Matches "$4,000", "4000", "4k", "5.5k"
  const numberMatches = [...str.matchAll(/(?:[$€£]|USD|EUR|GBP)?\s*([0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)\s*k?\b/gi)];
  if (!numberMatches || numberMatches.length === 0) return null;

  const parsedNumbers = [];
  for (const match of numberMatches) {
    const rawVal = match[1].replace(/,/g, '');
    let val = parseFloat(rawVal);
    if (isNaN(val)) continue;

    // Check if followed by 'k'
    const fullMatch = match[0].toLowerCase();
    if (fullMatch.includes('k')) {
      val *= 1000;
    }
    parsedNumbers.push(val);
  }

  if (parsedNumbers.length === 0) return null;

  let min = Math.min(...parsedNumbers);
  let max = Math.max(...parsedNumbers);

  // Determine period
  let period = 'month';
  if (isHourly) {
    period = 'hour';
  } else if (isMonthly) {
    period = 'month';
  } else if (isAnnual) {
    period = 'year';
  } else {
    // If not explicitly stated, infer based on magnitude
    // Typical tech salaries: monthly is < $18,000, annual is >= $20,000
    if (min >= 20000) {
      period = 'year';
    } else {
      period = 'month';
    }
  }

  // Calculate normalized monthly min and max for uniform cross-period comparisons
  let normalizedMonthlyMin = min;
  let normalizedMonthlyMax = max;
  if (period === 'year') {
    normalizedMonthlyMin = Math.round(min / 12);
    normalizedMonthlyMax = Math.round(max / 12);
  } else if (period === 'hour') {
    normalizedMonthlyMin = Math.round(min * 160);
    normalizedMonthlyMax = Math.round(max * 160);
  }

  return {
    min,
    max,
    period,
    currency,
    normalizedMonthlyMin,
    normalizedMonthlyMax
  };
}

/**
 * Checks whether a job matches the candidate's minSalary and maxSalary filters.
 * Supports jobs with missing salary information without treating them as zero.
 *
 * @param {object} job
 * @param {number|null|undefined} minFilter
 * @param {number|null|undefined} maxFilter
 * @returns {boolean}
 */
export function matchesSalaryRange(job, minFilter, maxFilter) {
  const hasMin = minFilter !== undefined && minFilter !== null && minFilter !== '' && !isNaN(Number(minFilter));
  const hasMax = maxFilter !== undefined && maxFilter !== null && maxFilter !== '' && !isNaN(Number(maxFilter));

  // If no salary filter is active, any job matches (including jobs with missing salary)
  if (!hasMin && !hasMax) return true;

  const minVal = hasMin ? Number(minFilter) : null;
  const maxVal = hasMax ? Number(maxFilter) : null;

  // Resolve job salary (either already parsed on document or parse from budgetRange)
  let parsed = null;
  if (job.minSalary != null && job.maxSalary != null) {
    const period = job.salaryPeriod || (job.minSalary >= 20000 ? 'year' : 'month');
    const normMin = period === 'year' ? Math.round(job.minSalary / 12) : job.minSalary;
    const normMax = period === 'year' ? Math.round(job.maxSalary / 12) : job.maxSalary;
    parsed = {
      min: job.minSalary,
      max: job.maxSalary,
      period,
      normalizedMonthlyMin: normMin,
      normalizedMonthlyMax: normMax
    };
  } else {
    parsed = parseSalary(job.budgetRange);
  }

  // If salary is missing/unstated on the job, it does NOT meet an active numeric filter
  // Crucially: missing salary is NEVER treated as 0
  if (!parsed) return false;

  // Standardize filter values for comparison:
  // If filter is >= 20000, assume candidate specified annual USD; otherwise monthly USD.
  const filterIsAnnual = (minVal && minVal >= 20000) || (maxVal && maxVal >= 20000);
  const jobMin = filterIsAnnual
    ? (parsed.period === 'year' ? parsed.min : parsed.min * 12)
    : parsed.normalizedMonthlyMin;
  const jobMax = filterIsAnnual
    ? (parsed.period === 'year' ? parsed.max : parsed.max * 12)
    : parsed.normalizedMonthlyMax;

  // Candidate wants minimum $X -> job must reach at least $X (jobMax >= minVal)
  if (minVal !== null && jobMax < minVal) {
    return false;
  }

  // Candidate wants maximum $Y -> job starting pay must be within budget (jobMin <= maxVal)
  if (maxVal !== null && jobMin > maxVal) {
    return false;
  }

  return true;
}

/**
 * Stable salary comparator for sorting.
 * Missing/unstated salary values are CONSISTENTLY placed at the end of results,
 * regardless of ascending or descending order.
 *
 * @param {object} jobA
 * @param {object} jobB
 * @param {'asc'|'desc'} direction
 * @returns {number}
 */
export function compareSalary(jobA, jobB, direction = 'desc') {
  const parsedA = (jobA.minSalary != null)
    ? { normalizedMonthlyMin: jobA.minSalary >= 20000 ? Math.round(jobA.minSalary / 12) : jobA.minSalary,
        normalizedMonthlyMax: jobA.maxSalary >= 20000 ? Math.round(jobA.maxSalary / 12) : jobA.maxSalary }
    : parseSalary(jobA.budgetRange);

  const parsedB = (jobB.minSalary != null)
    ? { normalizedMonthlyMin: jobB.minSalary >= 20000 ? Math.round(jobB.minSalary / 12) : jobB.minSalary,
        normalizedMonthlyMax: jobB.maxSalary >= 20000 ? Math.round(jobB.maxSalary / 12) : jobB.maxSalary }
    : parseSalary(jobB.budgetRange);

  const valA = parsedA ? (direction === 'desc' ? parsedA.normalizedMonthlyMax : parsedA.normalizedMonthlyMin) : null;
  const valB = parsedB ? (direction === 'desc' ? parsedB.normalizedMonthlyMax : parsedB.normalizedMonthlyMin) : null;

  // Both missing salary -> stable secondary sort by creation date
  if (valA === null && valB === null) {
    return new Date(jobB.createdAt || 0) - new Date(jobA.createdAt || 0);
  }
  // Missing salary always pushed to end
  if (valA === null) return 1;
  if (valB === null) return -1;

  if (direction === 'desc') {
    return valB - valA;
  }
  return valA - valB;
}
