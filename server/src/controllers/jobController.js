import { getDbMode } from '../config/db.js';
import { Job } from '../models/Job.js';
import { inMemoryStore } from '../services/inMemoryStore.js';
import { safeRegex } from '../utils/securityUtils.js';
import { parseSalary, matchesSalaryRange, compareSalary } from '../utils/salaryUtils.js';
import { matchesExperienceLevel, EXPERIENCE_DEFINITIONS } from '../utils/experienceUtils.js';

export async function getAllJobs(req, res, next) {
  try {
    const {
      status,
      employmentType,
      search,
      public: isPublic,
      skill,
      seniority,
      timezone,
      location,
      minExperience,
      workMode,
      freshness,
      minSalary,
      maxSalary,
      experienceLevel,
      sort
    } = req.query;
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '20', 10) || 20));
    const mode = getDbMode();
    const isCompanyUser = req.user && (req.user.role === 'company' || req.user.role === 'admin');
    const tenantCompanyId = isCompanyUser ? (req.user.companyId || req.user.id) : null;

    if (mode === 'in-memory-demo') {
      const filter = {
        status: isCompanyUser && !isPublic ? status : undefined,
        employmentType,
        search,
        skill,
        seniority,
        timezone,
        location,
        minExperience,
        workMode,
        freshness,
        minSalary,
        maxSalary,
        experienceLevel,
        sort
      };
      if (tenantCompanyId && !isPublic) {
        // Company workspace: return strictly this company's jobs
        filter.companyId = tenantCompanyId;
      } else {
        // Public marketplace view: only return Open jobs
        filter.onlyPublicOpen = true;
      }
      const jobs = await inMemoryStore.findJobs(filter);
      const total = jobs.length;
      const pagedJobs = jobs.slice((page - 1) * limit, page * limit);
      return res.json({
        success: true,
        count: pagedJobs.length,
        total,
        pagination: { page, limit, pages: Math.ceil(total / limit) },
        mode,
        data: pagedJobs
      });
    }

    // MongoDB mode
    const query = {};
    if (tenantCompanyId && !isPublic) {
      query.companyId = tenantCompanyId;
    } else {
      query.status = 'Open';
    }

    if (status && (tenantCompanyId && !isPublic)) query.status = status;
    if (employmentType) query.employmentType = employmentType;
    if (skill) {
      const reg = safeRegex(skill);
      if (reg) query.requiredSkills = reg;
    }
    if (seniority) query.seniority = seniority;
    if (timezone) {
      const reg = safeRegex(timezone);
      if (reg) query.$or = [{ timezone: reg }, { timeZoneOverlapRequirements: reg }];
    }

    // Work Mode Filter (Remote, Hybrid, On-site) - supports multi-selection
    if (workMode) {
      const modes = (Array.isArray(workMode) ? workMode : workMode.split(','))
        .map(m => m.trim())
        .filter(Boolean);
      if (modes.length > 0) {
        const modeConditions = modes.map(m => ({ workArrangement: safeRegex(`^${m}$`) }));
        // If 'remote' is selected, also match legacy records defaulting to remote
        if (modes.some(m => /^remote$/i.test(m))) {
          modeConditions.push({ workArrangement: { $in: [null, ''] } });
          modeConditions.push({ locationRequirement: safeRegex('remote') });
        }
        query.$and = query.$and || [];
        query.$and.push({ $or: modeConditions });
      }
    }

    // Job Freshness Filter (24h, 3d, 7d, 30d) based on actual publication timestamp
    if (freshness && freshness !== 'any') {
      const now = Date.now();
      let durationMs = null;
      if (freshness === '24h' || freshness === '1d' || freshness === '1') durationMs = 24 * 60 * 60 * 1000;
      else if (freshness === '3d' || freshness === '3') durationMs = 3 * 24 * 60 * 60 * 1000;
      else if (freshness === '7d' || freshness === '7') durationMs = 7 * 24 * 60 * 60 * 1000;
      else if (freshness === '30d' || freshness === '30') durationMs = 30 * 24 * 60 * 60 * 1000;

      if (durationMs) {
        query.createdAt = { $gte: new Date(now - durationMs) };
      }
    }

    // Location Filter (country, city, region, remote eligibility)
    if (location) {
      const locQ = location.trim();
      const reg = safeRegex(locQ);
      if (reg) {
        query.$and = query.$and || [];
        if (/^remote$/i.test(locQ)) {
          query.$and.push({
            $or: [
              { locationRequirement: safeRegex('remote') },
              { workArrangement: safeRegex('^remote$') }
            ]
          });
        } else {
          query.$and.push({
            $or: [
              { locationRequirement: reg },
              { timezone: reg },
              { timeZoneOverlapRequirements: reg },
              { department: reg }
            ]
          });
        }
      }
    }

    // Experience Level Filter (Entry Level, Junior, Mid Level, Senior, Lead)
    if (experienceLevel) {
      const levels = (Array.isArray(experienceLevel) ? experienceLevel : experienceLevel.split(','))
        .map(l => l.trim())
        .filter(Boolean);
      if (levels.length > 0) {
        const expConditions = [];
        for (const lvl of levels) {
          const def = EXPERIENCE_DEFINITIONS[lvl];
          if (def) {
            expConditions.push({ seniority: def.regex });
            expConditions.push({ title: def.regex });
            expConditions.push({ minimumExperience: { $gte: def.minExp, $lte: def.maxExp } });
          } else {
            expConditions.push({ seniority: safeRegex(lvl) });
          }
        }
        if (expConditions.length > 0) {
          query.$and = query.$and || [];
          query.$and.push({ $or: expConditions });
        }
      }
    }

    if (minExperience !== undefined && minExperience !== '') {
      query.minimumExperience = { $gte: Number(minExperience) || 0 };
    }

    // Keyword Search
    if (search) {
      const reg = safeRegex(search);
      if (reg) {
        query.$and = query.$and || [];
        query.$and.push({
          $or: [{ title: reg }, { description: reg }, { requiredSkills: reg }, { department: reg }]
        });
      }
    }

    let allJobs = await Job.find(query);

    // Filter by Salary Range (minimum salary, maximum salary)
    if (minSalary !== undefined || maxSalary !== undefined) {
      allJobs = allJobs.filter(j => matchesSalaryRange(j, minSalary, maxSalary));
    }

    // Sort order
    const sortOrder = sort || 'newest';
    if (sortOrder === 'oldest') {
      allJobs.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    } else if (sortOrder === 'salary_desc') {
      allJobs.sort((a, b) => compareSalary(a, b, 'desc'));
    } else if (sortOrder === 'salary_asc') {
      allJobs.sort((a, b) => compareSalary(a, b, 'asc'));
    } else if (sortOrder === 'relevance' && search) {
      const q = search.toLowerCase();
      allJobs.sort((a, b) => {
        const scoreA = (a.title.toLowerCase().includes(q) ? 10 : 0) +
          ((a.requiredSkills || []).some(s => s.toLowerCase().includes(q)) ? 5 : 0) +
          (a.description.toLowerCase().includes(q) ? 2 : 0);
        const scoreB = (b.title.toLowerCase().includes(q) ? 10 : 0) +
          ((b.requiredSkills || []).some(s => s.toLowerCase().includes(q)) ? 5 : 0) +
          (b.description.toLowerCase().includes(q) ? 2 : 0);
        if (scoreB !== scoreA) return scoreB - scoreA;
        return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      });
    } else {
      // Default 'newest'
      allJobs.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    }

    const total = allJobs.length;
    const jobs = allJobs.slice((page - 1) * limit, page * limit);

    res.json({
      success: true,
      count: jobs.length,
      total,
      pagination: { page, limit, pages: Math.ceil(total / limit) },
      mode,
      data: jobs
    });
  } catch (error) {
    next(error);
  }
}

