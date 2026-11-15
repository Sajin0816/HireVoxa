import React, { useState, useEffect, useRef } from 'react';
import FieldError from '../components/common/FieldError';
import { isValidEmail, getInputErrorClass, focusFirstError } from '../utils/validation';
import { Settings, Shield, Bell, User, CheckCircle2, AlertCircle, Lock, Loader2 } from 'lucide-react';
import Button from '../components/common/Button';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

export default function SettingsPage() {
  const { user, login } = useAuth();
  const [profile, setProfile] = useState({
    name: user?.name || '',
    email: user?.email || '',
    company: user?.companyName || '',
    role: user?.role || ''
  });

  const [notifications, setNotifications] = useState({
    newCandidates: true,
    interviewReminders: true,
    weeklyReport: false
  });

  const [passwords, setPasswords] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [passwordNotice, setPasswordNotice] = useState(false);
  const [errors, setErrors] = useState({});

  const nameRef = useRef(null);
  const emailRef = useRef(null);
  const currentPasswordRef = useRef(null);
  const newPasswordRef = useRef(null);

  useEffect(() => {
    let isMounted = true;
    api.getUserSettings()
      .then((res) => {
        if (!isMounted) return;
        if (res.success && res.settings) {
          setProfile({
            name: res.settings.name || '',
            email: res.settings.email || '',
            company: res.settings.companyName || '',
            role: res.settings.role || ''
          });
          if (res.settings.notificationPreferences) {
            setNotifications({
              newCandidates: res.settings.notificationPreferences.newCandidates ?? true,
              interviewReminders: res.settings.notificationPreferences.interviewReminders ?? true,
              weeklyReport: res.settings.notificationPreferences.weeklyReport ?? false
            });
          }
        }
      })
      .catch((err) => {
        if (isMounted) console.warn('[Settings load fallback]', err.message);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => { isMounted = false; };
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSavedNotice(false);

    const errs = {};
    if (!profile.name?.trim()) {
      errs.name = 'Please enter your full name.';
    }
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      focusFirstError(errs, { name: nameRef, email: emailRef });
      return;
    }

    setSaving(true);
    try {
      const res = await api.updateUserSettings({
        name: profile.name.trim(),
        companyName: profile.company.trim(),
        notificationPreferences: notifications
      });

      if (res.success) {
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 4000);
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setPasswordNotice(false);

    const errs = {};
    if (!passwords.currentPassword) {
      errs.currentPassword = 'Enter your current password.';
    }
    if (!passwords.newPassword || passwords.newPassword.length < 8) {
      errs.newPassword = 'New password must be at least 8 characters long.';
    }
    if (passwords.newPassword !== passwords.confirmPassword) {
      errs.confirmPassword = 'Passwords do not match.';
    }

    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      focusFirstError(errs, { currentPassword: currentPasswordRef, newPassword: newPasswordRef });
      return;
    }

    setSaving(true);
    try {
      const res = await api.updateUserSettings({
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword
      });

      if (res.success) {
        setPasswordNotice(true);
        setPasswords({ currentPassword: '', newPassword: '', confirmPassword: '' });
        setTimeout(() => setPasswordNotice(false), 4000);
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to change password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-5 border-b border-[#303030]">
        <div className="flex items-center gap-2.5">
          <Settings className="w-6 h-6 text-[#F5F5F5]" />
          <h1 className="text-2xl font-bold text-[#F5F5F5] tracking-tight">Platform Settings</h1>
        </div>
        <p className="text-sm text-[#A3A3A3] mt-1.5">
          Configure recruitment workspace preferences, team details, and notification alerts.
        </p>
      </div>

      {savedNotice && (
        <div className="p-4 bg-[#10B981]/15 border border-[#10B981]/30 rounded-2xl flex items-center gap-2.5 text-sm text-[#10B981]">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>Workspace preferences saved successfully and persisted.</span>
        </div>
      )}

      {passwordNotice && (
        <div className="p-4 bg-[#10B981]/15 border border-[#10B981]/30 rounded-2xl flex items-center gap-2.5 text-sm text-[#10B981]">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>Password changed successfully. Active sessions updated.</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 bg-[#EF4444]/15 border border-[#EF4444]/30 rounded-2xl flex items-center gap-2.5 text-sm text-[#EF4444]">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Profile Form */}
      <div className="bg-[#171717] border border-[#303030] rounded-2xl p-7 shadow-lg">
        <h3 className="text-lg font-bold text-[#F5F5F5] mb-5 flex items-center gap-2.5">
          <User className="w-5 h-5 text-[#F5F5F5]" />
          <span>Account Profile</span>
        </h3>

        <form noValidate onSubmit={handleSaveProfile} className="space-y-5 max-w-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor="settings-name" className="block text-sm font-medium text-[#D4D4D4] mb-2">Display Name</label>
              <input
                id="settings-name"
                ref={nameRef}
                type="text"
                value={profile.name}
                onChange={(e) => {
                  setProfile({ ...profile, name: e.target.value });
                  if (errors.name) setErrors((prev) => ({ ...prev, name: '' }));
                }}
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? 'settings-name-error' : undefined}
                className={`w-full bg-[#202020] border ${getInputErrorClass(
                  errors.name,
                  'border-[#303030] focus:border-[#606060]',
                  'border-[#EF4444]/60 focus:border-[#EF4444]'
                )} rounded-xl px-4 py-2.5 text-sm text-[#F5F5F5] focus:outline-none transition-colors`}
              />
              <FieldError id="settings-name-error" error={errors.name} />
            </div>
            <div>
              <label htmlFor="settings-email" className="block text-sm font-medium text-[#D4D4D4] mb-2">Work Email</label>
              <input
                id="settings-email"
                ref={emailRef}
                type="email"
                value={profile.email}
                readOnly
                title="Account email address cannot be changed directly."
                className="w-full bg-[#1A1A1A] border border-[#262626] rounded-xl px-4 py-2.5 text-sm text-[#777777] cursor-not-allowed"
              />
              <p className="text-[11px] text-[#777777] mt-1">Managed via authentication settings.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-sm font-medium text-[#D4D4D4] mb-2">Company Name</label>
              <input
                type="text"
                value={profile.company}
                onChange={(e) => setProfile({ ...profile, company: e.target.value })}
                className="w-full bg-[#202020] border border-[#303030] rounded-xl px-4 py-2.5 text-sm text-[#F5F5F5] focus:outline-none focus:border-[#606060] transition-colors"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#D4D4D4] mb-2">Account Role</label>
              <input
                type="text"
                value={profile.role?.toUpperCase() || 'COMPANY'}
                readOnly
                className="w-full bg-[#1A1A1A] border border-[#262626] rounded-xl px-4 py-2.5 text-sm text-[#777777] cursor-not-allowed"
              />
            </div>
          </div>

          <div className="pt-2">
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={saving}
              className="font-semibold px-6 py-2.5 text-sm inline-flex items-center gap-2"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Save Account Preferences
            </Button>
          </div>
        </form>
      </div>

      {/* Notifications */}
      <div className="bg-[#171717] border border-[#303030] rounded-2xl p-7 shadow-lg">
        <h3 className="text-lg font-bold text-[#F5F5F5] mb-5 flex items-center gap-2.5">
          <Bell className="w-5 h-5 text-[#F5F5F5]" />
          <span>Notification Alerts</span>
        </h3>

        <div className="space-y-3.5 max-w-2xl">
          <label className="flex items-center justify-between p-4 rounded-xl bg-[#202020] border border-[#303030] hover:border-[#404040] cursor-pointer transition-colors">
            <div>
              <p className="font-semibold text-sm text-[#F5F5F5]">New Candidate Recommendations</p>
              <p className="text-[#A3A3A3] text-xs mt-0.5">Instant alert when a candidate matches above 8.0</p>
            </div>
            <input
              type="checkbox"
              checked={notifications.newCandidates}
              onChange={(e) => {
                const updated = { ...notifications, newCandidates: e.target.checked };
                setNotifications(updated);
                api.updateUserSettings({ notificationPreferences: updated }).catch(console.error);
              }}
              className="w-4 h-4 accent-[#10B981]"
            />
          </label>

          <label className="flex items-center justify-between p-4 rounded-xl bg-[#202020] border border-[#303030] hover:border-[#404040] cursor-pointer transition-colors">
            <div>
              <p className="font-semibold text-sm text-[#F5F5F5]">Interview Confirmations & Updates</p>
              <p className="text-[#A3A3A3] text-xs mt-0.5">Calendar dispatch and rescheduling alerts</p>
            </div>
            <input
              type="checkbox"
              checked={notifications.interviewReminders}
              onChange={(e) => {
                const updated = { ...notifications, interviewReminders: e.target.checked };
                setNotifications(updated);
                api.updateUserSettings({ notificationPreferences: updated }).catch(console.error);
              }}
              className="w-4 h-4 accent-[#10B981]"
            />
          </label>

          <label className="flex items-center justify-between p-4 rounded-xl bg-[#202020] border border-[#303030] hover:border-[#404040] cursor-pointer transition-colors">
            <div>
              <p className="font-semibold text-sm text-[#F5F5F5]">Weekly Recruitment Digest</p>
              <p className="text-[#A3A3A3] text-xs mt-0.5">Summary of applications, interviews, and candidate activity</p>
            </div>
            <input
              type="checkbox"
              checked={notifications.weeklyReport}
              onChange={(e) => {
                const updated = { ...notifications, weeklyReport: e.target.checked };
                setNotifications(updated);
                api.updateUserSettings({ notificationPreferences: updated }).catch(console.error);
              }}
              className="w-4 h-4 accent-[#10B981]"
            />
          </label>
        </div>
      </div>

      {/* Security & Password Change */}
      <div className="bg-[#171717] border border-[#303030] rounded-2xl p-7 shadow-lg">
        <h3 className="text-lg font-bold text-[#F5F5F5] mb-5 flex items-center gap-2.5">
          <Lock className="w-5 h-5 text-[#F5F5F5]" />
          <span>Security & Password</span>
        </h3>

        <form noValidate onSubmit={handlePasswordChange} className="space-y-4 max-w-2xl">
          <div>
            <label className="block text-sm font-medium text-[#D4D4D4] mb-2">Current Password</label>
            <input
              ref={currentPasswordRef}
              type="password"
              value={passwords.currentPassword}
              onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })}
              className={`w-full bg-[#202020] border ${getInputErrorClass(
                errors.currentPassword,
                'border-[#303030] focus:border-[#606060]',
                'border-[#EF4444]/60 focus:border-[#EF4444]'
              )} rounded-xl px-4 py-2.5 text-sm text-[#F5F5F5] focus:outline-none transition-colors`}
              placeholder="••••••••••••"
            />
            <FieldError error={errors.currentPassword} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-sm font-medium text-[#D4D4D4] mb-2">New Password</label>
              <input
                ref={newPasswordRef}
                type="password"
                value={passwords.newPassword}
                onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })}
                className={`w-full bg-[#202020] border ${getInputErrorClass(
                  errors.newPassword,
                  'border-[#303030] focus:border-[#606060]',
                  'border-[#EF4444]/60 focus:border-[#EF4444]'
                )} rounded-xl px-4 py-2.5 text-sm text-[#F5F5F5] focus:outline-none transition-colors`}
                placeholder="At least 8 characters"
              />
              <FieldError error={errors.newPassword} />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#D4D4D4] mb-2">Confirm New Password</label>
              <input
                type="password"
                value={passwords.confirmPassword}
                onChange={(e) => setPasswords({ ...passwords, confirmPassword: e.target.value })}
                className={`w-full bg-[#202020] border ${getInputErrorClass(
                  errors.confirmPassword,
                  'border-[#303030] focus:border-[#606060]',
                  'border-[#EF4444]/60 focus:border-[#EF4444]'
                )} rounded-xl px-4 py-2.5 text-sm text-[#F5F5F5] focus:outline-none transition-colors`}
                placeholder="Confirm new password"
              />
              <FieldError error={errors.confirmPassword} />
            </div>
          </div>

          <div className="pt-2">
            <Button
              type="submit"
              variant="secondary"
              size="md"
              disabled={saving}
              className="font-semibold px-6 py-2.5 text-sm inline-flex items-center gap-2"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Update Password
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
