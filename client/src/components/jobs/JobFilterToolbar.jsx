import React, { useState, useEffect } from 'react';
import {
  Search,
  SlidersHorizontal,
  X,
  DollarSign,
  MapPin,
  Briefcase,
  Clock,
  ArrowUpDown,
  RotateCcw,
  Check
} from 'lucide-react';

const WORK_MODES = ['Remote', 'Hybrid', 'On-site'];
const EXPERIENCE_LEVELS = ['Entry Level', 'Junior', 'Mid Level', 'Senior', 'Lead'];
const FRESHNESS_OPTIONS = [
  { label: 'Any time', value: 'any' },
  { label: 'Last 24 hours', value: '24h' },
  { label: 'Last 3 days', value: '3d' },
  { label: 'Last 7 days', value: '7d' },
  { label: 'Last 30 days', value: '30d' }
];
const SORT_OPTIONS = [
  { label: 'Newest first', value: 'newest' },
  { label: 'Oldest first', value: 'oldest' },
  { label: 'Salary: High to Low', value: 'salary_desc' },
  { label: 'Salary: Low to High', value: 'salary_asc' },
  { label: 'Relevance', value: 'relevance' }
];
const LOCATION_PRESETS = ['Remote', 'Latin America', 'Argentina', 'Brazil', 'Colombia', 'Mexico'];
const SALARY_PRESETS = [
  { label: '$3k+', min: '3000', max: '' },
  { label: '$5k+', min: '5000', max: '' },
  { label: '$7k+', min: '7000', max: '' },
  { label: '$10k+', min: '10000', max: '' }
];