export async function getJobById(req, res, next) {
  try {
    const { id } = req.params;
    const mode = getDbMode();

    let job = null;
    if (mode === 'in-memory-demo') {
      job = await inMemoryStore.findJobById(id);
    } else {
      job = await Job.findById(id);
    }

    if (!job) {
      return res.status(404).json({
        success: false,
        error: `Job not found with id: ${id}`
      });
    }

    // Candidate and logged-out users can only view published jobs.
    const isCompanyUser = req.user && (req.user.role === 'company' || req.user.role === 'admin');
    if (!isCompanyUser && job.status !== 'Open') {
      return res.status(404).json({ success: false, error: 'Job not found.' });
    }

    // Cross-company access validation:
    // A company cannot access another company's private (non-Open) job
    const isCompany = req.user && req.user.role === 'company';
    const tenantCompanyId = isCompany ? (req.user.companyId || req.user.id) : null;

    if (tenantCompanyId && job.companyId && job.companyId !== tenantCompanyId && job.status !== 'Open') {
      return res.status(403).json({
        success: false,
        error: 'Access denied: You do not have permission to view another organization\'s private requisition.'
      });
    }

    res.json({
      success: true,
      mode,
      data: job
    });
  } catch (error) {
    next(error);
  }
}

export async function createJob(req, res, next) {
  try {
    const {
      title,
      description,
      department,
      requiredSkills,
      minimumExperience,
      employmentType,
      budgetRange,
      timeZoneOverlapRequirements,
      locationRequirement,
      seniority,
      workArrangement,
      timezone,
      status
    } = req.body;

    if (!title || !description || !budgetRange || !timeZoneOverlapRequirements) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: title, description, budgetRange, timeZoneOverlapRequirements'
      });
    }

    const effectiveCompanyId = req.user?.companyId || req.user?.id;
    const skillsArray = Array.isArray(requiredSkills)
      ? requiredSkills
      : typeof requiredSkills === 'string'
      ? requiredSkills.split(',').map(s => s.trim()).filter(Boolean)
      : [];

    const parsed = parseSalary(budgetRange);
    const jobPayload = {
      title: title.trim(),
      description: description.trim(),
      department: department?.trim() || 'Engineering',
      requiredSkills: skillsArray,
      minimumExperience: Number(minimumExperience) || 3,
      employmentType: employmentType || 'Full-Time',
      budgetRange: budgetRange.trim(),
      minSalary: parsed?.min ?? null,
      maxSalary: parsed?.max ?? null,
      salaryCurrency: parsed?.currency || 'USD',
      salaryPeriod: parsed?.period || 'month',
      timeZoneOverlapRequirements: timeZoneOverlapRequirements.trim(),
      locationRequirement: locationRequirement || 'Remote (Latin America)',
      seniority: seniority?.trim() || '',
      workArrangement: workArrangement?.trim() || 'Remote',
      timezone: timezone?.trim() || '',
      status: status || 'Open',
      companyId: effectiveCompanyId,
      postedBy: req.user?.id
    };

    const mode = getDbMode();
    let created = null;

    if (mode === 'in-memory-demo') {
      created = await inMemoryStore.createJob(jobPayload);
    } else {
      created = await Job.create(jobPayload);
    }

    res.status(201).json({
      success: true,
      message: 'Job posting created successfully',
      mode,
      data: created
    });
  } catch (error) {
    next(error);
  }
}

