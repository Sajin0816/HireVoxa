import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Lock, CheckCircle2, AlertCircle, ArrowLeft, Loader2, Eye, EyeOff } from 'lucide-react';
import Button from '../components/common/Button';
import FieldError from '../components/common/FieldError';
import { getInputErrorClass } from '../utils/validation';
import { api } from '../services/api';

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const passwordRef = useRef(null);
  const confirmPasswordRef = useRef(null);

  useEffect(() => {
    // Read token from URL fragment (#token=...) or query param (?token=...)
    let extracted = '';
    const hash = window.location.hash;
    if (hash && hash.includes('token=')) {
      const match = hash.match(/token=([a-fA-F0-9]+)/);
      if (match) extracted = match[1];
    }
    if (!extracted) {
      extracted = searchParams.get('token') || '';
    }
    setToken(extracted);
  }, [searchParams]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const errs = {};

    if (!password || password.length < 8) {
      errs.password = 'Password must be at least 8 characters long.';
    }
    if (password !== confirmPassword) {
      errs.confirmPassword = 'Passwords do not match.';
    }

    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    if (!token) {
      setError('Password reset token is missing or invalid. Please request a new link.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.resetPassword({ token, password });
      if (res.success) {
        setSuccess(true);
      }
    } catch (err) {
      setError(err.message || 'Failed to reset password. The link may have expired.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090909] text-[#F5F5F5] flex flex-col justify-center items-center px-4 py-12">
      <Link to="/" className="flex items-center justify-center mb-8 transition-opacity hover:opacity-90">
        <img
          src="/images/gitnexus-logo.png"
          alt="GitNexus — Engineering Talent, Amplified"
          className="h-10 md:h-12 w-auto object-contain"
        />
      </Link>

      <div className="w-full max-w-md bg-[#171717] border border-[#303030] rounded-2xl p-8 shadow-xl">
        {success ? (
          <div className="text-center py-4">
            <CheckCircle2 className="w-12 h-12 text-[#10B981] mx-auto mb-3" />
            <h2 className="text-xl font-bold text-[#F5F5F5]">Password Reset Complete</h2>
            <p className="text-xs text-[#A3A3A3] mt-2 leading-relaxed">
              Your password has been securely updated and all previous sessions have been invalidated. You can now sign in with your new password.
            </p>
            <div className="mt-6">
              <Link to="/login">
                <Button variant="primary" size="md" className="w-full text-xs font-semibold py-2.5">
                  Sign In to Workspace
                </Button>
              </Link>
            </div>
          </div>
        ) : !token ? (
          <div className="text-center py-4">
            <AlertCircle className="w-12 h-12 text-[#EF4444] mx-auto mb-3" />
            <h2 className="text-xl font-bold text-[#F5F5F5]">Invalid or Missing Reset Link</h2>
            <p className="text-xs text-[#A3A3A3] mt-2 leading-relaxed">
              This password reset link is invalid or incomplete. Please request a fresh reset link.
            </p>
            <div className="mt-6">
              <Link to="/forgot-password">
                <Button variant="secondary" size="md" className="w-full text-xs">
                  Request New Reset Link
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-6">
              <h1 className="text-2xl font-bold text-[#F5F5F5] tracking-tight">Create New Password</h1>
              <p className="text-xs text-[#A3A3A3] mt-1.5">
                Set a strong, unique password for your GitNexus workspace account.
              </p>
            </div>

            {error && (
              <div className="mb-4 p-3 bg-[#EF4444]/15 border border-[#EF4444]/30 rounded-xl flex items-center gap-2 text-xs text-[#EF4444]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form noValidate onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="new-password" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                  New Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#777777] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="new-password"
                    ref={passwordRef}
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: '' }));
                    }}
                    placeholder="At least 8 characters"
                    className={`w-full bg-[#202020] border ${getInputErrorClass(
                      fieldErrors.password
                    )} rounded-xl pl-10 pr-10 py-2.5 text-xs text-[#F5F5F5] placeholder-[#777777] focus:outline-none transition-colors`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#777777] hover:text-[#A3A3A3]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <FieldError error={fieldErrors.password} />
              </div>

              <div>
                <label htmlFor="confirm-password" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#777777] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="confirm-password"
                    ref={confirmPasswordRef}
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (fieldErrors.confirmPassword) setFieldErrors((prev) => ({ ...prev, confirmPassword: '' }));
                    }}
                    placeholder="Re-enter your new password"
                    className={`w-full bg-[#202020] border ${getInputErrorClass(
                      fieldErrors.confirmPassword
                    )} rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-[#F5F5F5] placeholder-[#777777] focus:outline-none transition-colors`}
                  />
                </div>
                <FieldError error={fieldErrors.confirmPassword} />
              </div>

              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={loading}
                className="w-full font-semibold text-xs py-2.5 inline-flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Reset Password & Sign In
              </Button>
            </form>

            <div className="mt-6 text-center">
              <Link to="/login" className="text-xs text-[#A3A3A3] hover:text-[#F5F5F5] transition-colors inline-flex items-center gap-1.5">
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Sign In
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
