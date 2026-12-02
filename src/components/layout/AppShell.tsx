import React, { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  EyeOff,
  FlaskConical,
  Globe,
  LogOut,
  Menu,
  Power,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { NAVIGATION_GROUPS } from './navigationConfig';
import { useAuth } from '../../contexts/AuthContext';
import { apiRequest } from '../../services/api/apiClient';
import type { DashboardSummary } from '../../types/mms';
import { cn } from '../../lib/utils';
import { FEATURE_GUIDES } from '../../lib/featureGuides';
import { HelpTooltip } from '../ui/HelpTooltip';
import { GuidedTour, TOUR_STORAGE_KEY } from '../onboarding/GuidedTour';
import { usePrivacyBlur } from '../ui/SensitiveAmount';

export function AppShell() {
  const { t } = useTranslation();
  const { user, language, setLanguage, logout, can, canTab, notify } = useAuth();
  const queryClient = useQueryClient();
  const { revealedCount, hideAllAmounts } = usePrivacyBlur();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    hideAllAmounts();
  }, [location.pathname, hideAllAmounts]);

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    overview: true,
    academic: true,
    finance: true,
    attendance: true,
    communication: true,
    analytics: true,
    system: true,
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);

  // Auto-launch the animated onboarding walkthrough once on first load
  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('notour') === '1') return;
    if (params.get('tour') === '1') {
      setTourOpen(true);
      return;
    }
    try {
      const seen = window.localStorage.getItem(TOUR_STORAGE_KEY);
      if (!seen) {
        const timer = window.setTimeout(() => setTourOpen(true), 450);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // ignore storage errors in restricted contexts
    }
  }, [user]);

  const handleCloseTour = (reason: 'completed' | 'skipped') => {
    setTourOpen(false);
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, reason);
    } catch {
      // ignore storage errors
    }
  };

  const handleReplayTour = () => {
    setNotifOpen(false);
    setProfileOpen(false);
    setCollapsed(false);
    setOpenGroups({
      overview: true,
      academic: true,
      finance: true,
      attendance: true,
      communication: true,
      analytics: true,
      system: true,
    });
    setTourOpen(true);
  };

  const canViewDashboard = can('dashboard.view');
  const { data: dashRes } = useQuery({
    queryKey: ['dashboard-summary-shell'],
    queryFn: () => apiRequest<DashboardSummary>('/reports/dashboard'),
    enabled: Boolean(user) && canViewDashboard,
    staleTime: 30_000,
  });

  const pendingActions = dashRes?.data?.pendingActions ?? [];
  const totalNotifications = pendingActions.reduce((s, a) => s + a.count, 0);
  const isTestingMode = dashRes?.data?.testingMode === true;
  const isDemoMode = dashRes?.data?.demoData === true && !isTestingMode;
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const exitTestingModeMutation = useMutation({
    mutationFn: () =>
      apiRequest('/system/testing-mode', {
        method: 'POST',
        body: { enabled: false },
      }),
    onSuccess: (res) => {
      notify({
        variant: 'success',
        title: language === 'bn' ? 'লাইভ মোড চালু হয়েছে' : 'Returned to Live Production',
        description: res.message,
      });
      queryClient.invalidateQueries();
    },
    onError: (err: Error) =>
      notify({ variant: 'error', title: 'Could not exit Testing Mode', description: err.message }),
  });

  const resetTestingModeMutation = useMutation({
    mutationFn: () =>
      apiRequest('/system/testing-mode/reset', {
        method: 'POST',
      }),
    onSuccess: (res) => {
      notify({
        variant: 'success',
        title: language === 'bn' ? '_Demo স্যান্ডবক্স রিসেট হয়েছে' : 'Testing Sandbox Reset',
        description: res.message,
      });
      queryClient.invalidateQueries();
    },
    onError: (err: Error) =>
      notify({ variant: 'error', title: 'Reset failed', description: err.message }),
  });

  const visibleGroups = useMemo(() => {
    return NAVIGATION_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((item) => canTab(item.id)),
    })).filter((g) => g.items.length > 0);
  }, [canTab]);

  const currentBreadcrumb = useMemo(() => {
    for (const g of NAVIGATION_GROUPS) {
      for (const item of g.items) {
        if (
          item.path === location.pathname ||
          (item.path !== '/mms-administration' && location.pathname.startsWith(item.path + '/'))
        ) {
          return { group: t(g.labelKey), page: t(item.labelKey) };
        }
      }
    }
    return { group: t('nav.groups.overview'), page: t('nav.items.dashboard') };
  }, [location.pathname, t]);

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    if (can('students.read')) {
      navigate(`/mms-administration/students?search=${encodeURIComponent(q)}`);
      setSearchQuery('');
    } else if (can('attendance.read')) {
      navigate(`/mms-administration/attendance/records?search=${encodeURIComponent(q)}`);
      setSearchQuery('');
    }
  };

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderNavContent = (isMobileDrawer = false) => (
    <div className="flex flex-col h-full bg-white">
      {/* Brand header */}
      <div
        className={cn(
          'h-[68px] flex items-center border-b border-[#E7EBF2] shrink-0 px-4',
          collapsed && !isMobileDrawer ? 'justify-center' : 'justify-between'
        )}
      >
        <Link
          to={can('dashboard.view') ? '/mms-administration' : '/mms-administration/attendance/scanner'}
          className="flex items-center gap-2.5 min-w-0"
          onClick={() => setMobileOpen(false)}
        >
          <div className="h-9 w-9 rounded-[10px] bg-[#243B64] text-white flex items-center justify-center font-bold text-[15px] shrink-0">
            M
          </div>
          {(!collapsed || isMobileDrawer) && (
            <div className="min-w-0">
              <p className="text-[15px] font-bold text-[#243B64] leading-tight truncate">
                {t('brand.shortName')}
              </p>
              <p className="text-[11px] text-[#64748B] truncate leading-tight mt-0.5">
                {language === 'bn' ? 'মেন্টোরিয়াম' : 'Institute of Excellence'}
              </p>
            </div>
          )}
        </Link>
        {isMobileDrawer && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="h-9 w-9 rounded-[8px] flex items-center justify-center text-[#64748B] hover:bg-[#F1F5F9]"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Scrollable Navigation Groups */}
      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
        {visibleGroups.map((group) => {
          const isOpen = openGroups[group.id] ?? true;
          return (
            <div key={group.id} data-tour={`nav-group-${group.id}`}>
              {(!collapsed || isMobileDrawer) && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold tracking-[0.04em] text-[#94A3B8] hover:text-[#64748B] cursor-pointer"
                >
                  <span className="truncate">{t(group.labelKey)}</span>
                  <ChevronDown
                    className={cn(
                      'h-3.5 w-3.5 transition-transform duration-150',
                      !isOpen && '-rotate-90'
                    )}
                  />
                </button>
              )}
              {(isOpen || (collapsed && !isMobileDrawer)) && (
                <ul className="mt-1 space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.id} data-tour={`nav-item-${item.id}`}>
                        <HelpTooltip
                          guide={FEATURE_GUIDES[item.id]}
                          placement="right"
                          className="w-full"
                        >
                          <NavLink
                            to={item.path}
                            end={item.path === '/mms-administration'}
                            onClick={() => setMobileOpen(false)}
                            className={({ isActive }) =>
                              cn(
                                'w-full flex items-center gap-3 rounded-[8px] px-2.5 py-2 text-[13.5px] font-medium transition-colors duration-150',
                                collapsed && !isMobileDrawer && 'justify-center px-0',
                                isActive
                                  ? 'bg-[#EEF2FF] text-[#4263EB] font-semibold'
                                  : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]'
                              )
                            }
                          >
                            {({ isActive }) => (
                              <>
                                <Icon
                                  className={cn(
                                    'h-[18px] w-[18px] shrink-0',
                                    isActive ? 'text-[#4263EB]' : 'text-[#64748B]'
                                  )}
                                />
                                {(!collapsed || isMobileDrawer) && (
                                  <span className="truncate">{t(item.labelKey)}</span>
                                )}
                              </>
                            )}
                          </NavLink>
                        </HelpTooltip>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>

      {/* Bottom Profile & Collapse Control */}
      <div className="border-t border-[#E7EBF2] p-3 shrink-0">
        {(!collapsed || isMobileDrawer) && user && (
          <div className="flex items-center gap-2.5 px-2 py-1.5 mb-2">
            <div className="h-8 w-8 rounded-full bg-[#EEF2FF] text-[#4263EB] font-semibold text-[13px] flex items-center justify-center shrink-0">
              {user.fullName.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-[#172033] truncate">{user.fullName}</p>
              <p className="text-[11px] text-[#64748B] truncate">
                {t(`topbar.roleLabels.${user.role}`)}
              </p>
            </div>
          </div>
        )}
        {!isMobileDrawer && (
          <HelpTooltip guide={FEATURE_GUIDES['collapse-sidebar']} placement="right" className="w-full">
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? t('topbar.expandSidebar') : t('topbar.collapseSidebar')}
              className="w-full h-9 rounded-[8px] flex items-center justify-center gap-2 text-[13px] font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033] border border-[#E7EBF2] cursor-pointer"
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <>
                  <ChevronLeft className="h-4 w-4" />
                  <span>{t('topbar.collapseSidebar')}</span>
                </>
              )}
            </button>
          </HelpTooltip>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F5F7FB] text-[#172033] flex">
      {/* Desktop Fixed Sidebar (248px expanded / 76px collapsed) */}
      <aside
        className={cn(
          'hidden md:block fixed inset-y-0 left-0 z-30 border-r border-[#E7EBF2] bg-white transition-[width] duration-200 no-print',
          collapsed ? 'w-[76px]' : 'w-[248px]'
        )}
      >
        {renderNavContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex no-print">
          <div
            className="fixed inset-0 bg-[#172033]/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-[272px] max-w-[85vw] h-full shadow-xl z-10">
            {renderNavContent(true)}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div
        className={cn(
          'flex-1 flex flex-col min-w-0 transition-[margin] duration-200',
          collapsed ? 'md:ml-[76px]' : 'md:ml-[248px]'
        )}
      >
        {/* Topbar (68px height) */}
        <header className="sticky top-0 z-20 h-[68px] bg-white border-b border-[#E7EBF2] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label={t('topbar.openMenu')}
              className="md:hidden h-10 w-10 rounded-[8px] flex items-center justify-center text-[#172033] hover:bg-[#F8FAFC] border border-[#E7EBF2] shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[12px] text-[#64748B] truncate">
                <span className="hidden sm:inline">{currentBreadcrumb.group}</span>
                <span className="hidden sm:inline" aria-hidden="true">/</span>
                <span className="font-semibold text-[#172033] text-[14px] truncate">
                  {currentBreadcrumb.page}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0" data-tour="topbar-tools">
            {/* Global Search */}
            {(can('students.read') || can('attendance.read')) && (
              <HelpTooltip guide={FEATURE_GUIDES['global-search']} placement="bottom">
                <form onSubmit={handleGlobalSearch} className="hidden lg:block relative w-60 xl:w-72">
                  <Search className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('topbar.searchPlaceholder')}
                    aria-label={t('topbar.searchPlaceholder')}
                    className="w-full h-9 pl-9 pr-3 text-[13px] bg-[#F8FAFC] border border-[#E7EBF2] rounded-[8px] text-[#172033] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#4263EB] focus:ring-2 focus:ring-[#4263EB]/20"
                  />
                </form>
              </HelpTooltip>
            )}

            {/* Replay Guided Tour Button */}
            <HelpTooltip guide={FEATURE_GUIDES['replay-tour']} placement="bottom">
              <button
                type="button"
                onClick={handleReplayTour}
                aria-label={language === 'bn' ? 'টিউটোরিয়াল গাইড চালু করুন' : 'Start Guided Tour'}
                className="h-9 px-2.5 rounded-[8px] border border-[#E7EBF2] bg-white hover:bg-[#EEF2FF] hover:border-[#C7D2FE] hover:text-[#4263EB] flex items-center gap-1.5 text-[12.5px] font-semibold text-[#64748B] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Compass className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">{language === 'bn' ? 'গাইড' : 'Tour'}</span>
              </button>
            </HelpTooltip>

            {/* Bilingual Language Switcher (EN | বাং) */}
            <HelpTooltip guide={FEATURE_GUIDES['language-switcher']} placement="bottom">
              <div
                className="inline-flex items-center bg-[#F8FAFC] border border-[#E7EBF2] rounded-[8px] p-0.5"
                role="group"
                aria-label="Language switcher"
              >
                <button
                  type="button"
                  onClick={() => setLanguage('en')}
                  className={cn(
                    'h-8 px-2.5 rounded-[6px] text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                    language === 'en'
                      ? 'bg-[#4263EB] text-white'
                      : 'text-[#64748B] hover:text-[#172033]'
                  )}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('bn')}
                  className={cn(
                    'h-8 px-2.5 rounded-[6px] text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                    language === 'bn'
                      ? 'bg-[#4263EB] text-white'
                      : 'text-[#64748B] hover:text-[#172033]'
                  )}
                >
                  বাংলা
                </button>
              </div>
            </HelpTooltip>

            {revealedCount > 0 && (
              <button
                type="button"
                onClick={hideAllAmounts}
                title="Re-blur all revealed salaries and fees"
                className="h-9 px-2.5 rounded-[8px] border border-[#C7D2FE] bg-[#EEF2FF] hover:bg-[#E0E7FF] text-[#4263EB] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Hide ({revealedCount})</span>
              </button>
            )}

            {/* Notification Bell */}
            {canViewDashboard && (
              <div className="relative">
                <HelpTooltip guide={FEATURE_GUIDES.notifications} placement="bottom">
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen((o) => !o);
                      setProfileOpen(false);
                    }}
                    aria-label={t('topbar.notifications')}
                    className="relative h-9 w-9 rounded-[8px] border border-[#E7EBF2] bg-white hover:bg-[#F8FAFC] flex items-center justify-center text-[#64748B] hover:text-[#172033] cursor-pointer"
                  >
                    <Bell className="h-4 w-4" />
                    {totalNotifications > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D94848] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                        {totalNotifications > 99 ? '99+' : totalNotifications}
                      </span>
                    )}
                  </button>
                </HelpTooltip>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 bg-white border border-[#E7EBF2] rounded-[12px] shadow-lg z-40 p-3">
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E7EBF2]">
                      <span className="text-[13px] font-semibold text-[#243B64]">
                        {t('dashboard.charts.pendingActions')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        aria-label="Close notifications"
                        className="text-[#94A3B8] hover:text-[#172033]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="space-y-1">
                      {pendingActions.map((act) => (
                        <button
                          key={act.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            navigate(act.route);
                          }}
                          className="w-full flex items-center justify-between px-2.5 py-2 rounded-[8px] hover:bg-[#F8FAFC] text-left cursor-pointer"
                        >
                          <span className="text-[13px] text-[#172033]">
                            {t(`dashboard.actions.${act.category}`)}
                          </span>
                          <span className="text-[12px] font-semibold tabular-nums px-2 py-0.5 rounded-full bg-[#EEF2FF] text-[#4263EB]">
                            {act.count}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* User Profile Menu */}
            <div className="relative">
              <HelpTooltip guide={FEATURE_GUIDES['user-profile']} placement="bottom">
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen((o) => !o);
                    setNotifOpen(false);
                  }}
                  aria-label="User profile menu"
                  className="h-9 pl-1.5 pr-2.5 rounded-[8px] border border-[#E7EBF2] bg-white hover:bg-[#F8FAFC] flex items-center gap-2 cursor-pointer"
                >
                  <span className="h-6 w-6 rounded-full bg-[#243B64] text-white text-[11px] font-semibold flex items-center justify-center">
                    {user?.fullName.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="hidden sm:inline text-[13px] font-medium text-[#172033] max-w-[120px] truncate">
                    {user?.fullName}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-[#64748B]" />
                </button>
              </HelpTooltip>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 bg-white border border-[#E7EBF2] rounded-[12px] shadow-lg z-40 p-2">
                  <div className="px-3 py-2 border-b border-[#E7EBF2] mb-1">
                    <p className="text-[13px] font-semibold text-[#172033] truncate">{user?.fullName}</p>
                    <p className="text-[12px] text-[#64748B] truncate">{user?.email}</p>
                    <p className="text-[11px] font-medium text-[#4263EB] mt-0.5">
                      {user ? t(`topbar.roleLabels.${user.role}`) : ''}
                    </p>
                  </div>
                  <Link
                    to="/"
                    onClick={() => setProfileOpen(false)}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-[8px] text-[13px] text-[#172033] hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    <Globe className="h-4 w-4 text-[#4263EB]" />
                    <span>{language === 'bn' ? 'পাবলিক ওয়েবসাইট দেখুন' : 'View Public Website'}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      setLanguage(language === 'en' ? 'bn' : 'en');
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-[8px] text-[13px] text-[#172033] hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    <Globe className="h-4 w-4 text-[#64748B]" />
                    <span>{language === 'en' ? 'Switch to বাংলা' : 'Switch to English'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      logout();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-[8px] text-[13px] text-[#D94848] hover:bg-[#FFF0F0] cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>{t('topbar.signOut')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Global TESTING MODE sandbox banner (isolates all changes from Live data) */}
        {isTestingMode && (
          <div
            data-testid="testing-mode-banner"
            className="bg-[#EEF2FF] border-b border-[#C7D2FE] px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-[#312E81] no-print"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="inline-flex items-center gap-1.5 font-bold tracking-wide uppercase text-[11px] px-2 py-0.5 rounded bg-[#4F46E5] text-white shrink-0">
                <FlaskConical className="h-3.5 w-3.5" />
                TESTING MODE (_Demo)
              </span>
              <span className="truncate">
                {language === 'bn'
                  ? 'সম্পূর্ণ ওয়েবসাইট এখন টেস্টিং মোডে আছে — সব ডেটা _Demo ক্লোন এবং আসল (Live) ডেটা সম্পূর্ণ নিরাপদ।'
                  : 'Full-website sandbox active — all records are isolated _Demo clones; Live production data is untouched.'}
              </span>
            </div>
            {isSuperAdmin && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={resetTestingModeMutation.isPending || exitTestingModeMutation.isPending}
                  onClick={() => resetTestingModeMutation.mutate()}
                  className="inline-flex items-center gap-1.5 font-semibold text-[12px] px-2.5 py-1 rounded-[6px] bg-white border border-[#C7D2FE] text-[#3730A3] hover:bg-[#E0E7FF] transition-colors cursor-pointer disabled:opacity-60"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset _Demo Data
                </button>
                <button
                  type="button"
                  disabled={exitTestingModeMutation.isPending || resetTestingModeMutation.isPending}
                  onClick={() => exitTestingModeMutation.mutate()}
                  className="inline-flex items-center gap-1.5 font-semibold text-[12px] px-2.5 py-1 rounded-[6px] bg-[#4F46E5] text-white hover:bg-[#4338CA] transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Power className="h-3.5 w-3.5" />
                  Exit Testing Mode
                </button>
              </div>
            )}
          </div>
        )}

        {/* Clear DEMO DATA banner whenever synthetic demo data is active */}
        {isDemoMode && (
          <div className="bg-[#FFF6E5] border-b border-[#F3DCAB] px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-3 text-[12.5px] text-[#9A6310] no-print">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-bold tracking-wide uppercase text-[11px] px-1.5 py-0.5 rounded bg-[#D99020] text-white shrink-0">
                {t('brand.demoBadge')}
              </span>
              <span className="truncate">{t('brand.demoNotice')}</span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {can('settings.manage') && (
                <Link
                  to="/mms-administration/system/settings"
                  className="font-semibold px-2.5 py-0.5 rounded bg-[#D99020] text-white whitespace-nowrap hover:bg-[#B47616] transition-colors"
                >
                  Clear Demo Data →
                </Link>
              )}
              {can('sheets.manage') && (
                <Link
                  to="/mms-administration/system/google-sheets"
                  className="font-semibold underline whitespace-nowrap hover:text-[#784B0A]"
                >
                  {t('nav.items.googleSheets')}
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Main Content Viewport (Max width ~1600px per UI Spec §3.1) */}
        <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-7">
          <Outlet />
        </main>
      </div>

      {/* First-Load Animated Platform Walkthrough */}
      <GuidedTour open={tourOpen} onClose={handleCloseTour} />
    </div>
  );
}
