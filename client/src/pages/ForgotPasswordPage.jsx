import React, { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import Button from '../components/common/Button';
import FieldError from '../components/common/FieldError';
import { isValidEmail, getInputErrorClass } from '../utils/validation';
import { Mail, CheckCircle2, ArrowLeft, Loader2, AlertCircle } from 'lucide-react';
import { api } from '../services/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const emailInputRef = useRef(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setApiError('');
    const trimmed = email.trim();
    if (!trimmed) {
      setEmailError('Please enter your work email.');
      emailInputRef.current?.focus();
      return;
    }
    if (!isValidEmail(trimmed)) {
      setEmailError('Please enter a valid email address.');
      emailInputRef.current?.focus();
      return;
    }

    setEmailError('');
    setLoading(true);

    try {
      await api.forgotPassword(trimmed);
      setSubmitted(true);
    } catch (err) {
      setApiError(err.message || 'Unable to submit password reset request. Please try again.');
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
        {submitted ? (
          <div className="text-center py-4">
            <CheckCircle2 className="w-12 h-12 text-[#10B981] mx-auto mb-3" />
            <h2 className="text-xl font-bold text-[#F5F5F5]">Password Reset Email Sent</h2>
            <p className="text-xs text-[#A3A3A3] mt-2 leading-relaxed">
              If an account with <strong className="text-[#F5F5F5]">{email}</strong> exists, we have sent instructions to reset your password.
            </p>
            <div className="mt-6">
              <Link to="/login">
                <Button variant="secondary" size="md" icon={ArrowLeft} className="w-full text-xs">
                  Back to Sign In
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-6">
              <h1 className="text-2xl font-bold text-[#F5F5F5] tracking-tight">Reset password</h1>
              <p className="text-xs text-[#A3A3A3] mt-1.5">
                Enter your email address to receive password reset instructions.
              </p>
            </div>

            {apiError && (
              <div className="mb-4 p-3 bg-[#EF4444]/15 border border-[#EF4444]/30 rounded-xl flex items-center gap-2 text-xs text-[#EF4444]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{apiError}</span>
              </div>
            )}

            <form noValidate onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="reset-email" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Work Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#777777] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="reset-email"
                    ref={emailInputRef}
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (emailError) setEmailError('');
                      if (apiError) setApiError('');
                    }}
                    aria-invalid={!!emailError}
                    aria-describedby={emailError ? 'reset-email-error' : undefined}
                    placeholder="Enter your email address"
                    className={`w-full bg-[#202020] border ${getInputErrorClass(
                      emailError
                    )} rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-[#F5F5F5] placeholder-[#777777] focus:outline-none transition-colors`}
                  />
                </div>
                <FieldError id="reset-email-error" error={emailError} />
              </div>

              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={loading}
                className="w-full font-semibold text-xs py-2.5 inline-flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Send Reset Link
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
