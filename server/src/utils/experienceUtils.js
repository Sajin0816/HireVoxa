/**
 * Experience Level Mapping and Matching Utilities for Hirevoxa Job Marketplace
 */

export const EXPERIENCE_LEVELS = [
  'Entry Level',
  'Junior',
  'Mid Level',
  'Senior',
  'Lead'
];

export const EXPERIENCE_DEFINITIONS = {
  'Entry Level': {
    name: 'Entry Level',
    minExp: 0,
    maxExp: 1,
    regex: /\b(entry|intern|internship|graduate|trainee|apprentice)\b/i
  },
  'Junior': {
    name: 'Junior',
    minExp: 1,
    maxExp: 2,
    regex: /\b(junior|jr)\b/i
  },
  'Mid Level': {
    name: 'Mid Level',
    minExp: 3,
    maxExp: 4,
    regex: /\b(mid|intermediate|mid-level|regular)\b/i
  },
  'Senior': {
    name: 'Senior',
    minExp: 5,
    maxExp: 7,
    regex: /\b(senior|sr)\b/i
  },
  'Lead': {
    name: 'Lead',
    minExp: 8,
    maxExp: 99,
    regex: /\b(lead|principal|staff|architect|director|head|vp)\b/i
  }
};

/**
 * Checks whether a job matches one or more experience levels.
 * Maps seamlessly to actual persisted fields:
 * 1. job.seniority (exact or partial match)
 * 2. job.title (e.g. "Senior Front-End Developer" matches Senior)
 * 3. job.minimumExperience (mapped numeric years)
 *
 * @param {object} job
 * @param {string[]|string|null|undefined} selectedLevels
 * @returns {boolean}
 */
export function matchesExperienceLevel(job, selectedLevels) {
  if (!selectedLevels) return true;

  const levels = (Array.isArray(selectedLevels) ? selectedLevels : selectedLevels.split(','))
    .map(l => l.trim())
    .filter(Boolean);

  if (levels.length === 0) return true;

  const jobSeniority = (job.seniority || '').trim();
  const jobTitle = (job.title || '').trim();
  const jobMinExp = typeof job.minimumExperience === 'number'
    ? job.minimumExperience
    : (parseInt(job.minimumExperience, 10) || 0);

  // Check if job matches ANY of the selected experience levels
  return levels.some(levelName => {
    const def = EXPERIENCE_DEFINITIONS[levelName];
    if (!def) {
      // Fallback: direct string matching on seniority if non-standard level passed
      return jobSeniority.toLowerCase() === levelName.toLowerCase();
    }

    // 1. Direct seniority match
    if (jobSeniority && (jobSeniority.toLowerCase() === def.name.toLowerCase() || def.regex.test(jobSeniority))) {
      return true;
    }

    // 2. Title heuristic (e.g. "Senior Front-End Developer" or "Lead Architect")
    if (jobTitle && def.regex.test(jobTitle)) {
      return true;
    }

    // 3. Numeric minimum experience match
    if (jobMinExp >= def.minExp && jobMinExp <= def.maxExp) {
      return true;
    }

    return false;
  });
}

