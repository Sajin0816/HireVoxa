import React, { useState } from 'react';
import { Outlet, NavLink, Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import LogoutModal from '../components/common/LogoutModal';
import { hasPermission, PERMISSIONS } from '../utils/permissions';
import {
  LayoutDashboard,
  Users,
  Building2,
  Briefcase,
  GitPullRequest,
  LifeBuoy,
  ShieldAlert,
  FileSpreadsheet,
  Settings,
  LogOut,
  Menu,
  X,
  Shield,
  ExternalLink,
  DollarSign,
  UserCheck,
  Calendar,
  Mail,
  ShieldCheck,
  Crown
} from 'lucide-react';

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleOpenLogout = () => {
    setMobileMenuOpen(false);
    setShowLogoutModal(true);
  };

  const handleConfirmLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setIsLoggingOut(false);
      setShowLogoutModal(false);
    }
  };

  const adminRole = user?.adminRole || 'super_admin';

  const roleBadgeConfig = {
    super_admin: { label: 'Super Admin', color: 'bg-amber-500/10 text-amber-400 border-amber-500/30' },
    owner: { label: 'Super Admin', color: 'bg-amber-500/10 text-amber-400 border-amber-500/30' },
    operations_admin: { label: 'Operations Admin', color: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30' },
    ops_admin: { label: 'Operations Admin', color: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30' },
    recruiter: { label: 'Recruiter Admin', color: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' },
    support_admin: { label: 'Support Admin', color: 'bg-blue-500/10 text-blue-400 border-blue-500/30' },
    analyst: { label: 'Read-only Analyst', color: 'bg-purple-500/10 text-purple-400 border-purple-500/30' }
  };

  const currentBadge = user?.isPrimaryOwner
    ? { label: 'Primary Owner', color: 'bg-amber-500/20 text-amber-300 border-amber-500/40 ring-1 ring-amber-400/20' }
    : (roleBadgeConfig[adminRole] || roleBadgeConfig.super_admin);

  const navItems = [
    { label: 'Overview', to: '/admin', end: true, icon: LayoutDashboard },
    { label: 'Approval Center', to: '/admin/approvals', icon: ShieldCheck, permission: PERMISSIONS.MANAGE_TEAM },
    { label: 'Team Management', to: '/admin/team', icon: Shield, permission: PERMISSIONS.MANAGE_TEAM },
    { label: 'User Directory', to: '/admin/users', icon: Users, permission: PERMISSIONS.VIEW_EMPLOYERS },
    { label: 'Candidates', to: '/admin/candidates', icon: UserCheck, permission: PERMISSIONS.VIEW_CANDIDATES },
    { label: 'Interviews', to: '/admin/interviews', icon: Calendar, permission: PERMISSIONS.VIEW_INTERVIEWS },
    { label: 'Companies & Verification', to: '/admin/companies', icon: Building2, permission: PERMISSIONS.VIEW_EMPLOYERS },
    { label: 'Job Moderation', to: '/admin/jobs', icon: Briefcase, permission: PERMISSIONS.VIEW_JOBS },
    { label: 'Hiring Oversight', to: '/admin/applications', icon: GitPullRequest, permission: PERMISSIONS.VIEW_APPLICATIONS },
    { label: 'Email & Notifications', to: '/admin/email-monitoring', icon: Mail, permission: PERMISSIONS.VIEW_EMAIL_MONITORING },
    { label: 'Revenue & Billing', to: '/admin/billing', icon: DollarSign, permission: PERMISSIONS.VIEW_FINANCIALS },
    { label: 'Support & Issues', to: '/admin/support', icon: LifeBuoy, permission: PERMISSIONS.VIEW_SUPPORT_TICKETS },
    { label: 'Audit Logs', to: '/admin/audit-logs', icon: ShieldAlert, permission: PERMISSIONS.VIEW_AUDIT_LOGS },
    { label: 'Reports & Exports', to: '/admin/reports', icon: FileSpreadsheet, permission: PERMISSIONS.EXPORT_REPORTS },
    { label: 'Platform Settings', to: '/admin/settings', icon: Settings, permission: PERMISSIONS.VIEW_SETTINGS },
    {
      label: 'Super Admin Governance',
      to: '/admin/settings/super-admins',
      icon: Crown,
      ownerOnly: true
    }
  ];

  const visibleNavItems = navItems.filter((item) => {
    if (item.ownerOnly && !user?.isPrimaryOwner) return false;
    return !item.permission || hasPermission(adminRole, item.permission);
  });

  return (
    <div className="min-h-screen bg-[#090909] text-[#F5F5F5] flex flex-col md:flex-row font-sans">
      {/* Mobile Header */}
      <div className="md:hidden flex items-center justify-between p-4 bg-[#111111] border-b border-[#262626]">
        <Link to="/admin" className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-emerald-400" />
          <span className="font-bold text-white text-base tracking-wide">GitNexus Ops</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="p-2 text-zinc-400 hover:text-white"
          aria-label="Toggle navigation menu"
        >
          {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Sidebar Desktop / Mobile */}
      <aside
        className={`fixed md:sticky top-0 z-40 h-screen w-64 bg-[#111111] border-r border-[#262626] flex flex-col justify-between transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div>
          {/* Logo Brand */}
          <div className="p-6 border-b border-[#262626] flex items-center justify-between">
            <Link to="/admin" className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <Shield className="w-4 h-4" />
              </div>
              <div>
                <span className="font-bold text-sm tracking-wide text-white block">GitNexus Ops</span>
                <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-mono">Control Panel</span>
              </div>
            </Link>
          </div>

          {/* Current Admin Tier Badge */}
          <div className="px-5 py-3 border-b border-[#262626]/60 bg-[#161616]">
            <div className="text-[11px] text-zinc-400 mb-1 flex items-center justify-between">
              <span>Security Tier:</span>
              <span className={`text-[10px] font-medium px-2 py-0.5 rounded border ${currentBadge.color}`}>
                {currentBadge.label}
              </span>
            </div>
            <div className="text-xs font-medium text-zinc-200 truncate">{user?.name || 'Administrator'}</div>
            <div className="text-[11px] text-zinc-500 truncate">{user?.email || 'admin@gitnexus.internal'}</div>
          </div>

          {/* Nav List */}
          <nav className="p-3 space-y-1">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-medium border transition-all duration-200 ${
                      isActive
                        ? 'bg-[#1B1B1B] text-emerald-400 border-emerald-500/20 shadow-sm'
                        : 'border-transparent text-zinc-400 hover:text-white hover:bg-[#161616] hover:border-zinc-800'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* Bottom Actions */}
        <div className="p-4 border-t border-[#262626] space-y-2">
          <Link
            to="/app"
            className="flex items-center gap-2 text-xs text-zinc-400 hover:text-white px-3 py-2 rounded-lg hover:bg-[#181818] transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Switch to Recruiter App</span>
          </Link>
          <button
            type="button"
            onClick={handleOpenLogout}
            className="w-full flex items-center gap-2 text-xs text-rose-400 hover:text-rose-300 px-3 py-2 rounded-lg hover:bg-rose-500/10 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Log Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 bg-[#090909] min-h-screen flex flex-col">
        {/* Top Operational Status Bar */}
        <header className="h-14 border-b border-[#262626] bg-[#111111]/80 backdrop-blur px-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs font-medium text-zinc-300">Phase 4.5 Internal Operations Workspace</span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="px-2.5 py-0.5 rounded-full bg-zinc-800 text-zinc-400 border border-zinc-700 text-[11px] font-mono">
              Operational Mode
            </span>
            <span className="text-zinc-500 hidden sm:inline">|</span>
            <span className="text-zinc-400 hidden sm:inline">Role: <strong className="text-zinc-200">{adminRole}</strong></span>
          </div>
        </header>

        {/* Page Content */}
        <div className="p-6 md:p-8 flex-1 max-w-7xl w-full mx-auto">
          <div key={location.pathname} className="animate-tab-fade">
            <Outlet />
          </div>
        </div>
      </main>

      {/* Global Logout Confirmation Modal */}
      <LogoutModal
        isOpen={showLogoutModal}
        onClose={() => setShowLogoutModal(false)}
        onConfirm={handleConfirmLogout}
        isSubmitting={isLoggingOut}
      />
    </div>
  );
}
