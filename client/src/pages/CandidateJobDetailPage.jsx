import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, FileText, Send, Bookmark, BookmarkCheck, Loader2 } from 'lucide-react';
import { api } from '../services/api';
import Badge from '../components/common/Badge';
import Button from '../components/common/Button';

export default function CandidateJobDetailPage() {
  const { jobId } = useParams();
  const [job, setJob] = useState(null);
  const [profile, setProfile] = useState(null);
  const [resume, setResume] = useState(null);
  const [application, setApplication] = useState(null);
  const [note, setNote] = useState('');
  const [isSaved, setIsSaved] = useState(false);
  const [savingBookmark, setSavingBookmark] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    Promise.all([
      api.getJobById(jobId),
      api.getMyProfile(),
      api.getMyResume(),
      api.getApplications(),
      api.getSavedJobs()
    ])
      .then(([jobRes, profileRes, resumeRes, appsRes, savedRes]) => {
        setJob(jobRes.data);
        setProfile(profileRes.data);
        setResume(resumeRes.data);
        setApplication((appsRes.data || []).find((item) => item.jobId === jobId || item.job?._id === jobId));
        if (savedRes?.success && Array.isArray(savedRes.data)) {
          const matched = savedRes.data.some((item) => (item.jobId?._id || item.jobId?.id || item.jobId) === jobId);
          setIsSaved(matched);
        }
      })
      .catch((err) => setError(err.message || 'Unable to load this job.'))
      .finally(() => setLoading(false));
  }, [jobId]);

  const toggleBookmark = async () => {
    setSavingBookmark(true);
    try {
      if (isSaved) {
        await api.removeSavedJob(jobId);
        setIsSaved(false);
      } else {
        await api.saveJob(jobId);
        setIsSaved(true);
      }
    } catch (err) {
      console.error('Bookmark toggle error:', err);
    } finally {
      setSavingBookmark(false);
    }
  };

  const apply = async () => {
    setSubmitting(true);
    setError('');
    try {
      const res = await api.submitApplication(jobId, {
        resumeId: resume?._id || null,
        coverNote: note
      });
      setApplication(res.data);
      setSuccess('Your application was submitted and is now tracked in your workspace.');
    } catch (err) {
      setError(err.message || 'Unable to submit application.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="py-20 text-center text-sm text-[#777777]">Loading role details…</div>;
  if (error && !job) {
    return (
      <div className="space-y-4">
        <Link to="/candidate/jobs" className="inline-flex items-center gap-2 text-xs text-[#A3A3A3]">
          <ArrowLeft className="h-4 w-4" /> Back to jobs
        </Link>
        <div className="rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/10 p-4 text-sm text-[#F87171]">{error}</div>
      </div>
    );
  }

  const canApply = (profile?.completeness || 0) === 100;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex items-center justify-between">
        <Link to="/candidate/jobs" className="inline-flex items-center gap-2 text-xs text-[#A3A3A3] hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Back to jobs
        </Link>
        <Button
          variant="secondary"
          size="sm"
          onClick={toggleBookmark}
          disabled={savingBookmark}
          icon={isSaved ? BookmarkCheck : Bookmark}
          className={`text-xs ${isSaved ? 'text-[#10B981] border-[#10B981]/40' : ''}`}
        >
          {savingBookmark ? 'Updating…' : isSaved ? 'Saved Role' : 'Save Role'}
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <article className="rounded-2xl border border-[#303030] bg-[#1B1B1B] p-6 sm:p-8">
          <div className="flex items-center justify-between">
            <Badge variant="open">Published role</Badge>
            {job.salary && (
              <span className="text-sm font-semibold text-[#10B981] font-mono">{job.salary}</span>
            )}
          </div>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-[#F5F5F5]">{job.title}</h1>
          <p className="mt-2 text-sm text-[#888888]">
            {job.companyName || 'Verified Tech Organization'} · {job.department || 'Engineering'} · {job.employmentType || 'Full-Time'} · {job.locationRequirement || 'Remote'}
          </p>

          <div className="mt-7 flex flex-wrap gap-2">
            {(job.requiredSkills || []).map((skill) => (
              <span key={skill} className="rounded-full border border-[#303030] bg-[#202020] px-3 py-1.5 text-xs text-[#D4D4D4]">
                {skill}
              </span>
            ))}
          </div>

          <div className="mt-8 border-t border-[#303030] pt-6">
            <h2 className="text-lg font-semibold text-[#F5F5F5]">About the role</h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[#B5B5B5]">{job.description}</p>
          </div>

          <div className="mt-8 border-t border-[#303030] pt-6">
            <h2 className="text-lg font-semibold text-[#F5F5F5]">Requirements</h2>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-[#777777]">Experience</dt>
                <dd className="mt-1 text-sm text-[#D4D4D4]">{job.minimumExperience || 0}+ years</dd>
              </div>
              <div>
                <dt className="text-xs text-[#777777]">Timezone overlap</dt>
                <dd className="mt-1 text-sm text-[#D4D4D4]">{job.timeZoneOverlapRequirements || 'Discussed during process'}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#777777]">Compensation</dt>
                <dd className="mt-1 text-sm text-[#D4D4D4]">{job.budgetRange || job.salary || 'Competitive market rate'}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#777777]">Work arrangement</dt>
                <dd className="mt-1 text-sm text-[#D4D4D4]">{job.workArrangement || job.locationRequirement || 'Remote'}</dd>
              </div>
            </dl>
          </div>
        </article>

        <aside className="h-fit rounded-2xl border border-[#303030] bg-[#1B1B1B] p-5 lg:sticky lg:top-24">
          <h2 className="text-lg font-semibold text-[#F5F5F5]">Apply for this role</h2>
          {success ? (
            <div className="mt-5 rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 p-4 text-sm text-[#34D399]">
              <CheckCircle2 className="mb-2 h-5 w-5" />
              {success}
              <Link to="/candidate/applications" className="mt-3 block font-semibold text-white underline">
                View my applications
              </Link>
            </div>
          ) : application ? (
            <div className="mt-5 rounded-xl border border-[#303030] bg-[#202020] p-4">
              <CheckCircle2 className="h-5 w-5 text-[#34D399]" />
              <p className="mt-3 text-sm font-semibold text-[#F5F5F5]">Already applied</p>
              <p className="mt-1 text-xs text-[#888888]">Current status: {application.status}</p>
              <Link to={`/candidate/applications/${application._id}`} className="mt-4 block text-xs font-semibold text-[#10B981] underline">
                View application
              </Link>
            </div>
          ) : (
            <>
              {!canApply && (
                <div className="mt-4 rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/10 p-3 text-xs leading-5 text-[#FBBF24]">
                  Complete your profile before applying.{' '}
                  <Link to="/candidate/profile" className="font-semibold underline">
                    Update profile
                  </Link>
                </div>
              )}
              {!resume && (
                <div className="mt-4 rounded-xl border border-[#303030] bg-[#202020] p-3 text-xs leading-5 text-[#A3A3A3]">
                  A resume is optional for this application, but adding one can help the hiring team review your experience.{' '}
                  <Link to="/candidate/resume" className="font-semibold text-white underline">
                    Upload resume
                  </Link>
                </div>
              )}
              <label className="mt-5 block">
                <span className="mb-1.5 block text-xs font-medium text-[#A3A3A3]">Message to the hiring team (optional)</span>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={5}
                  maxLength={4000}
                  placeholder="Share context about your interest or relevant experience."
                  className="w-full resize-y rounded-xl border border-[#303030] bg-[#202020] p-3 text-sm text-[#F5F5F5] outline-none focus:border-[#666666]"
                />
              </label>
              {error && <p className="mt-3 text-xs text-[#F87171]">{error}</p>}
              <Button onClick={apply} loading={submitting} disabled={!canApply} className="mt-5 w-full" icon={Send}>
                Submit application
              </Button>
              <p className="mt-3 flex items-center gap-2 text-[11px] text-[#777777]">
                <FileText className="h-3.5 w-3.5" /> Your application is private to this hiring organization.
              </p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
