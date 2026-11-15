import React, { useState } from 'react';
import { NavLink, Link, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { BriefcaseBusiness, FileText, LayoutDashboard, LogOut, Menu, MessageSquare, UserRound, X, Bookmark, HelpCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import LogoutModal from '../components/common/LogoutModal';
import SupportModal from '../components/common/SupportModal';

const links = [
  { label: 'Overview', path: '/candidate', icon: LayoutDashboard, end: true },
  { label: 'My profile', path: '/candidate/profile', icon: UserRound },
  { label: 'Find jobs', path: '/candidate/jobs', icon: BriefcaseBusiness },
  { label: 'Saved jobs', path: '/candidate/saved-jobs', icon: Bookmark },
  { label: 'My applications', path: '/candidate/applications', icon: FileText },
  { label: 'Messages', path: '/candidate/messages', icon: MessageSquare },
  { label: 'Resume', path: '/candidate/resume', icon: FileText }
];

export default function CandidateLayout() {
  const [open, setOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleOpenLogout = () => {
    setOpen(false);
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

  const navigation = (
    <div className="flex h-full flex-col bg-[#111111] border-r border-[#303030]">
      <div className="flex items-center justify-between px-5 py-6">
        <Link to="/candidate" className="flex items-center gap-3">
          <img src="/images/gitnexus-logo.png" alt="GitNexus" className="h-8 max-w-[160px] object-contain" />
        </Link>
        <button onClick={() => setOpen(false)} className="md:hidden text-[#A3A3A3]" aria-label="Close menu"><X className="h-5 w-5" /></button>
      </div>
      <div className="px-5 pb-5 border-b border-[#252525]">
        <p className="text-[10px] uppercase tracking-[0.18em] text-[#666666]">Engineer workspace</p>
        <p className="mt-2 truncate text-sm font-semibold text-[#F5F5F5]">{user?.name || 'Candidate'}</p>
        <p className="truncate text-xs text-[#777777]">{user?.email}</p>
      </div>
      <nav className="flex-1 space-y-1 px-3 py-5">
        {links.map(({ label, path, icon: Icon, end }) => (
          <NavLink
            key={path}
            to={path}
            end={end}
            onClick={() => setOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium border transition-all duration-200 ${
                isActive
                  ? 'bg-[#202020] text-[#FFFFFF] border-[#303030] shadow-sm'
                  : 'border-transparent text-[#8E8E8E] hover:bg-[#171717] hover:text-[#F5F5F5] hover:border-[#222222]'
              }`
            }
          >
            <Icon className="h-4 w-4" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-[#303030] p-3 space-y-1">
        <button
          type="button"
          onClick={() => setShowSupportModal(true)}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-xs text-[#8E8E8E] hover:bg-[#171717] hover:text-[#F5F5F5] cursor-pointer transition-colors"
        >
          <HelpCircle className="h-4 w-4 text-emerald-400" /> Help & Support
        </button>
        <Link to="/" className="block rounded-xl px-3 py-2.5 text-xs text-[#8E8E8E] hover:bg-[#171717] hover:text-[#F5F5F5]">Public site</Link>
        <button
          type="button"
          onClick={handleOpenLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-xs text-[#EF4444] hover:bg-[#EF4444]/10 cursor-pointer transition-colors"
        >
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#090909] text-[#F5F5F5] md:flex">
      <aside className="hidden w-64 shrink-0 md:block">{navigation}</aside>
      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button className="absolute inset-0 bg-black/80" onClick={() => setOpen(false)} aria-label="Close navigation" />
          <aside className="relative z-10 h-full w-72">{navigation}</aside>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#202020] bg-[#101010] px-4 py-3 md:hidden">
          <button onClick={() => setOpen(true)} className="rounded-lg p-2 text-[#A3A3A3] hover:bg-[#202020]" aria-label="Open menu"><Menu className="h-5 w-5" /></button>
          <span className="text-sm font-semibold">Candidate workspace</span>
          <Link to="/candidate/profile" className="text-[#A3A3A3]" aria-label="Profile"><UserRound className="h-5 w-5" /></Link>
        </header>
        <div className="border-b border-[#202020] bg-[#101010] px-6 py-2.5 text-xs text-[#8E8E8E]">
          <span className="mr-2 inline-block h-2 w-2 rounded-full bg-[#10B981]" /> Your private candidate workspace
        </div>
        <main className="mx-auto w-full max-w-6xl p-4 sm:p-6 lg:p-8 min-h-[calc(100vh-80px)]">
          <div key={location.pathname} className="animate-tab-fade">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Support & Help Modal */}
      <SupportModal
        isOpen={showSupportModal}
        onClose={() => setShowSupportModal(false)}
      />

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
