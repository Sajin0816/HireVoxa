import React, { useEffect, useState, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Briefcase,
  Clock,
  DollarSign,
  MapPin,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Bookmark,
  BookmarkCheck
} from 'lucide-react';
import { api } from '../services/api';
import Badge from '../components/common/Badge';
import JobFilterToolbar from '../components/jobs/JobFilterToolbar';
import { formatSalaryBadge, formatRelativeTime } from '../utils/salaryUtils';

export default function CandidateJobsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [jobs, setJobs] = useState([]);
  const [savedJobIds, setSavedJobIds] = useState(new Set());
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getSavedJobs()
      .then((res) => {
        if (res.success && Array.isArray(res.data)) {
          setSavedJobIds(new Set(res.data.map(d => d.jobId?._id || d.jobId?.id || d.jobId)));
        }
      })
      .catch(() => {});
  }, []);

  const handleToggleSave = async (jobId, e) => {
    e.preventDefault();
    e.stopPropagation();
    const isSaved = savedJobIds.has(jobId);
    try {
      if (isSaved) {
        await api.removeSavedJob(jobId);
        setSavedJobIds((prev) => {
          const next = new Set(prev);
          next.delete(jobId);
          return next;
        });
      } else {
        await api.saveJob(jobId);
        setSavedJobIds((prev) => new Set(prev).add(jobId));
      }
    } catch (err) {
      console.error('Failed to toggle save job:', err);
    }
  };

  // Extract filters from searchParams
  const filters = useMemo(() => {
    return {
      search: searchParams.get('search') || '',
      workMode: searchParams.get('workMode') || '',
      freshness: searchParams.get('freshness') || 'any',
      minSalary: searchParams.get('minSalary') || '',
      maxSalary: searchParams.get('maxSalary') || '',
      experienceLevel: searchParams.get('experienceLevel') || '',
      location: searchParams.get('location') || '',
      employmentType: searchParams.get('employmentType') || '',
      sort: searchParams.get('sort') || 'newest',
      page: parseInt(searchParams.get('page') || '1', 10)
    };
  }, [searchParams]);

  // Update a single filter or multiple filters
  const updateFilter = (key, value) => {
    const nextParams = new URLSearchParams(searchParams);
    if (value !== undefined && value !== null && value !== '' && value !== 'any' && (key !== 'sort' || value !== 'newest')) {
      nextParams.set(key, value);
    } else {
      nextParams.delete(key);
    }
    // Always reset to page 1 on filter change
    nextParams.set('page', '1');
    setSearchParams(nextParams, { replace: true });
  };

  // Reset all filters to default
  const resetFilters = () => {
    setSearchParams({}, { replace: true });
  };

  // Handle pagination
  const setPage = (pageNumber) => {
    const nextParams = new URLSearchParams(searchParams);
    if (pageNumber > 1) {
      nextParams.set('page', String(pageNumber));
    } else {
      nextParams.delete('page');
    }
    setSearchParams(nextParams);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Fetch jobs whenever searchParams change
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    const queryParams = {
      search: filters.search || undefined,
      workMode: filters.workMode || undefined,
      freshness: filters.freshness !== 'any' ? filters.freshness : undefined,
      minSalary: filters.minSalary || undefined,
      maxSalary: filters.maxSalary || undefined,
      experienceLevel: filters.experienceLevel || undefined,
      location: filters.location || undefined,
      employmentType: filters.employmentType || undefined,
      sort: filters.sort || undefined,
      page: filters.page || 1,
      limit: 12
    };

    api.getJobs(queryParams)
      .then((res) => {
        if (active) {
          setJobs(res.data || []);
          setPagination(res.pagination || null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message || 'Unable to load jobs.');
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [filters]);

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

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-[#777777]">Marketplace</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#F5F5F5]">
          Find your next role.
        </h1>
        <p className="mt-2 text-sm text-[#A3A3A3]">
          Browse published engineering opportunities with verified requirements, transparent compensation, and timezone expectations.
        </p>
      </div>

      {/* Advanced Job Filter Toolbar */}
      <JobFilterToolbar
        filters={filters}
        onChange={updateFilter}
        onReset={resetFilters}
        totalJobs={pagination?.total ?? jobs.length}
        loading={loading}
      />

      {/* Error State */}
      {error && (
        <div className="rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/10 p-4 text-sm text-[#F87171]">
          {error}
        </div>
      )}

      {/* Loading Skeleton */}
      {loading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="animate-pulse rounded-2xl border border-[#303030] bg-[#1B1B1B] p-5 space-y-4"
            >
              <div className="flex items-start justify-between">
                <div className="h-5 w-24 rounded bg-[#2A2A2A]" />
                <div className="h-4 w-16 rounded bg-[#2A2A2A]" />
              </div>
              <div className="h-6 w-3/4 rounded bg-[#2A2A2A]" />
              <div className="h-4 w-1/2 rounded bg-[#2A2A2A]" />
              <div className="space-y-2 pt-2">
                <div className="h-3.5 w-full rounded bg-[#2A2A2A]" />
                <div className="h-3.5 w-4/5 rounded bg-[#2A2A2A]" />
              </div>
              <div className="flex gap-2 pt-2">
                <div className="h-6 w-16 rounded-full bg-[#2A2A2A]" />
                <div className="h-6 w-20 rounded-full bg-[#2A2A2A]" />
                <div className="h-6 w-14 rounded-full bg-[#2A2A2A]" />
              </div>
            </div>
          ))}
        </div>
      ) : jobs.length === 0 ? (
        /* Empty State */
        <div className="rounded-2xl border border-dashed border-[#383838] bg-[#171717]/50 p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#303030] bg-[#202020] text-[#777777]">
            <SlidersHorizontal className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-[#F5F5F5]">
            No published roles match your filters.
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-xs text-[#888888]">
            {hasActiveFilters
              ? 'Try adjusting your work mode, salary range, or experience filters to see more results.'
              : 'There are currently no open positions listed. Please check back soon.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-5 inline-flex items-center gap-2 rounded-xl border border-[#3A3A3A] bg-[#222222] px-4 py-2 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-[#555555] hover:bg-[#2A2A2A]"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#10B981]" />
              Clear all filters
            </button>
          )}
        </div>
      ) : (
        /* Job Cards Grid */
        <div className="grid gap-4 lg:grid-cols-2">
          {jobs.map((job) => {
            // Determine work arrangement badge
            const workMode =
              job.workArrangement ||
              (job.locationRequirement?.toLowerCase().includes('remote')
                ? 'Remote'
                : job.locationRequirement?.toLowerCase().includes('hybrid')
                ? 'Hybrid'
                : 'On-site');

            const formattedSalary = formatSalaryBadge(job.budgetRange);
            const relativeTime = formatRelativeTime(job.createdAt);

            return (
              <Link
                to={`/candidate/jobs/${job._id}`}
                key={job._id}
                className="group flex flex-col justify-between rounded-2xl border border-[#303030] bg-[#1B1B1B] p-5 transition-all duration-150 hover:border-[#606060] hover:shadow-lg"
              >
                <div>
                  {/* Top Badges: Status, Work Mode, Freshness */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="open" size="sm">
                        Published
                      </Badge>

                      {workMode && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#353535] bg-[#222222] px-2.5 py-0.5 text-xs font-medium text-[#D4D4D4]">
                          <Briefcase className="h-3 w-3 text-[#10B981]" />
                          {workMode}
                        </span>
                      )}

                      {formattedSalary && formattedSalary !== 'Compensation undisclosed' && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#10B981]/25 bg-[#10B981]/10 px-2.5 py-0.5 text-xs font-semibold text-[#34D399]">
                          <DollarSign className="h-3 w-3" />
                          {formattedSalary}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1.5 text-xs text-[#777777]">
                        <Clock className="h-3 w-3" />
                        <span>{relativeTime}</span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleToggleSave(job._id || job.id, e)}
                        title={savedJobIds.has(job._id || job.id) ? "Remove bookmark" : "Save job"}
                        className="p-1 rounded-md text-[#777777] hover:text-[#10B981] hover:bg-[#10B981]/10 transition-colors"
                      >
                        {savedJobIds.has(job._id || job.id) ? (
                          <BookmarkCheck className="h-4 w-4 text-[#10B981]" />
                        ) : (
                          <Bookmark className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Title & Department / Location Info */}
                  <div className="mt-3.5 flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-semibold text-[#F5F5F5] transition-colors group-hover:text-white">
                        {job.title}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#888888]">
                        {job.department && <span>{job.department}</span>}
                        {job.department && <span>·</span>}
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-[#777777]" />
                          {job.locationRequirement || 'Remote'}
                        </span>
                        <span>·</span>
                        <span>{job.employmentType || 'Full-Time'}</span>
                      </div>
                    </div>
                    <div className="rounded-xl border border-transparent p-2 text-[#777777] transition-all group-hover:border-[#404040] group-hover:bg-[#242424] group-hover:text-white">
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </div>

                  {/* Description Snippet */}
                  <p className="mt-3.5 line-clamp-2 text-sm leading-6 text-[#A3A3A3]">
                    {job.description}
                  </p>

                  {/* Required Skills Chips */}
                  {job.requiredSkills && job.requiredSkills.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {job.requiredSkills.slice(0, 5).map((skill) => (
                        <span
                          key={skill}
                          className="rounded-lg border border-[#303030] bg-[#222222] px-2.5 py-1 text-[11px] font-medium text-[#B5B5B5]"
                        >
                          {skill}
                        </span>
                      ))}
                      {job.requiredSkills.length > 5 && (
                        <span className="rounded-lg border border-transparent px-1.5 py-1 text-[11px] text-[#777777]">
                          +{job.requiredSkills.length - 5} more
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Card Footer: Experience & Timezone details */}
                <div className="mt-5 flex items-center justify-between border-t border-[#262626] pt-4 text-xs text-[#888888]">
                  <span className="font-medium text-[#A3A3A3]">
                    {job.seniority ? `${job.seniority} · ` : ''}
                    {job.minimumExperience || 0}+ years exp
                  </span>
                  <span className="truncate max-w-[200px] text-right text-[#777777]">
                    {job.timeZoneOverlapRequirements || 'Timezone details in role'}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Pagination Controls */}
      {pagination && pagination.pages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-4">
          <button
            type="button"
            disabled={filters.page <= 1}
            onClick={() => setPage(filters.page - 1)}
            className="rounded-full border border-[#303030] bg-[#1B1B1B] px-4 py-2 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-[#505050] hover:text-white disabled:pointer-events-none disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-xs text-[#888888]">
            Page {pagination.page} of {pagination.pages}
          </span>
          <button
            type="button"
            disabled={filters.page >= pagination.pages}
            onClick={() => setPage(filters.page + 1)}
            className="rounded-full border border-[#303030] bg-[#1B1B1B] px-4 py-2 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-[#505050] hover:text-white disabled:pointer-events-none disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
