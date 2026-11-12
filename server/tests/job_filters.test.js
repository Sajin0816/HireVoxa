import test, { describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { inMemoryStore } from '../src/services/inMemoryStore.js';
import { parseSalary, matchesSalaryRange, compareSalary } from '../src/utils/salaryUtils.js';
import { matchesExperienceLevel } from '../src/utils/experienceUtils.js';

describe('Hirevoxa Advanced Job Search Filters & Sorting Suite', () => {
  beforeEach(() => {
    // Reset in-memory store with deterministic test jobs
    inMemoryStore.jobs = [
      {
        _id: 'job-filter-1',
        title: 'Senior React Engineer',
        description: 'Lead modern UI development in React and TypeScript.',
        department: 'Product Engineering',
        companyId: 'comp-1',
        workArrangement: 'Remote',
        locationRequirement: 'Remote (Latin America)',
        seniority: 'Senior',
        minimumExperience: 5,
        budgetRange: '$5,000 - $6,500/mo',
        minSalary: 5000,
        maxSalary: 6500,
        status: 'Open',
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 12), // 12 hours ago (within 24h)
        requiredSkills: ['React', 'TypeScript', 'Tailwind']
      },
      {
        _id: 'job-filter-2',
        title: 'Mid Full-Stack Node Developer',
        description: 'Build microservices and customer portals with Node and React.',
        department: 'Platform',
        companyId: 'comp-1',
        workArrangement: 'Hybrid',
        locationRequirement: 'Hybrid (Buenos Aires, Argentina)',
        seniority: 'Mid Level',
        minimumExperience: 3,
        budgetRange: '$3,500 - $4,500/mo',
        minSalary: 3500,
        maxSalary: 4500,
        status: 'Open',
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 48), // 2 days ago (within 3d, 7d)
        requiredSkills: ['Node.js', 'Express', 'MongoDB']
      },
      {
        _id: 'job-filter-3',
        title: 'Junior QA Automation Engineer',
        description: 'Automated testing and QA pipelines.',
        department: 'Quality Assurance',
        companyId: 'comp-2',
        workArrangement: 'On-site',
        locationRequirement: 'On-site (São Paulo, Brazil)',
        seniority: 'Junior',
        minimumExperience: 2,
        budgetRange: '$2,000 - $3,000/mo',
        minSalary: 2000,
        maxSalary: 3000,
        status: 'Open',
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 5), // 5 days ago (within 7d, 30d)
        requiredSkills: ['Playwright', 'Jest', 'JavaScript']
      },
      {
        _id: 'job-filter-4',
        title: 'Lead Cloud Architect',
        description: 'Architect multi-region Kubernetes cloud infrastructure.',
        department: 'Infrastructure',
        companyId: 'comp-2',
        workArrangement: 'Remote',
        locationRequirement: 'Remote (Worldwide)',
        seniority: 'Lead',
        minimumExperience: 8,
        budgetRange: '$8,000 - $10,000/mo',
        minSalary: 8000,
        maxSalary: 10000,
        status: 'Open',
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 20), // 20 days ago (within 30d)
        requiredSkills: ['Kubernetes', 'AWS', 'Terraform']
      },
      {
        _id: 'job-filter-5',
        title: 'Entry Level Support Developer',
        description: 'Entry level software maintenance and bug triage.',
        department: 'Support',
        companyId: 'comp-1',
        workArrangement: 'Remote',
        locationRequirement: 'Remote (Latin America)',
        seniority: 'Entry Level',
        minimumExperience: 0,
        budgetRange: 'Competitive', // Missing numeric salary
        minSalary: null,
        maxSalary: null,
        status: 'Open',
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 60), // 60 days ago
        requiredSkills: ['HTML', 'CSS', 'JavaScript']
      }
    ];
  });

  test('1. Work Mode Filter: filters Remote, Hybrid, and On-site correctly', async () => {
    const remoteJobs = await inMemoryStore.findJobs({ workMode: 'Remote' });
    assert.equal(remoteJobs.length, 3);
    assert.ok(remoteJobs.every(j => j.workArrangement === 'Remote'));

    const hybridJobs = await inMemoryStore.findJobs({ workMode: 'Hybrid' });
    assert.equal(hybridJobs.length, 1);
    assert.equal(hybridJobs[0]._id, 'job-filter-2');

    const onSiteJobs = await inMemoryStore.findJobs({ workMode: 'On-site' });
    assert.equal(onSiteJobs.length, 1);
    assert.equal(onSiteJobs[0]._id, 'job-filter-3');
  });

  test('2. Work Mode Multi-Selection: filters multiple selected modes (e.g. Remote + Hybrid)', async () => {
    const multiJobs = await inMemoryStore.findJobs({ workMode: 'Remote,Hybrid' });
    assert.equal(multiJobs.length, 4); // 3 Remote + 1 Hybrid
    assert.ok(multiJobs.every(j => j.workArrangement === 'Remote' || j.workArrangement === 'Hybrid'));
  });

  test('3. Freshness Filter: filters 24h, 3d, 7d, 30d using actual createdAt', async () => {
    const jobs24h = await inMemoryStore.findJobs({ freshness: '24h' });
    assert.equal(jobs24h.length, 1);
    assert.equal(jobs24h[0]._id, 'job-filter-1');

    const jobs3d = await inMemoryStore.findJobs({ freshness: '3d' });
    assert.equal(jobs3d.length, 2); // job-filter-1 (12h) + job-filter-2 (48h)

    const jobs7d = await inMemoryStore.findJobs({ freshness: '7d' });
    assert.equal(jobs7d.length, 3); // 12h, 48h, 5d

    const jobs30d = await inMemoryStore.findJobs({ freshness: '30d' });
    assert.equal(jobs30d.length, 4); // excludes job-filter-5 (60d)
  });

  test('4. Salary Range Filter: numeric min and max filtering works correctly', async () => {
    // Looking for roles with at least $6,000/mo
    const min6k = await inMemoryStore.findJobs({ minSalary: 6000 });
    assert.equal(min6k.length, 2); // job-1 ($5k-$6.5k), job-4 ($8k-$10k)

    // Looking for roles paying between $3,200 and $5,000/mo
    const range3to5 = await inMemoryStore.findJobs({ minSalary: 3200, maxSalary: 5000 });
    assert.equal(range3to5.length, 2); // job-1 ($5k-$6.5k overlaps at $5k), job-2 ($3.5k-$4.5k)

    // Missing salary (job-filter-5 "Competitive") is NOT treated as 0
    // If filtering maxSalary: 2500, job-filter-5 should NOT appear as $0
    const under2500 = await inMemoryStore.findJobs({ maxSalary: 2500 });
    assert.equal(under2500.length, 1); // Only job-filter-3 ($2k-$3k) matches
    assert.equal(under2500[0]._id, 'job-filter-3');
  });

  test('5. Experience Level Filter: maps Entry Level, Junior, Mid Level, Senior, Lead', async () => {
    const seniorJobs = await inMemoryStore.findJobs({ experienceLevel: 'Senior' });
    assert.equal(seniorJobs.length, 1);
    assert.equal(seniorJobs[0]._id, 'job-filter-1');

    const midJobs = await inMemoryStore.findJobs({ experienceLevel: 'Mid Level' });
    assert.equal(midJobs.length, 1);
    assert.equal(midJobs[0]._id, 'job-filter-2');

    const juniorJobs = await inMemoryStore.findJobs({ experienceLevel: 'Junior' });
    assert.equal(juniorJobs.length, 1);
    assert.equal(juniorJobs[0]._id, 'job-filter-3');

    const leadJobs = await inMemoryStore.findJobs({ experienceLevel: 'Lead' });
    assert.equal(leadJobs.length, 1);
    assert.equal(leadJobs[0]._id, 'job-filter-4');

    const entryJobs = await inMemoryStore.findJobs({ experienceLevel: 'Entry Level' });
    assert.equal(entryJobs.length, 1);
    assert.equal(entryJobs[0]._id, 'job-filter-5');
  });

  test('6. Experience Level Multi-Selection: Senior + Lead', async () => {
    const seniorOrLead = await inMemoryStore.findJobs({ experienceLevel: 'Senior,Lead' });
    assert.equal(seniorOrLead.length, 2);
    const ids = seniorOrLead.map(j => j._id);
    assert.ok(ids.includes('job-filter-1'));
    assert.ok(ids.includes('job-filter-4'));
  });

  test('7. Location Filter: matches sensible country/city/remote locations', async () => {
    const argentinaJobs = await inMemoryStore.findJobs({ location: 'Argentina' });
    assert.equal(argentinaJobs.length, 1);
    assert.equal(argentinaJobs[0]._id, 'job-filter-2');

    const brazilJobs = await inMemoryStore.findJobs({ location: 'Brazil' });
    assert.equal(brazilJobs.length, 1);
    assert.equal(brazilJobs[0]._id, 'job-filter-3');

    const remoteJobs = await inMemoryStore.findJobs({ location: 'Remote' });
    assert.equal(remoteJobs.length, 3); // job-1, job-4, job-5
  });

  test('8. Multi-Filter Combination: Remote + Salary + Freshness + Location (AND logic)', async () => {
    const combined = await inMemoryStore.findJobs({
      workMode: 'Remote',
      freshness: '7d',
      minSalary: 4500,
      location: 'Latin America'
    });
    // Only job-filter-1 matches: Remote, 12h (<= 7d), max $6.5k (>= 4.5k), Latin America
    assert.equal(combined.length, 1);
    assert.equal(combined[0]._id, 'job-filter-1');
  });

  test('9. Sort: Newest first vs Oldest first', async () => {
    const newest = await inMemoryStore.findJobs({ sort: 'newest' });
    assert.equal(newest[0]._id, 'job-filter-1'); // 12h ago
    assert.equal(newest[newest.length - 1]._id, 'job-filter-5'); // 60d ago

    const oldest = await inMemoryStore.findJobs({ sort: 'oldest' });
    assert.equal(oldest[0]._id, 'job-filter-5'); // 60d ago
    assert.equal(oldest[oldest.length - 1]._id, 'job-filter-1'); // 12h ago
  });

  test('10. Sort: Salary High to Low and Low to High (Missing salary placed at END)', async () => {
    // Salary Descending: $8k-$10k, $5k-$6.5k, $3.5k-$4.5k, $2k-$3k, then Competitive (missing) at the END
    const salaryDesc = await inMemoryStore.findJobs({ sort: 'salary_desc' });
    assert.equal(salaryDesc[0]._id, 'job-filter-4'); // $10k max
    assert.equal(salaryDesc[1]._id, 'job-filter-1'); // $6.5k max
    assert.equal(salaryDesc[2]._id, 'job-filter-2'); // $4.5k max
    assert.equal(salaryDesc[3]._id, 'job-filter-3'); // $3k max
    assert.equal(salaryDesc[4]._id, 'job-filter-5'); // Missing salary at the end!

    // Salary Ascending: $2k-$3k, $3.5k-$4.5k, $5k-$6.5k, $8k-$10k, then Competitive (missing) at the END!
    const salaryAsc = await inMemoryStore.findJobs({ sort: 'salary_asc' });
    assert.equal(salaryAsc[0]._id, 'job-filter-3'); // $2k min
    assert.equal(salaryAsc[1]._id, 'job-filter-2'); // $3.5k min
    assert.equal(salaryAsc[2]._id, 'job-filter-1'); // $5k min
    assert.equal(salaryAsc[3]._id, 'job-filter-4'); // $8k min
    assert.equal(salaryAsc[4]._id, 'job-filter-5'); // Missing salary at the end (NOT treated as 0)!
  });

  test('11. Relevance Sorting with search query', async () => {
    const res = await inMemoryStore.findJobs({ search: 'React', sort: 'relevance' });
    assert.ok(res.length >= 2);
    // Title match "Senior React Engineer" should rank before description match
    assert.equal(res[0]._id, 'job-filter-1');
  });

  test('12. No matching results: returns empty array safely', async () => {
    const noMatch = await inMemoryStore.findJobs({ search: 'NonExistentSkill12345' });
    assert.equal(noMatch.length, 0);
  });
});
