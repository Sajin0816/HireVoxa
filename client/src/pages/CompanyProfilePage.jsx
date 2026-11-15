import React, { useState, useEffect, useRef } from 'react';
import { Building2, Globe, MapPin, Users, Briefcase, Mail, CheckCircle2, AlertCircle, Loader2, ShieldCheck, Image } from 'lucide-react';
import Button from '../components/common/Button';
import FieldError from '../components/common/FieldError';
import { getInputErrorClass } from '../utils/validation';
import { api } from '../services/api';

const INDUSTRIES = [
  'Artificial Intelligence / Machine Learning',
  'Cloud Infrastructure & DevOps',
  'Financial Technology (FinTech)',
  'Enterprise Software & SaaS',
  'Cybersecurity',
  'Healthcare & Biotechnology',
  'E-Commerce & Retail Tech',
  'Web3 & Distributed Systems',
  'Hardware & Robotics',
  'Other'
];

const SIZES = [
  '1-10 employees (Early Stage)',
  '11-50 employees (Growth Stage)',
  '51-200 employees (Scale-Up)',
  '201-500 employees (Mid-Market)',
  '500+ employees (Enterprise)'
];

export default function CompanyProfilePage() {
  const [company, setCompany] = useState({
    name: '',
    website: '',
    description: '',
    industry: '',
    location: '',
    logo: '',
    size: '11-50 employees (Growth Stage)',
    billingEmail: '',
    verificationStatus: 'pending'
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [errors, setErrors] = useState({});

  useEffect(() => {
    let isMounted = true;
    api.getMyCompany()
      .then((res) => {
        if (!isMounted) return;
        if (res.success && res.company) {
          setCompany({
            name: res.company.name || '',
            website: res.company.website || '',
            description: res.company.description || '',
            industry: res.company.industry || 'Enterprise Software & SaaS',
            location: res.company.location || '',
            logo: res.company.logo || '',
            size: res.company.size || '11-50 employees (Growth Stage)',
            billingEmail: res.company.billingEmail || '',
            verificationStatus: res.company.verificationStatus || 'pending'
          });
        }
      })
      .catch((err) => {
        if (isMounted) console.warn('[Company fetch error]', err.message);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => { isMounted = false; };
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSavedNotice(false);

    const errs = {};
    if (!company.name?.trim()) {
      errs.name = 'Please enter your organization name.';
    }
    if (company.website && company.website.trim()) {
      try {
        const urlStr = company.website.startsWith('http') ? company.website : `https://${company.website}`;
        new URL(urlStr);
      } catch {
        errs.website = 'Please enter a valid website URL.';
      }
    }

    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSaving(true);
    try {
      const res = await api.updateMyCompany(company);
      if (res.success) {
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 4000);
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to update company profile.');
    } finally {
      setSaving(false);
    }
  };

  const getStatusBadge = () => {
    const status = company.verificationStatus;
    if (status === 'verified') {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#10B981]/15 border border-[#10B981]/30 rounded-full text-xs font-medium text-[#10B981]">
          <ShieldCheck className="w-3.5 h-3.5" />
          Verified Employer
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#F59E0B]/15 border border-[#F59E0B]/30 rounded-full text-xs font-medium text-[#F59E0B]">
        Pending Verification
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-5 border-b border-[#303030] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Building2 className="w-6 h-6 text-[#F5F5F5]" />
            <h1 className="text-2xl font-bold text-[#F5F5F5] tracking-tight">Company Profile</h1>
          </div>
          <p className="text-sm text-[#A3A3A3] mt-1.5">
            Manage your company identity, public branding, and verified recruitment workspace attributes.
          </p>
        </div>
        <div>{getStatusBadge()}</div>
      </div>

      {savedNotice && (
        <div className="p-4 bg-[#10B981]/15 border border-[#10B981]/30 rounded-2xl flex items-center gap-2.5 text-sm text-[#10B981]">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>Company profile updated successfully and published to recruitment workspace.</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 bg-[#EF4444]/15 border border-[#EF4444]/30 rounded-2xl flex items-center gap-2.5 text-sm text-[#EF4444]">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main Profile Form */}
      <div className="bg-[#171717] border border-[#303030] rounded-2xl p-7 shadow-lg">
        <form noValidate onSubmit={handleSave} className="space-y-6 max-w-3xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor="company-name" className="block text-sm font-medium text-[#D4D4D4] mb-2">Company Legal Name</label>
              <input
                id="company-name"
                type="text"
                value={company.name}
                onChange={(e) => {
                  setCompany({ ...company, name: e.target.value });
                  if (errors.name) setErrors((prev) => ({ ...prev, name: '' }));
                }}
                className={`w-full bg-[#202020] border ${getInputErrorClass(
                  errors.name,
                  'border-[#303030] focus:border-[#606060]',
                  'border-[#EF4444]/60 focus:border-[#EF4444]'
                )} rounded-xl px-4 py-2.5 text-sm text-[#F5F5F5] focus:outline-none transition-colors`}
                placeholder="e.g. Acme Cloud Corp"
              />
              <FieldError error={errors.name} />
            </div>

            <div>
              <label htmlFor="company-website" className="block text-sm font-medium text-[#D4D4D4] mb-2">Website URL</label>
              <div className="relative">
                <Globe className="w-4 h-4 text-[#777777] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="company-website"
                  type="text"
                  value={company.website}
                  onChange={(e) => {
                    setCompany({ ...company, website: e.target.value });
                    if (errors.website) setErrors((prev) => ({ ...prev, website: '' }));
                  }}
                  className={`w-full bg-[#202020] border ${getInputErrorClass(
                    errors.website,
                    'border-[#303030] focus:border-[#606060]',
                    'border-[#EF4444]/60 focus:border-[#EF4444]'
                  )} rounded-xl pl-10 pr-4 py-2.5 text-sm text-[#F5F5F5] focus:outline-none transition-colors`}
                  placeholder="https://example.com"
                />
              </div>
              <FieldError error={errors.website} />
            </div>
          </div>

          <div>
            <label htmlFor="company-desc" className="block text-sm font-medium text-[#D4D4D4] mb-2">Company Overview & Mission</label>
            <textarea
              id="company-desc"
              rows={4}
              value={company.description}
              onChange={(e) => setCompany({ ...company, description: e.target.value })}
              className="w-full bg-[#202020] border border-[#303030] rounded-xl px-4 py-2.5 text-sm text-[#F5F5F5] focus:outline-none focus:border-[#606060] transition-colors leading-relaxed"
              placeholder="Describe your engineering culture, company mission, and product stack..."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor="company-industry" className="block text-sm font-medium text-[#D4D4D4] mb-2">Primary Industry</label>
              <select
                id="company-industry"
                value={company.industry}
                onChange={(e) => setCompany({ ...company, industry: e.target.value })}
                className="w-full bg-[#202020] border border-[#303030] rounded-xl px-4 py-2.5 text-sm text-[#F5F5F5] focus:outline-none focus:border-[#606060] transition-colors"
              >
                {INDUSTRIES.map((ind) => (
                  <option key={ind} value={ind} className="bg-[#171717] text-[#F5F5F5]">
                    {ind}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="company-size" className="block text-sm font-medium text-[#D4D4D4] mb-2">Company Headcount</label>
              <select
                id="company-size"
                value={company.size}
                onChange={(e) => setCompany({ ...company, size: e.target.value })}
                className="w-full bg-[#202020] border border-[#303030] rounded-xl px-4 py-2.5 text-sm text-[#F5F5F5] focus:outline-none focus:border-[#606060] transition-colors"
              >
                {SIZES.map((sz) => (
                  <option key={sz} value={sz} className="bg-[#171717] text-[#F5F5F5]">
                    {sz}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor="company-location" className="block text-sm font-medium text-[#D4D4D4] mb-2">Primary Location / Headquarters</label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-[#777777] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="company-location"
                  type="text"
                  value={company.location}
                  onChange={(e) => setCompany({ ...company, location: e.target.value })}
                  className="w-full bg-[#202020] border border-[#303030] rounded-xl pl-10 pr-4 py-2.5 text-sm text-[#F5F5F5] focus:outline-none focus:border-[#606060] transition-colors"
                  placeholder="e.g. San Francisco, CA (or Remote)"
                />
              </div>
            </div>

            <div>
              <label htmlFor="company-logo" className="block text-sm font-medium text-[#D4D4D4] mb-2">Logo URL</label>
              <div className="relative">
                <Image className="w-4 h-4 text-[#777777] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="company-logo"
                  type="text"
                  value={company.logo}
                  onChange={(e) => setCompany({ ...company, logo: e.target.value })}
                  className="w-full bg-[#202020] border border-[#303030] rounded-xl pl-10 pr-4 py-2.5 text-sm text-[#F5F5F5] focus:outline-none focus:border-[#606060] transition-colors"
                  placeholder="https://example.com/logo.png"
                />
              </div>
            </div>
          </div>

          <div className="pt-3">
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={saving}
              className="font-semibold px-6 py-2.5 text-sm inline-flex items-center gap-2"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Save Company Profile
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