export async function updateJob(req, res, next) {
  try {
    const { id } = req.params;
    const mode = getDbMode();
    const effectiveCompanyId = req.user?.companyId || req.user?.id;
    const updates = { ...req.body };

    // Prevent mass assignment of tenant identity
    delete updates._id;
    delete updates.companyId;
    delete updates.postedBy;

    if (updates.requiredSkills && typeof updates.requiredSkills === 'string') {
      updates.requiredSkills = updates.requiredSkills.split(',').map(s => s.trim()).filter(Boolean);
    }

    if (updates.budgetRange) {
      const parsed = parseSalary(updates.budgetRange);
      if (parsed) {
        updates.minSalary = parsed.min;
        updates.maxSalary = parsed.max;
        updates.salaryCurrency = parsed.currency;
        updates.salaryPeriod = parsed.period;
      }
    }

    if (mode === 'in-memory-demo') {
      const existing = await inMemoryStore.findJobById(id);
      if (!existing) {
        return res.status(404).json({ success: false, error: `Job not found with id: ${id}` });
      }
      if (existing.companyId && existing.companyId !== effectiveCompanyId && req.user?.role !== 'admin') {
        return res.status(403).json({ success: false, error: 'Access denied: You cannot update another organization\'s requisition.' });
      }
      const updated = await inMemoryStore.updateJob(id, updates, effectiveCompanyId);
      return res.json({
        success: true,
        message: 'Job posting updated successfully',
        mode,
        data: updated
      });
    }

    const existing = await Job.findById(id);
    if (!existing) {
      return res.status(404).json({ success: false, error: `Job not found with id: ${id}` });
    }

    if (existing.companyId && existing.companyId !== effectiveCompanyId && req.user?.role !== 'admin') {
      return res.status(403).json({ success: false, error: 'Access denied: You cannot update another organization\'s requisition.' });
    }

    const updated = await Job.findByIdAndUpdate(id, updates, { new: true, runValidators: true });
    res.json({
      success: true,
      message: 'Job posting updated successfully',
      mode,
      data: updated
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteJob(req, res, next) {
  try {
    const { id } = req.params;
    const mode = getDbMode();
    const effectiveCompanyId = req.user?.companyId || req.user?.id;

    if (mode === 'in-memory-demo') {
      const existing = await inMemoryStore.findJobById(id);
      if (!existing) {
        return res.status(404).json({ success: false, error: `Job not found with id: ${id}` });
      }
      if (existing.companyId && existing.companyId !== effectiveCompanyId && req.user?.role !== 'admin') {
        return res.status(403).json({ success: false, error: 'Access denied: You cannot delete another organization\'s requisition.' });
      }
      await inMemoryStore.deleteJob(id, effectiveCompanyId);
      return res.json({
        success: true,
        message: 'Job posting deleted successfully',
        mode
      });
    }

    const existing = await Job.findById(id);
    if (!existing) {
      return res.status(404).json({ success: false, error: `Job not found with id: ${id}` });
    }

    if (existing.companyId && existing.companyId !== effectiveCompanyId && req.user?.role !== 'admin') {
      return res.status(403).json({ success: false, error: 'Access denied: You cannot delete another organization\'s requisition.' });
    }

    await Job.findByIdAndDelete(id);
    res.json({
      success: true,
      message: 'Job posting deleted successfully',
      mode
    });
  } catch (error) {
    next(error);
  }
}
