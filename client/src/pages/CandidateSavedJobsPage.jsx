import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, BookmarkCheck, Briefcase, MapPin, DollarSign, Calendar, ExternalLink, Trash2, ArrowRight, Loader2 } from 'lucide-react';
import Button from '../components/common/Button';
import { api } from '../services/api';

export default function CandidateSavedJobsPage() {
  const [savedJobs, setSavedJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [removingId, setRemovingId] = useState(null);
  const [error, setError] = useState('');

  const loadSavedJobs = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await api.getSavedJobs();
      if (res.success && Array.isArray(res.data)) {
        setSavedJobs(res.data);
      }
    } catch (err) {
      setError(err.message || 'Failed to load saved jobs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSavedJobs();
  }, []);

  const handleRemove = async (jobId, e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      setRemovingId(jobId);
      await api.removeSavedJob(jobId);
      setSavedJobs((prev) => prev.filter((item) => (item.jobId?._id || item.jobId?.id || item.jobId) !== jobId));
    } catch (err) {
      console.error('Failed to remove saved job:', err);
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-5 border-b border-[#303030] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Bookmark className="w-6 h-6 text-[#10B981]" />
            <h1 className="text-2xl font-bold text-[#F5F5F5] tracking-tight">Saved Jobs</h1>
          </div>
          <p className="text-sm text-[#A3A3A3] mt-1.5">
            Keep track of open engineering requisitions and review positions before applying.
          </p>
        </div>
        <Link to="/candidate/jobs">
          <Button variant="secondary" size="sm" icon={Briefcase} className="text-xs">
            Browse All Jobs
          </Button>
        </Link>
      </div>

      {error && (
        <div className="p-4 bg-[#EF4444]/15 border border-[#EF4444]/30 rounded-2xl text-sm text-[#EF4444]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 text-[#10B981] animate-spin" />
        </div>
      ) : savedJobs.length === 0 ? (
        <div className="bg-[#171717] border border-[#303030] rounded-2xl p-12 text-center max-w-xl mx-auto shadow-lg">
          <div className="w-14 h-14 bg-[#202020] border border-[#303030] rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Bookmark className="w-7 h-7 text-[#777777]" />
          </div>
          <h3 className="text-lg font-bold text-[#F5F5F5] mb-2">No Saved Jobs Yet</h3>
          <p className="text-sm text-[#A3A3A3] mb-6 leading-relaxed">
            Bookmark interesting tech roles from the job directory to quickly review, compare, and apply later.
          </p>
          <Link to="/candidate/jobs">
            <Button variant="primary" size="md" icon={ArrowRight} className="font-semibold text-xs">
              Explore Open Positions
            </Button>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {savedJobs.map((item) => {
            const job = item.jobId;
            if (!job) return null;
            const jobId = job._id || job.id;
            const isRemoving = removingId === jobId;

            return (
              <div
                key={item._id || jobId}
                className="bg-[#171717] border border-[#303030] hover:border-[#404040] rounded-2xl p-5 flex flex-col justify-between transition-all duration-200 group shadow-lg"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <h3 className="font-bold text-base text-[#F5F5F5] group-hover:text-white transition-colors">
                        <Link to={`/candidate/jobs/${jobId}`} className="hover:underline">
                          {job.title}
                        </Link>
                      </h3>
                      <p className="text-xs text-[#A3A3A3] mt-0.5 font-medium">{job.companyName || 'Verified Tech Employer'}</p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => handleRemove(jobId, e)}
                      disabled={isRemoving}
                      title="Remove from saved jobs"
                      className="p-2 rounded-xl text-[#777777] hover:text-[#EF4444] hover:bg-[#EF4444]/10 transition-colors"
                    >
                      {isRemoving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-y-2 gap-x-4 text-xs text-[#A3A3A3] mb-4">
                    {job.location && (
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#777777]" />
                        {job.location}
                      </span>
                    )}
                    {job.salary && (
                      <span className="flex items-center gap-1 text-[#10B981]">
                        <DollarSign className="w-3.5 h-3.5" />
                        {job.salary}
                      </span>
                    )}
                    {job.type && (
                      <span className="px-2.5 py-0.5 bg-[#202020] border border-[#303030] rounded-md text-[11px]">
                        {job.type}
                      </span>
                    )}
                  </div>

                  {job.skills && Array.isArray(job.skills) && job.skills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-4">
                      {job.skills.slice(0, 5).map((skill, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 bg-[#222222] text-[#D4D4D4] rounded-md text-[11px] font-mono border border-[#303030]"
                        >
                          {skill}
                        </span>
                      ))}
                      {job.skills.length > 5 && (
                        <span className="text-[11px] text-[#777777] self-center">
                          +{job.skills.length - 5} more
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-[#262626] flex items-center justify-between">
                  <span className="text-[11px] text-[#777777]">
                    Saved on {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                  <Link to={`/candidate/jobs/${jobId}`}>
                    <Button variant="secondary" size="sm" icon={ExternalLink} className="text-xs">
                      View Position
                    </Button>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