export default function JobFilterToolbar({
  filters,
  onChange,
  onReset,
  totalJobs = 0,
  loading = false
}) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [expandedSections, setExpandedSections] = useState({
    salary: false,
    experience: false,
    location: false
  });

  // Local state for debounced text inputs
  const [searchInput, setSearchInput] = useState(filters.search || '');
  const [locationInput, setLocationInput] = useState(filters.location || '');
  const [minSalaryInput, setMinSalaryInput] = useState(filters.minSalary || '');
  const [maxSalaryInput, setMaxSalaryInput] = useState(filters.maxSalary || '');

  // Keep local inputs in sync with parent filters
  useEffect(() => {
    setSearchInput(filters.search || '');
  }, [filters.search]);

  useEffect(() => {
    setLocationInput(filters.location || '');
  }, [filters.location]);

  useEffect(() => {
    setMinSalaryInput(filters.minSalary || '');
    setMaxSalaryInput(filters.maxSalary || '');
  }, [filters.minSalary, filters.maxSalary]);

  // Debounced search input
  useEffect(() => {
    const handler = setTimeout(() => {
      if (searchInput !== (filters.search || '')) {
        onChange('search', searchInput);
      }
    }, 250);
    return () => clearTimeout(handler);
  }, [searchInput, filters.search, onChange]);

  // Debounced location input
  useEffect(() => {
    const handler = setTimeout(() => {
      if (locationInput !== (filters.location || '')) {
        onChange('location', locationInput);
      }
    }, 250);
    return () => clearTimeout(handler);
  }, [locationInput, filters.location, onChange]);

  // Toggle multi-select items (e.g. workMode, experienceLevel)
  const toggleMultiSelect = (key, item) => {
    const currentVal = filters[key] || '';
    const currentArray = currentVal ? currentVal.split(',').map((s) => s.trim()).filter(Boolean) : [];
    const index = currentArray.indexOf(item);
    let nextArray = [];
    if (index > -1) {
      nextArray = currentArray.filter((i) => i !== item);
    } else {
      nextArray = [...currentArray, item];
    }
    onChange(key, nextArray.join(','));
  };

  const applySalaryFilter = (min, max) => {
    setMinSalaryInput(min);
    setMaxSalaryInput(max);
    onChange('minSalary', min);
    onChange('maxSalary', max);
  };

  // Check if any filter is active
  const selectedWorkModes = filters.workMode ? filters.workMode.split(',').filter(Boolean) : [];
  const selectedExperience = filters.experienceLevel ? filters.experienceLevel.split(',').filter(Boolean) : [];
  const hasActiveFilters = Boolean(
    filters.search ||
    filters.workMode ||
    (filters.freshness && filters.freshness !== 'any') ||
    filters.minSalary ||
    filters.maxSalary ||
    filters.experienceLevel ||
    filters.location ||
    filters.employmentType ||
    (filters.sort && filters.sort !== 'newest')
  );

  const activeFilterCount =
    (filters.search ? 1 : 0) +
    selectedWorkModes.length +
    (filters.freshness && filters.freshness !== 'any' ? 1 : 0) +
    (filters.minSalary || filters.maxSalary ? 1 : 0) +
    selectedExperience.length +
    (filters.location ? 1 : 0) +
    (filters.employmentType ? 1 : 0) +
    (filters.sort && filters.sort !== 'newest' ? 1 : 0);

  return (
    <div className="space-y-4">
      {/* Main Search & Quick Filter Bar */}
      <div className="rounded-2xl border border-[#303030] bg-[#1B1B1B] p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          {/* Prominent Search Input */}
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#777777]" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by title, required skills, or tech keywords..."
              className="w-full rounded-xl border border-[#303030] bg-[#202020] py-2.5 pl-10 pr-9 text-sm text-[#F5F5F5] placeholder-[#777777] outline-none transition-colors focus:border-[#606060]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  onChange('search', '');
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#777777] hover:text-[#D4D4D4]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Quick Filters (Desktop) */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Freshness Dropdown */}
            <div className="relative">
              <select
                value={filters.freshness || 'any'}
                onChange={(e) => onChange('freshness', e.target.value)}
                className="h-10 rounded-xl border border-[#303030] bg-[#202020] px-3 py-2 text-xs text-[#D4D4D4] outline-none transition-colors hover:border-[#404040] focus:border-[#606060]"
                aria-label="Filter by job freshness"
              >
                {FRESHNESS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Sort Dropdown */}
            <div className="relative flex items-center">
              <ArrowUpDown className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#777777]" />
              <select
                value={filters.sort || 'newest'}
                onChange={(e) => onChange('sort', e.target.value)}
                className="h-10 rounded-xl border border-[#303030] bg-[#202020] py-2 pl-8 pr-3 text-xs text-[#D4D4D4] outline-none transition-colors hover:border-[#404040] focus:border-[#606060]"
                aria-label="Sort jobs"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* More Filters Toggle (Mobile / Secondary) */}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#303030] bg-[#202020] px-3.5 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-[#505050] md:hidden"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#A3A3A3]" />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#10B981] text-[10px] font-bold text-black">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Desktop Secondary Filter Rows */}
        <div className="mt-3.5 hidden space-y-3 border-t border-[#262626] pt-3 md:block">
          {/* Work Mode & Experience Level Pills */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            {/* Work Mode Multi-Select */}
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-[#888888]">
                <Briefcase className="h-3.5 w-3.5" /> Work Mode:
              </span>
              <div className="flex flex-wrap gap-1.5" data-testid="work-mode-pills">
                {WORK_MODES.map((mode) => {
                  const isSelected = selectedWorkModes.includes(mode);
                  return (
                    <button
                      key={mode}
                      type="button"
                      data-mode={mode}
                      onClick={() => toggleMultiSelect('workMode', mode)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                        isSelected
                          ? 'border-[#10B981] bg-[#10B981]/15 font-medium text-[#34D399]'
                          : 'border-[#303030] bg-[#202020] text-[#A3A3A3] hover:border-[#505050] hover:text-white'
                      }`}
                    >
                      {isSelected && <Check className="h-3 w-3" />}
                      {mode}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Experience Level Multi-Select */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[#888888]">Experience:</span>
              <div className="flex flex-wrap gap-1.5" data-testid="experience-pills">
                {EXPERIENCE_LEVELS.map((level) => {
                  const isSelected = selectedExperience.includes(level);
                  return (
                    <button
                      key={level}
                      type="button"
                      data-level={level}
                      onClick={() => toggleMultiSelect('experienceLevel', level)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                        isSelected
                          ? 'border-[#10B981] bg-[#10B981]/15 font-medium text-[#34D399]'
                          : 'border-[#303030] bg-[#202020] text-[#A3A3A3] hover:border-[#505050] hover:text-white'
                      }`}
                    >
                      {isSelected && <Check className="h-3 w-3" />}
                      {level}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Location & Salary Inputs */}
          <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
            {/* Location Filter Input with Presets */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <MapPin className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#777777]" />
                <input
                  type="text"
                  value={locationInput}
                  onChange={(e) => setLocationInput(e.target.value)}
                  placeholder="Location (e.g. Argentina, Brazil, Remote)"
                  className="w-full rounded-xl border border-[#303030] bg-[#202020] py-2 pl-9 pr-7 text-xs text-[#F5F5F5] placeholder-[#777777] outline-none transition-colors focus:border-[#606060]"
                />
                {locationInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setLocationInput('');
                      onChange('location', '');
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#777777] hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
              <div className="hidden items-center gap-1 xl:flex">
                {LOCATION_PRESETS.slice(0, 3).map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => {
                      setLocationInput(loc);
                      onChange('location', loc);
                    }}
                    className={`rounded-md border px-2 py-1 text-[11px] transition-colors ${
                      (filters.location || '').toLowerCase() === loc.toLowerCase()
                        ? 'border-[#10B981] bg-[#10B981]/10 text-[#34D399]'
                        : 'border-[#303030] bg-[#202020] text-[#777777] hover:text-[#D4D4D4]'
                    }`}
                  >
                    {loc}
                  </button>
                ))}
              </div>
            </div>

            {/* Salary Range Inputs & Quick Presets */}
            <div className="flex items-center gap-2">
              <div className="flex flex-1 items-center gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[#777777]">$</span>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={minSalaryInput}
                    onChange={(e) => {
                      setMinSalaryInput(e.target.value);
                      onChange('minSalary', e.target.value);
                    }}
                    placeholder="Min /mo"
                    className="w-full rounded-xl border border-[#303030] bg-[#202020] py-2 pl-6 pr-2 text-xs text-[#F5F5F5] placeholder-[#777777] outline-none transition-colors focus:border-[#606060]"
                  />
                </div>
                <span className="text-xs text-[#555555]">–</span>
                <div className="relative flex-1">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[#777777]">$</span>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={maxSalaryInput}
                    onChange={(e) => {
                      setMaxSalaryInput(e.target.value);
                      onChange('maxSalary', e.target.value);
                    }}
                    placeholder="Max /mo"
                    className="w-full rounded-xl border border-[#303030] bg-[#202020] py-2 pl-6 pr-2 text-xs text-[#F5F5F5] placeholder-[#777777] outline-none transition-colors focus:border-[#606060]"
                  />
                </div>
              </div>
              <div className="hidden items-center gap-1 lg:flex" data-testid="salary-presets">
                {SALARY_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => applySalaryFilter(p.min, p.max)}
                    className={`rounded-md border px-2 py-1 text-[11px] transition-colors ${
                      filters.minSalary === p.min && !filters.maxSalary
                        ? 'border-[#10B981] bg-[#10B981]/15 text-[#34D399]'
                        : 'border-[#303030] bg-[#202020] text-[#777777] hover:text-[#D4D4D4]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Active Filter Chips & Match Count Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-[#A3A3A3]" data-testid="match-count">
            {loading ? 'Searching roles…' : `Showing ${totalJobs} matching ${totalJobs === 1 ? 'role' : 'roles'}`}
          </span>

          {/* Active Chips */}
          {selectedWorkModes.map((mode) => (
            <span
              key={mode}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#303030] bg-[#222222] py-1 pl-2.5 pr-1.5 text-xs text-[#E5E5E5]"
            >
              Mode: {mode}
              <button
                type="button"
                onClick={() => toggleMultiSelect('workMode', mode)}
                className="rounded-full p-0.5 text-[#888888] hover:bg-[#333333] hover:text-white"
                aria-label={`Remove ${mode} filter`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}

          {selectedExperience.map((exp) => (
            <span
              key={exp}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#303030] bg-[#222222] py-1 pl-2.5 pr-1.5 text-xs text-[#E5E5E5]"
            >
              {exp}
              <button
                type="button"
                onClick={() => toggleMultiSelect('experienceLevel', exp)}
                className="rounded-full p-0.5 text-[#888888] hover:bg-[#333333] hover:text-white"
                aria-label={`Remove ${exp} filter`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}

          {filters.freshness && filters.freshness !== 'any' && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#303030] bg-[#222222] py-1 pl-2.5 pr-1.5 text-xs text-[#E5E5E5]">
              <Clock className="h-3 w-3 text-[#10B981]" />
              {FRESHNESS_OPTIONS.find((f) => f.value === filters.freshness)?.label || filters.freshness}
              <button
                type="button"
                onClick={() => onChange('freshness', 'any')}
                className="rounded-full p-0.5 text-[#888888] hover:bg-[#333333] hover:text-white"
                aria-label="Remove freshness filter"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {(filters.minSalary || filters.maxSalary) && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#303030] bg-[#222222] py-1 pl-2.5 pr-1.5 text-xs text-[#E5E5E5]">
              <DollarSign className="h-3 w-3 text-[#10B981]" />
              {filters.minSalary && filters.maxSalary
                ? `$${Number(filters.minSalary).toLocaleString()} – $${Number(filters.maxSalary).toLocaleString()}/mo`
                : filters.minSalary
                ? `$${Number(filters.minSalary).toLocaleString()}+/mo`
                : `Up to $${Number(filters.maxSalary).toLocaleString()}/mo`}
              <button
                type="button"
                onClick={() => {
                  setMinSalaryInput('');
                  setMaxSalaryInput('');
                  onChange('minSalary', '');
                  onChange('maxSalary', '');
                }}
                className="rounded-full p-0.5 text-[#888888] hover:bg-[#333333] hover:text-white"
                aria-label="Remove salary filter"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {filters.location && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#303030] bg-[#222222] py-1 pl-2.5 pr-1.5 text-xs text-[#E5E5E5]">
              <MapPin className="h-3 w-3 text-[#10B981]" />
              {filters.location}
              <button
                type="button"
                onClick={() => {
                  setLocationInput('');
                  onChange('location', '');
                }}
                className="rounded-full p-0.5 text-[#888888] hover:bg-[#333333] hover:text-white"
                aria-label="Remove location filter"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {filters.sort && filters.sort !== 'newest' && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#303030] bg-[#222222] py-1 pl-2.5 pr-1.5 text-xs text-[#E5E5E5]">
              Sort: {SORT_OPTIONS.find((s) => s.value === filters.sort)?.label || filters.sort}
              <button
                type="button"
                onClick={() => onChange('sort', 'newest')}
                className="rounded-full p-0.5 text-[#888888] hover:bg-[#333333] hover:text-white"
                aria-label="Reset sort"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}
        </div>

        {/* Clear All Option */}
        {hasActiveFilters && (
          <button
            type="button"
            data-testid="clear-all-btn"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F87171] transition-colors hover:text-[#EF4444] hover:underline"
          >
            <RotateCcw className="h-3 w-3" />
            Clear all filters
          </button>
        )}
      </div>

      {/* Mobile Filters Drawer / Modal */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-t-2xl border border-[#303030] bg-[#1B1B1B] p-5 shadow-2xl sm:rounded-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#303030] pb-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-[#10B981]" />
                <h3 className="text-base font-semibold text-white">Filter Opportunities</h3>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="rounded-lg p-1 text-[#777777] hover:bg-[#252525] hover:text-white"
                aria-label="Close filters"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-5 overflow-y-auto py-4">
              {/* Work Mode */}
              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#888888]">
                  Work Mode
                </label>
                <div className="flex flex-wrap gap-2">
                  {WORK_MODES.map((mode) => {
                    const isSelected = selectedWorkModes.includes(mode);
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => toggleMultiSelect('workMode', mode)}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                          isSelected
                            ? 'border-[#10B981] bg-[#10B981]/15 text-[#34D399]'
                            : 'border-[#303030] bg-[#202020] text-[#D4D4D4]'
                        }`}
                      >
                        {isSelected && <Check className="h-3.5 w-3.5" />}
                        {mode}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Experience Level */}
              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#888888]">
                  Experience Level
                </label>
                <div className="flex flex-wrap gap-2">
                  {EXPERIENCE_LEVELS.map((level) => {
                    const isSelected = selectedExperience.includes(level);
                    return (
                      <button
                        key={level}
                        type="button"
                        onClick={() => toggleMultiSelect('experienceLevel', level)}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                          isSelected
                            ? 'border-[#10B981] bg-[#10B981]/15 text-[#34D399]'
                            : 'border-[#303030] bg-[#202020] text-[#D4D4D4]'
                        }`}
                      >
                        {isSelected && <Check className="h-3.5 w-3.5" />}
                        {level}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Job Freshness */}
              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#888888]">
                  Freshness
                </label>
                <select
                  value={filters.freshness || 'any'}
                  onChange={(e) => onChange('freshness', e.target.value)}
                  className="w-full rounded-xl border border-[#303030] bg-[#202020] px-3 py-2.5 text-xs text-[#F5F5F5] outline-none"
                >
                  {FRESHNESS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Salary Range */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[#888888]">
                    Monthly Salary Range (USD)
                  </label>
                  <span className="text-[11px] text-[#777777]">$ USD / month</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#777777]">$</span>
                    <input
                      type="number"
                      min="0"
                      step="500"
                      value={minSalaryInput}
                      onChange={(e) => {
                        setMinSalaryInput(e.target.value);
                        onChange('minSalary', e.target.value);
                      }}
                      placeholder="Min"
                      className="w-full rounded-xl border border-[#303030] bg-[#202020] py-2.5 pl-7 pr-3 text-xs text-[#F5F5F5] outline-none"
                    />
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#777777]">$</span>
                    <input
                      type="number"
                      min="0"
                      step="500"
                      value={maxSalaryInput}
                      onChange={(e) => {
                        setMaxSalaryInput(e.target.value);
                        onChange('maxSalary', e.target.value);
                      }}
                      placeholder="Max"
                      className="w-full rounded-xl border border-[#303030] bg-[#202020] py-2.5 pl-7 pr-3 text-xs text-[#F5F5F5] outline-none"
                    />
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {SALARY_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => applySalaryFilter(p.min, p.max)}
                      className={`rounded-lg border px-2.5 py-1 text-xs ${
                        filters.minSalary === p.min && !filters.maxSalary
                          ? 'border-[#10B981] bg-[#10B981]/15 text-[#34D399]'
                          : 'border-[#303030] bg-[#202020] text-[#A3A3A3]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Location */}
              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#888888]">
                  Location / Region
                </label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#777777]" />
                  <input
                    type="text"
                    value={locationInput}
                    onChange={(e) => {
                      setLocationInput(e.target.value);
                      onChange('location', e.target.value);
                    }}
                    placeholder="Search location or country"
                    className="w-full rounded-xl border border-[#303030] bg-[#202020] py-2.5 pl-9 pr-3 text-xs text-[#F5F5F5] outline-none"
                  />
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {LOCATION_PRESETS.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => {
                        setLocationInput(loc);
                        onChange('location', loc);
                      }}
                      className={`rounded-lg border px-2.5 py-1 text-xs ${
                        (filters.location || '').toLowerCase() === loc.toLowerCase()
                          ? 'border-[#10B981] bg-[#10B981]/15 text-[#34D399]'
                          : 'border-[#303030] bg-[#202020] text-[#A3A3A3]'
                      }`}
                    >
                      {loc}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sort Order */}
              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#888888]">
                  Sort By
                </label>
                <select
                  value={filters.sort || 'newest'}
                  onChange={(e) => onChange('sort', e.target.value)}
                  className="w-full rounded-xl border border-[#303030] bg-[#202020] px-3 py-2.5 text-xs text-[#F5F5F5] outline-none"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between border-t border-[#303030] pt-4">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    onReset();
                    setSearchInput('');
                    setLocationInput('');
                    setMinSalaryInput('');
                    setMaxSalaryInput('');
                  }}
                  className="text-xs text-[#F87171] hover:underline"
                >
                  Reset all
                </button>
              ) : (
                <div />
              )}
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="rounded-xl bg-[#10B981] px-5 py-2.5 text-xs font-bold text-black transition-colors hover:bg-[#34D399]"
              >
                View {totalJobs} {totalJobs === 1 ? 'Role' : 'Roles'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
