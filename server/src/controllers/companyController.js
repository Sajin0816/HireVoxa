import { getDbMode } from '../config/db.js';
import { Company } from '../models/Company.js';
import { inMemoryStore } from '../services/inMemoryStore.js';
import { recordAudit } from './adminController.js';

export async function getMyCompany(req, res, next) {
  try {
    const userId = req.user?._id || req.user?.id;
    const companyId = req.user?.companyId || userId;
    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      let company = inMemoryStore.companies?.find(
        c => String(c._id) === String(companyId) || String(c.ownerId) === String(userId)
      );
      if (!company && req.user?.role === 'company') {
        company = await inMemoryStore.createCompany({
          name: req.user?.companyName || 'My Company',
          ownerId: String(userId),
          website: '',
          description: '',
          industry: '',
          location: '',
          logo: '',
          size: '1-10 employees',
          verificationStatus: 'verified'
        });
      }
      if (!company) return res.status(404).json({ success: false, message: 'Company not found' });
      return res.json({ success: true, company });
    }

    let company = await Company.findOne({
      $or: [
        { _id: companyId },
        { ownerId: String(userId) },
        { authorizedMembers: String(userId) }
      ]
    });

    if (!company && req.user?.role === 'company') {
      company = await Company.create({
        name: req.user?.companyName || 'My Company',
        ownerId: String(userId),
        website: '',
        description: '',
        industry: '',
        location: '',
        logo: '',
        size: '1-10 employees',
        verificationStatus: 'verified'
      });
    }

    if (!company) {
      return res.status(404).json({ success: false, message: 'Company not found' });
    }

    res.json({ success: true, company });
  } catch (error) {
    next(error);
  }
}

export async function updateMyCompany(req, res, next) {
  try {
    const userId = req.user?._id || req.user?.id;
    const companyId = req.user?.companyId || userId;
    const mode = getDbMode();

    const { name, website, description, industry, location, logo, size, billingEmail } = req.body;

    if (website && typeof website === 'string' && website.trim()) {
      try {
        const parsed = new URL(website.startsWith('http') ? website : `https://${website}`);
        if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Invalid URL');
      } catch {
        return res.status(400).json({ success: false, message: 'Website must be a valid URL.' });
      }
    }

    if (mode === 'in-memory-demo') {
      let company = inMemoryStore.companies?.find(
        c => String(c._id) === String(companyId) || String(c.ownerId) === String(userId)
      );
      if (!company) return res.status(404).json({ success: false, message: 'Company not found' });

      if (name && typeof name === 'string') company.name = name.trim();
      if (website !== undefined) company.website = String(website).trim();
      if (description !== undefined) company.description = String(description).trim();
      if (industry !== undefined) company.industry = String(industry).trim();
      if (location !== undefined) company.location = String(location).trim();
      if (logo !== undefined) company.logo = String(logo).trim();
      if (size !== undefined) company.size = String(size).trim();
      if (billingEmail !== undefined) company.billingEmail = String(billingEmail).trim();

      return res.json({
        success: true,
        message: 'Company profile updated successfully.',
        company
      });
    }

    let company = await Company.findOne({
      $or: [
        { _id: companyId },
        { ownerId: String(userId) },
        { authorizedMembers: String(userId) }
      ]
    });

    if (!company) {
      return res.status(404).json({ success: false, message: 'Company not found' });
    }

    const previousValue = {
      name: company.name,
      website: company.website,
      industry: company.industry,
      location: company.location,
      logo: company.logo,
      size: company.size
    };

    if (name && typeof name === 'string') company.name = name.trim();
    if (website !== undefined) company.website = String(website).trim();
    if (description !== undefined) company.description = String(description).trim();
    if (industry !== undefined) company.industry = String(industry).trim();
    if (location !== undefined) company.location = String(location).trim();
    if (logo !== undefined) company.logo = String(logo).trim();
    if (size !== undefined) company.size = String(size).trim();
    if (billingEmail !== undefined) company.billingEmail = String(billingEmail).trim();

    await company.save();

    const newValue = {
      name: company.name,
      website: company.website,
      industry: company.industry,
      location: company.location,
      logo: company.logo,
      size: company.size
    };

    await recordAudit(req, {
      action: 'COMPANY_PROFILE_UPDATED',
      targetType: 'Company',
      targetId: String(company._id),
      outcome: 'SUCCESS',
      previousValue,
      newValue,
      metadata: { companyId: String(company._id), companyName: company.name }
    });

    res.json({
      success: true,
      message: 'Company profile updated successfully.',
      company
    });
  } catch (error) {
    next(error);
  }
}
