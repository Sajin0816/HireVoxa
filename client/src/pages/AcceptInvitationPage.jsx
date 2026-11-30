import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation, useParams, Link } from 'react-router-dom';
import { Shield, KeyRound, User, Lock, Mail, AlertCircle, CheckCircle2, ArrowRight, Loader2 } from 'lucide-react';
import { apiRequest } from '../services/api';

export default function AcceptInvitationPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();

  const [token, setToken] = useState('');
  const [validating, setValidating] = useState(true);
  const [validationError, setValidationError] = useState('');
  const [invitationDetails, setInvitationDetails] = useState(null);

  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const tokenExtractedRef = useRef(false);

  // Set Referrer-Policy: no-referrer, extract token, and validate against backend
  useEffect(() => {
    let metaTag = document.querySelector('meta[name="referrer"]');
    let created = false;
    if (!metaTag) {
      metaTag = document.createElement('meta');
      metaTag.name = 'referrer';
      metaTag.content = 'no-referrer';
      document.head.appendChild(metaTag);
      created = true;
    } else {
      metaTag.content = 'no-referrer';
    }

    if (!tokenExtractedRef.current) {
      let extractedToken = '';

      if (params.token) {
        extractedToken = params.token;
      }
      if (!extractedToken && location.hash) {
        const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
        extractedToken = hashParams.get('token') || '';
      }
      if (!extractedToken && location.search) {
        const searchParams = new URLSearchParams(location.search);
        extractedToken = searchParams.get('token') || '';
      }

      tokenExtractedRef.current = true;

      if (!extractedToken) {
        setValidating(false);
        setValidationError('Invalid or missing invitation token. Please request a new invitation link.');
        return;
      }

      setToken(extractedToken);

      // Strip token from browser address bar immediately to prevent shoulder-surfing and referrer leakage
      const cleanPath = location.pathname.replace(/\/+$/, '');
      window.history.replaceState({}, document.title, cleanPath);

      // Validate invitation token with backend
      (async () => {
        try {
          const res = await apiRequest('/admin/invitations/validate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: extractedToken })
          });
          if (res?.valid && res?.invitation) {
            setInvitationDetails(res.invitation);
          } else {
            setValidationError(res?.message || 'Invalid or expired invitation link.');
          }
        } catch (err) {
          setValidationError(err?.message || 'Invalid or expired invitation link.');
        } finally {
          setValidating(false);
        }
      })();
    }

    return () => {
      if (created && metaTag && metaTag.parentNode) {
        metaTag.parentNode.removeChild(metaTag);
      }
    };
  }, [location, params]);

  // Password complexity rules (enforcing stricter existing policy: >=10 chars, digit, special char)
  const hasMinLength = password.length >= 10;
  const hasDigit = /\d/.test(password);
  const hasSpecial = /[!@#$%^&*(),.?":{}|<>]/.test(password);
  const isPasswordValid = hasMinLength && hasDigit && hasSpecial;
  const passwordsMatch = Boolean(password && password === confirmPassword);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!token) {
      setError('Invalid or expired invitation token.');
      return;
    }

    if (!isPasswordValid) {
      setError('Password must be at least 10 characters long and contain at least one digit and one special character.');
      return;
    }

    if (!passwordsMatch) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);

    try {
      await apiRequest('/admin/invitations/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          name: name.trim() || undefined,
          password,
          confirmPassword
        })
      });

      setIsSuccess(true);
      setTimeout(() => {
        navigate('/login', { replace: true });
      }, 1800);
    } catch (err) {
      setError(err?.message || 'Invalid or expired invitation token.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const roleLabel = invitationDetails?.role
    ? invitationDetails.role.replace(/_/g, ' ')
    : '';

  return (
    <div className="min-h-screen bg-[#090909] text-white flex flex-col justify-center items-center px-4 py-12 font-sans selection:bg-emerald-500/30">
      <div className="w-full max-w-md">
        {/* Brand Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 mb-4 shadow-lg shadow-emerald-500/5">
            <Shield className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Accept Administrator Invitation</h1>
          <p className="text-sm text-zinc-400 mt-2">
            Activate your HireVoxa administrative account and set your password.
          </p>
        </div>

        {/* Card */}
        <div className="bg-[#121212] border border-[#262626] rounded-2xl p-6 sm:p-8 shadow-2xl backdrop-blur relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500" />

          {validating ? (
            <div className="py-10 text-center space-y-3">
              <Loader2 className="w-7 h-7 animate-spin text-emerald-400 mx-auto" />
              <p className="text-sm text-zinc-400">Verifying your secure invitation link...</p>
            </div>
          ) : validationError ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/30 mx-auto flex items-center justify-center">
                <AlertCircle className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-semibold text-white">Invitation Unavailable</h2>
              <p className="text-sm text-zinc-400 leading-relaxed">{validationError}</p>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1F1F1F] hover:bg-[#2A2A2A] text-white text-sm font-medium transition-colors"
              >
                Return to Login
              </Link>
            </div>
          ) : isSuccess ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 mx-auto flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-semibold text-white">Account Created Successfully</h2>
              <p className="text-sm text-zinc-400">
                Your administrator account has been activated. Redirecting to the login page...
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Assigned Role Banner */}
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-emerald-400/80 font-semibold">
                    Assigned Role
                  </p>
                  <p className="text-sm font-semibold text-emerald-300 capitalize">{roleLabel}</p>
                </div>
                {invitationDetails?.expiresAt && (
                  <div className="text-right">
                    <p className="text-[11px] text-zinc-400">Expires</p>
                    <p className="text-xs text-zinc-300">
                      {new Date(invitationDetails.expiresAt).toLocaleString()}
                    </p>
                  </div>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span className="leading-relaxed">{error}</span>
                </div>
              )}

              {/* Invited Email (Read-only) */}
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="email"
                    readOnly
                    value={invitationDetails?.email || ''}
                    className="w-full bg-[#151515] border border-[#242424] rounded-lg pl-10 pr-4 py-2.5 text-sm text-zinc-300 cursor-not-allowed focus:outline-none"
                  />
                </div>
              </div>

              {/* Full Name */}
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Full Name <span className="text-zinc-500 font-normal">(Optional)</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Elena Rostova"
                    className="w-full bg-[#181818] border border-[#2A2A2A] rounded-lg pl-10 pr-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Password <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 10 characters"
                    className="w-full bg-[#181818] border border-[#2A2A2A] rounded-lg pl-10 pr-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>

                {/* Password Strength Checklist */}
                <div className="mt-2.5 space-y-1 text-[11px] text-zinc-400">
                  <div className={`flex items-center gap-1.5 ${hasMinLength ? 'text-emerald-400' : 'text-zinc-500'}`}>
                    <span className="w-1.5 h-1.5 rounded-full bg-current" />
                    <span>Minimum 10 characters</span>
                  </div>
                  <div className={`flex items-center gap-1.5 ${hasDigit ? 'text-emerald-400' : 'text-zinc-500'}`}>
                    <span className="w-1.5 h-1.5 rounded-full bg-current" />
                    <span>At least one number (0-9)</span>
                  </div>
                  <div className={`flex items-center gap-1.5 ${hasSpecial ? 'text-emerald-400' : 'text-zinc-500'}`}>
                    <span className="w-1.5 h-1.5 rounded-full bg-current" />
                    <span>At least one special character (!@#$%^&*)</span>
                  </div>
                </div>
              </div>

              {/* Confirm Password */}
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Confirm Password <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full bg-[#181818] border border-[#2A2A2A] rounded-lg pl-10 pr-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isSubmitting || !isPasswordValid || !passwordsMatch}
                className="w-full mt-2 py-3 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-sm transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-500/20"
              >
                {isSubmitting ? (
                  <span>Creating Account...</span>
                ) : (
                  <>
                    <span>Create Account</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="mt-8 text-center text-xs text-zinc-500">
          Already have an account?{' '}
          <Link to="/login" className="text-zinc-400 hover:text-white underline">
            Log in
          </Link>
        </div>
      </div>
    </div>
  );
}
