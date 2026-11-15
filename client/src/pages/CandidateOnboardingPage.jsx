import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  User,
  FileText,
  Briefcase,
  GraduationCap,
  Eye,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Save,
  AlertCircle,
  Plus,
  Trash2,
  Sparkles
} from 'lucide-react';
import { api } from '../services/api';

const STEPS = [
  { id: 1, title: 'Basic Info', icon: User },
  { id: 2, title: 'Bio & Headline', icon: FileText },
  { id: 3, title: 'Skills & Role', icon: Briefcase },
  { id: 4, title: 'History & Education', icon: GraduationCap },
  { id: 5, title: 'Privacy & Finish', icon: Eye }
];

export default function CandidateOnboardingPage() {
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [skillInput, setSkillInput] = useState('');

  const [formData, setFormData] = useState({
    name: '',
    title: '',
    country: '',
    city: '',
    timeZone: 'UTC-5 (EST / COT)',
    headline: '',
    summary: '',
    availability: 'Immediate',
    employmentPreference: 'Full-Time',
    yearsOfExperience: 3,
    seniority: 'Mid-Level',
    skills: [],
    desiredRole: '',
    compensationExpectation: '',
    workExperience: [],
    education: [],
    profileVisibility: 'Active',
    githubUrl: '',
    linkedinUrl: '',
    portfolioUrl: '',
    onboardingCompleted: false
  });

  useEffect(() => {
    async function loadCurrent() {
      try {
        setLoading(true);
        const res = await api.getMyProfile();
        if (res && res.data) {
          const d = res.data;
          setFormData((prev) => ({
            ...prev,
            name: d.name || '',
            title: d.title || '',
            country: d.country || '',
            city: d.city || '',
            timeZone: d.timeZone || prev.timeZone,
            headline: d.headline || '',
            summary: d.summary || '',
            availability: d.availability || prev.availability,
            employmentPreference: d.employmentPreference || prev.employmentPreference,
            yearsOfExperience: d.yearsOfExperience ?? prev.yearsOfExperience,
            seniority: d.seniority || prev.seniority,
            skills: Array.isArray(d.skills) ? d.skills : [],
            desiredRole: d.desiredRole || '',
            compensationExpectation: d.compensationExpectation || '',
            workExperience: Array.isArray(d.workExperience) ? d.workExperience : [],
            education: Array.isArray(d.education) ? d.education : [],
            profileVisibility: d.profileVisibility || 'Active',
            githubUrl: d.githubUrl || '',
            linkedinUrl: d.linkedinUrl || '',
            portfolioUrl: d.portfolioUrl || '',
            onboardingCompleted: Boolean(d.onboardingCompleted)
          }));
        }
      } catch (err) {
        console.warn('Could not load profile for onboarding:', err);
      } finally {
        setLoading(false);
      }
    }
    loadCurrent();
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleAddSkill = (e) => {
    e.preventDefault();
    const val = skillInput.trim();
    if (val && !formData.skills.includes(val)) {
      setFormData((prev) => ({ ...prev, skills: [...prev.skills, val] }));
      setSkillInput('');
    }
  };

  const handleRemoveSkill = (skillToRemove) => {
    setFormData((prev) => ({
      ...prev,
      skills: prev.skills.filter((s) => s !== skillToRemove)
    }));
  };

  const addWorkExp = () => {
    setFormData((prev) => ({
      ...prev,
      workExperience: [
        ...prev.workExperience,
        { company: '', role: '', startDate: '', endDate: '', description: '' }
      ]
    }));
  };

  const updateWorkExp = (index, field, value) => {
    setFormData((prev) => {
      const copy = [...prev.workExperience];
      copy[index] = { ...copy[index], [field]: value };
      return { ...prev, workExperience: copy };
    });
  };

  const removeWorkExp = (index) => {
    setFormData((prev) => ({
      ...prev,
      workExperience: prev.workExperience.filter((_, i) => i !== index)
    }));
  };

  const addEducation = () => {
    setFormData((prev) => ({
      ...prev,
      education: [
        ...prev.education,
        { institution: '', degree: '', field: '', graduationYear: '' }
      ]
    }));
  };

  const updateEducation = (index, field, value) => {
    setFormData((prev) => {
      const copy = [...prev.education];
      copy[index] = { ...copy[index], [field]: value };
      return { ...prev, education: copy };
    });
  };

  const removeEducation = (index) => {
    setFormData((prev) => ({
      ...prev,
      education: prev.education.filter((_, i) => i !== index)
    }));
  };

  const saveCurrentStep = async (markComplete = false) => {
    try {
      setSaving(true);
      setError('');
      setSuccessMsg('');

      const payload = {
        ...formData,
        ...(markComplete ? { onboardingCompleted: true } : {})
      };

      const res = await api.updateMyProfile(payload);
      if (res?.success) {
        if (markComplete) {
          navigate('/candidate', { replace: true });
        } else {
          setSuccessMsg('Step saved automatically.');
          setTimeout(() => setSuccessMsg(''), 2500);
        }
      }
    } catch (err) {
      setError(err.message || 'Failed to save progress.');
    } finally {
      setSaving(false);
    }
  };

  const handleNext = async () => {
    await saveCurrentStep(false);
    if (currentStep < 5) {
      setCurrentStep(currentStep + 1);
    }
  };

  const handlePrevious = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleComplete = async () => {
    await saveCurrentStep(true);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#090909] text-white flex items-center justify-center p-4">
        <p className="text-sm text-[#A3A3A3]">Loading candidate onboarding wizard...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#090909] text-white py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-8">
        {/* Top Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/images/gitnexus-icon.png" alt="GitNexus" className="w-8 h-8 object-contain" />
            <div>
              <h1 className="text-xl font-bold tracking-tight">Candidate Profile Setup</h1>
              <p className="text-xs text-[#A3A3A3]">Complete these 5 quick steps to start getting matched with leading tech companies</p>
            </div>
          </div>
          <Link
            to="/candidate"
            className="text-xs text-[#8E8E8E] hover:text-white px-3 py-1.5 rounded-lg border border-[#303030] hover:bg-[#171717] transition-colors"
          >
            Skip & continue later
          </Link>
        </div>

        {/* Stepper Progress Bar */}
        <div className="bg-[#141414] border border-[#2a2a2a] rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between relative">
            {STEPS.map((s, idx) => {
              const Icon = s.icon;
              const isPast = currentStep > s.id;
              const isCurrent = currentStep === s.id;
              return (
                <div key={s.id} className="flex flex-col items-center z-10 flex-1">
                  <button
                    type="button"
                    onClick={() => setCurrentStep(s.id)}
                    className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${
                      isCurrent
                        ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30'
                        : isPast
                        ? 'bg-[#252525] text-emerald-400 border border-emerald-500/30'
                        : 'bg-[#1c1c1c] text-[#666666] border border-[#2c2c2c]'
                    }`}
                  >
                    {isPast ? <CheckCircle2 className="w-5 h-5" /> : <Icon className="w-5 h-5" />}
                  </button>
                  <span
                    className={`mt-2 text-[11px] font-medium hidden sm:block ${
                      isCurrent ? 'text-white font-semibold' : 'text-[#777777]'
                    }`}
                  >
                    {s.title}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Messages */}
        {error && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Step Card Content */}
        <div className="bg-[#121212] border border-[#262626] rounded-3xl p-6 sm:p-8 space-y-6">
          {/* STEP 1: Basic Info */}
          {currentStep === 1 && (
            <div className="space-y-5 animate-tab-fade">
              <div className="border-b border-[#242424] pb-3">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <User className="w-5 h-5 text-emerald-400" /> Step 1: Basic Information
                </h2>
                <p className="text-xs text-[#888888] mt-1">Tell us your legal name and primary engineering discipline.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Full Name</label>
                  <input
                    type="text"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="e.g. Elena Rostova"
                    className="w-full px-3.5 py-2.5 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Primary Title</label>
                  <input
                    type="text"
                    name="title"
                    value={formData.title}
                    onChange={handleChange}
                    placeholder="e.g. Senior Full-Stack Engineer"
                    className="w-full px-3.5 py-2.5 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Country</label>
                  <input
                    type="text"
                    name="country"
                    value={formData.country}
                    onChange={handleChange}
                    placeholder="e.g. Colombia"
                    className="w-full px-3.5 py-2.5 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">City</label>
                  <input
                    type="text"
                    name="city"
                    value={formData.city}
                    onChange={handleChange}
                    placeholder="e.g. Medellín"
                    className="w-full px-3.5 py-2.5 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Time Zone</label>
                  <input
                    type="text"
                    name="timeZone"
                    value={formData.timeZone}
                    onChange={handleChange}
                    placeholder="e.g. UTC-5"
                    className="w-full px-3.5 py-2.5 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Bio & Headline */}
          {currentStep === 2 && (
            <div className="space-y-5 animate-tab-fade">
              <div className="border-b border-[#242424] pb-3">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <FileText className="w-5 h-5 text-emerald-400" /> Step 2: Professional Headline & Bio
                </h2>
                <p className="text-xs text-[#888888] mt-1">Hook hiring managers with a sharp one-liner and executive summary.</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Headline</label>
                <input
                  type="text"
                  name="headline"
                  value={formData.headline}
                  onChange={handleChange}
                  placeholder="e.g. Distributed Systems & High-Throughput TypeScript Backend Architect"
                  className="w-full px-3.5 py-2.5 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Professional Summary</label>
                <textarea
                  rows={4}
                  name="summary"
                  value={formData.summary}
                  onChange={handleChange}
                  placeholder="Outline your background, core architectural philosophies, and recent key achievements..."
                  className="w-full px-3.5 py-2.5 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500 resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Availability</label>
                  <select
                    name="availability"
                    value={formData.availability}
                    onChange={handleChange}
                    className="w-full px-3.5 py-2.5 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
                  >
                    <option value="Immediate">Immediate (Ready now)</option>
                    <option value="2 Weeks">2 Weeks Notice</option>
                    <option value="1 Month">1 Month Notice</option>
                    <option value="More than 1 Month">More than 1 Month</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Employment Preference</label>
                  <select
                    name="employmentPreference"
                    value={formData.employmentPreference}
                    onChange={handleChange}
                    className="w-full px-3.5 py-2.5 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
                  >
                    <option value="Full-Time">Full-Time Direct Hire</option>
                    <option value="Contract">Contract / Advisory</option>
                    <option value="Part-Time">Part-Time</option>
                    <option value="Any">Flexible / Any</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Skills & Role */}
          {currentStep === 3 && (
            <div className="space-y-5 animate-tab-fade">
              <div className="border-b border-[#242424] pb-3">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Briefcase className="w-5 h-5 text-emerald-400" /> Step 3: Skills & Role Preferences
                </h2>
                <p className="text-xs text-[#888888] mt-1">Specify your core technical competencies and target compensation.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Years of Experience</label>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    name="yearsOfExperience"
                    value={formData.yearsOfExperience}
                    onChange={handleChange}
                    className="w-full px-3.5 py-2.5 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Seniority Level</label>
                  <select
                    name="seniority"
                    value={formData.seniority}
                    onChange={handleChange}
                    className="w-full px-3.5 py-2.5 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
                  >
                    <option value="Junior">Junior (0-2 years)</option>
                    <option value="Mid-Level">Mid-Level (3-5 years)</option>
                    <option value="Senior">Senior (5-8 years)</option>
                    <option value="Lead / Staff">Lead / Staff (8+ years)</option>
                    <option value="Principal / Architect">Principal / Architect</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Technical Skills & Stacks</label>
                <form onSubmit={handleAddSkill} className="flex gap-2 mb-3">
                  <input
                    type="text"
                    value={skillInput}
                    onChange={(e) => setSkillInput(e.target.value)}
                    placeholder="e.g. React, Node.js, Go, Kubernetes, TypeScript..."
                    className="flex-1 px-3.5 py-2 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#282828] hover:bg-[#323232] text-white text-sm font-medium rounded-xl flex items-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-4 h-4" /> Add
                  </button>
                </form>

                <div className="flex flex-wrap gap-2">
                  {formData.skills.map((skill) => (
                    <span
                      key={skill}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-[#1e2a22] text-emerald-300 border border-emerald-500/30"
                    >
                      {skill}
                      <button
                        type="button"
                        onClick={() => handleRemoveSkill(skill)}
                        className="hover:text-white"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  {formData.skills.length === 0 && (
                    <p className="text-xs text-[#707070] italic">No skills added yet. Type a skill and click Add.</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Desired Role</label>
                  <input
                    type="text"
                    name="desiredRole"
                    value={formData.desiredRole}
                    onChange={handleChange}
                    placeholder="e.g. Staff Backend Engineer"
                    className="w-full px-3.5 py-2.5 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Compensation Expectation (USD / Year)</label>
                  <input
                    type="text"
                    name="compensationExpectation"
                    value={formData.compensationExpectation}
                    onChange={handleChange}
                    placeholder="e.g. $110,000 - $135,000 USD"
                    className="w-full px-3.5 py-2.5 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: History & Education */}
          {currentStep === 4 && (
            <div className="space-y-6 animate-tab-fade">
              <div className="border-b border-[#242424] pb-3">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-emerald-400" /> Step 4: Career History & Education
                </h2>
                <p className="text-xs text-[#888888] mt-1">Highlight your past organizations, achievements, and academic credentials.</p>
              </div>

              {/* Work Experience */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Work Experience</h3>
                  <button
                    type="button"
                    onClick={addWorkExp}
                    className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Experience
                  </button>
                </div>

                {formData.workExperience.map((exp, idx) => (
                  <div key={idx} className="p-4 rounded-2xl bg-[#181818] border border-[#2c2c2c] space-y-3 relative">
                    <button
                      type="button"
                      onClick={() => removeWorkExp(idx)}
                      className="absolute top-3 right-3 text-[#707070] hover:text-rose-400 transition-colors"
                      title="Remove experience"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pr-6">
                      <input
                        type="text"
                        placeholder="Company Name"
                        value={exp.company}
                        onChange={(e) => updateWorkExp(idx, 'company', e.target.value)}
                        className="px-3 py-2 bg-[#202020] border border-[#333333] rounded-xl text-white text-xs focus:outline-none focus:border-emerald-500"
                      />
                      <input
                        type="text"
                        placeholder="Role / Title"
                        value={exp.role}
                        onChange={(e) => updateWorkExp(idx, 'role', e.target.value)}
                        className="px-3 py-2 bg-[#202020] border border-[#333333] rounded-xl text-white text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        placeholder="Start Date (e.g. 2021)"
                        value={exp.startDate}
                        onChange={(e) => updateWorkExp(idx, 'startDate', e.target.value)}
                        className="px-3 py-2 bg-[#202020] border border-[#333333] rounded-xl text-white text-xs focus:outline-none focus:border-emerald-500"
                      />
                      <input
                        type="text"
                        placeholder="End Date (e.g. Present)"
                        value={exp.endDate}
                        onChange={(e) => updateWorkExp(idx, 'endDate', e.target.value)}
                        className="px-3 py-2 bg-[#202020] border border-[#333333] rounded-xl text-white text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <textarea
                      rows={2}
                      placeholder="Key achievements and technologies used..."
                      value={exp.description}
                      onChange={(e) => updateWorkExp(idx, 'description', e.target.value)}
                      className="w-full px-3 py-2 bg-[#202020] border border-[#333333] rounded-xl text-white text-xs focus:outline-none focus:border-emerald-500 resize-none"
                    />
                  </div>
                ))}
              </div>

              {/* Education */}
              <div className="space-y-3 pt-3 border-t border-[#242424]">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Education & Degrees</h3>
                  <button
                    type="button"
                    onClick={addEducation}
                    className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Education
                  </button>
                </div>

                {formData.education.map((edu, idx) => (
                  <div key={idx} className="p-4 rounded-2xl bg-[#181818] border border-[#2c2c2c] space-y-3 relative">
                    <button
                      type="button"
                      onClick={() => removeEducation(idx)}
                      className="absolute top-3 right-3 text-[#707070] hover:text-rose-400 transition-colors"
                      title="Remove education"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pr-6">
                      <input
                        type="text"
                        placeholder="Institution / University"
                        value={edu.institution}
                        onChange={(e) => updateEducation(idx, 'institution', e.target.value)}
                        className="px-3 py-2 bg-[#202020] border border-[#333333] rounded-xl text-white text-xs focus:outline-none focus:border-emerald-500"
                      />
                      <input
                        type="text"
                        placeholder="Degree / Major"
                        value={edu.degree}
                        onChange={(e) => updateEducation(idx, 'degree', e.target.value)}
                        className="px-3 py-2 bg-[#202020] border border-[#333333] rounded-xl text-white text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* STEP 5: Privacy & Finish */}
          {currentStep === 5 && (
            <div className="space-y-6 animate-tab-fade">
              <div className="border-b border-[#242424] pb-3">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Eye className="w-5 h-5 text-emerald-400" /> Step 5: Privacy, Links & Final Review
                </h2>
                <p className="text-xs text-[#888888] mt-1">Control your discoverability by employers and add verified social links.</p>
              </div>

              {/* Profile Visibility Cards */}
              <div>
                <label className="block text-xs font-medium text-[#A3A3A3] mb-2">Marketplace Visibility Mode</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { id: 'Active', title: 'Active & Searchable', desc: 'Visible in employer search and AI talent matching.' },
                    { id: 'Private', title: 'Private / Discreet', desc: 'Only visible to companies whose roles you apply to.' },
                    { id: 'Archived', title: 'Archived / Inactive', desc: 'Hidden from discovery while taking a career break.' }
                  ].map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setFormData((p) => ({ ...p, profileVisibility: mode.id }))}
                      className={`p-4 rounded-2xl text-left border transition-all ${
                        formData.profileVisibility === mode.id
                          ? 'border-emerald-500 bg-emerald-500/10'
                          : 'border-[#2c2c2c] bg-[#181818] hover:border-[#383838]'
                      }`}
                    >
                      <h4 className="text-sm font-semibold text-white">{mode.title}</h4>
                      <p className="text-xs text-[#888888] mt-1">{mode.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* URLs */}
              <div className="space-y-3 pt-2">
                <div>
                  <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">GitHub Profile URL</label>
                  <input
                    type="url"
                    name="githubUrl"
                    value={formData.githubUrl}
                    onChange={handleChange}
                    placeholder="https://github.com/yourhandle"
                    className="w-full px-3.5 py-2.5 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">LinkedIn Profile URL</label>
                  <input
                    type="url"
                    name="linkedinUrl"
                    value={formData.linkedinUrl}
                    onChange={handleChange}
                    placeholder="https://linkedin.com/in/yourprofile"
                    className="w-full px-3.5 py-2.5 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Portfolio or Blog URL</label>
                  <input
                    type="url"
                    name="portfolioUrl"
                    value={formData.portfolioUrl}
                    onChange={handleChange}
                    placeholder="https://yourportfolio.dev"
                    className="w-full px-3.5 py-2.5 bg-[#1c1c1c] border border-[#333333] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Stepper Footer Controls */}
          <div className="flex items-center justify-between pt-6 border-t border-[#242424]">
            <button
              type="button"
              disabled={currentStep === 1}
              onClick={handlePrevious}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#333333] text-sm text-[#A3A3A3] hover:text-white hover:bg-[#1c1c1c] transition-colors disabled:opacity-30 disabled:pointer-events-none"
            >
              <ArrowLeft className="w-4 h-4" /> Previous
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => saveCurrentStep(false)}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#333333] text-sm text-[#A3A3A3] hover:text-white hover:bg-[#1c1c1c] transition-colors"
              >
                <Save className="w-4 h-4" /> Save draft
              </button>

              {currentStep < 5 ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleNext}
                  className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  <span>Next Step</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleComplete}
                  className="flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white rounded-xl text-sm font-bold shadow-lg shadow-emerald-600/25 transition-all"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Complete Onboarding</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
