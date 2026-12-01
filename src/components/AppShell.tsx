import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Compass,
  Crosshair,
  FileSpreadsheet,
  GitCompare,
  HelpCircle,
  Layers,
  MapPin,
  Menu,
  Moon,
  Play,
  ShieldAlert,
  Sun,
  Upload,
  Video,
  WifiOff,
  X,
} from 'lucide-react';
import type { PageId } from '../../shared/types.ts';
import { GUIDED_DEMO_STEPS, useMission } from '../context/MissionContext.tsx';

export const MISSION_TRAIL_ITEMS: Array<{
  id: PageId;
  num: string;
  label: string;
  fullLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'intake', num: '01', label: 'Intake', fullLabel: 'Data Intake', icon: Upload },
  { id: 'uav', num: '02', label: 'Detect', fullLabel: 'UAV Detection', icon: Video },
  { id: 'damage', num: '03', label: 'Assess', fullLabel: 'Damage Assessment', icon: ShieldAlert },
  { id: 'change', num: '04', label: 'Change', fullLabel: 'Change Detection', icon: GitCompare },
  { id: 'map', num: '05', label: 'Map', fullLabel: 'Live Map', icon: MapPin },
  { id: 'agents', num: '06', label: 'Agents', fullLabel: 'Agent Command Room', icon: Bot },
  {
    id: 'priorities',
    num: '07',
    label: 'Respond',
    fullLabel: 'Priorities & Resources',
    icon: Layers,
  },
  { id: 'accuracy', num: '08', label: 'Verify', fullLabel: 'Accuracy Lab', icon: Crosshair },
  {
    id: 'reports',
    num: '09',
    label: 'Report',
    fullLabel: 'Reports & Export',
    icon: FileSpreadsheet,
  },
];

export const NAV_ITEMS: Array<{
  id: PageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Mission Overview', icon: Activity },
  ...MISSION_TRAIL_ITEMS.map(({ id, fullLabel, icon }) => ({ id, label: fullLabel, icon })),
  { id: 'about', label: 'About & Help', icon: HelpCircle },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    activePage,
    setActivePage,
    theme,
    toggleTheme,
    lowConnectivity,
    setLowConnectivity,
    missionName,
    scenarioLoaded,
    loadDemoScenario,
    runFullAnalysis,
    analysisRunning,
    analysisStatusText,
    analysisError,
    guidedDemoActive,
    guidedDemoStep,
    setGuidedDemoStep,
    stopGuidedDemo,
  } = useMission();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const currentNav = NAV_ITEMS.find((item) => item.id === activePage) ?? NAV_ITEMS[0];

  const handleSelectPage = (page: PageId) => {
    setActivePage(page);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[var(--atlas-bg)] text-[var(--atlas-ink)] flex flex-col">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Field Atlas Masthead & Numbered Mission Trail */}
      <header className="sticky top-0 z-30 border-b border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)]">
        <div className="atlas-header-contours border-b border-[var(--atlas-rule)]">
          <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-3 px-4 py-2.5 lg:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="lg:hidden inline-flex items-center justify-center h-10 w-10 rounded-[3px] border border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] text-[var(--atlas-ink)] hover:bg-[var(--atlas-surface-alt)] shrink-0"
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-atlas-menu"
              >
                {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>

              <button
                type="button"
                onClick={() => handleSelectPage('overview')}
                className="flex items-baseline gap-2.5 text-left min-w-0 py-1"
              >
                <span className="font-display text-lg lg:text-xl font-bold tracking-tight text-[var(--atlas-ink)] whitespace-nowrap">
                  ResQAI
                </span>
                <span className="hidden sm:inline font-mono text-[11px] uppercase tracking-wider text-[var(--atlas-muted)] whitespace-nowrap">
                  Rescue Field Atlas
                </span>
              </button>

              {/* Desktop Overview & About shortcuts */}
              <nav
                aria-label="Utility navigation"
                className="hidden lg:flex items-center gap-1 ml-2 pl-3 border-l border-[var(--atlas-rule)]"
              >
                <button
                  type="button"
                  onClick={() => handleSelectPage('overview')}
                  aria-current={activePage === 'overview' ? 'page' : undefined}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-[3px] min-h-[36px] transition-colors whitespace-nowrap ${
                    activePage === 'overview'
                      ? 'bg-[var(--atlas-teal)] text-[var(--atlas-on-accent)]'
                      : 'text-[var(--atlas-ink)] hover:bg-[var(--atlas-surface-alt)]'
                  }`}
                >
                  Overview
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectPage('about')}
                  aria-current={activePage === 'about' ? 'page' : undefined}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-[3px] min-h-[36px] transition-colors whitespace-nowrap ${
                    activePage === 'about'
                      ? 'bg-[var(--atlas-teal)] text-[var(--atlas-on-accent)]'
                      : 'text-[var(--atlas-ink)] hover:bg-[var(--atlas-surface-alt)]'
                  }`}
                >
                  About
                </button>
              </nav>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setLowConnectivity(!lowConnectivity)}
                aria-pressed={lowConnectivity}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-[3px] border transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                  lowConnectivity
                    ? 'border-[var(--atlas-high)] bg-[var(--atlas-high-wash)] text-[var(--atlas-ink)]'
                    : 'border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] text-[var(--atlas-ink)] hover:bg-[var(--atlas-surface-alt)]'
                }`}
                title="Keep detection, georeferencing, scoring, and routing local when Gemini is unavailable"
              >
                <WifiOff
                  className="h-3.5 w-3.5 shrink-0 text-[var(--atlas-high)]"
                  aria-hidden="true"
                />
                <span className="hidden md:inline">
                  {lowConnectivity ? 'Low-Connectivity On' : 'Low-Connectivity'}
                </span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={
                  theme === 'dark'
                    ? 'Switch to Day survey paper theme'
                    : 'Switch to Night Field theme'
                }
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-[3px] border border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] text-[var(--atlas-ink)] hover:bg-[var(--atlas-surface-alt)] shrink-0 min-h-[38px]"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="h-3.5 w-3.5 text-[var(--atlas-high)]" aria-hidden="true" />
                    <span className="hidden sm:inline">Day</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5 text-[var(--atlas-teal)]" aria-hidden="true" />
                    <span className="hidden sm:inline">Night Field</span>
                  </>
                )}
              </button>

              {!scenarioLoaded ? (
                <button
                  type="button"
                  onClick={() => void loadDemoScenario()}
                  className="atlas-btn-primary inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
                >
                  <Compass className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Load Demo Scenario</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void runFullAnalysis()}
                  disabled={analysisRunning}
                  className="atlas-btn-primary inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 text-xs font-semibold disabled:opacity-55 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
                >
                  <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{analysisRunning ? 'Running...' : 'Run Analysis'}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Desktop Numbered Mission Trail */}
        <nav
          aria-label="Mission trail navigation"
          className="hidden lg:block bg-[var(--atlas-bg)] border-b border-[var(--atlas-rule)]"
        >
          <div className="max-w-[1440px] mx-auto px-6 py-1.5 flex flex-wrap items-center justify-between gap-2">
            <ol className="flex flex-wrap items-center gap-1">
              {MISSION_TRAIL_ITEMS.map((item, idx) => {
                const isActive = activePage === item.id;
                return (
                  <li key={item.id} className="flex items-center">
                    <button
                      type="button"
                      onClick={() => handleSelectPage(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-[3px] min-h-[36px] transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-[var(--atlas-teal)] text-[var(--atlas-on-accent)] font-semibold'
                          : 'text-[var(--atlas-ink)] hover:bg-[var(--atlas-surface)] font-medium'
                      }`}
                    >
                      <span
                        className={`font-mono text-[11px] ${
                          isActive ? 'text-[var(--atlas-on-accent)]' : 'text-[var(--atlas-muted)]'
                        }`}
                      >
                        {item.num}
                      </span>
                      <span>{item.label}</span>
                    </button>
                    {idx < MISSION_TRAIL_ITEMS.length - 1 && (
                      <span
                        className="text-[var(--atlas-rule-strong)] px-0.5 text-xs select-none"
                        aria-hidden="true"
                      >
                        /
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>

            <div className="flex items-center gap-2 text-xs font-mono text-[var(--atlas-muted)] truncate max-w-xs">
              <span className="uppercase text-[10px]">Log:</span>
              <span className="text-[var(--atlas-ink)] truncate">{missionName}</span>
            </div>
          </div>
        </nav>

        {/* Mobile / Small Screen Accessible Collapsible Menu */}
        {mobileMenuOpen && (
          <nav
            id="mobile-atlas-menu"
            aria-label="Mobile command navigation"
            className="lg:hidden border-b border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] px-4 py-3 space-y-2 max-h-[75vh] overflow-y-auto"
          >
            <div className="pb-2 border-b border-[var(--atlas-rule)] flex items-center justify-between text-xs">
              <span className="font-mono text-[var(--atlas-muted)]">ACTIVE LOG:</span>
              <span className="font-semibold text-[var(--atlas-ink)] truncate max-w-[200px]">
                {missionName}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {NAV_ITEMS.map((item) => {
                const trailMeta = MISSION_TRAIL_ITEMS.find((t) => t.id === item.id);
                const isActive = activePage === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectPage(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs rounded-[3px] text-left min-h-[42px] border ${
                      isActive
                        ? 'bg-[var(--atlas-teal)] text-[var(--atlas-on-accent)] border-[var(--atlas-teal)] font-semibold'
                        : 'bg-[var(--atlas-bg)] text-[var(--atlas-ink)] border-[var(--atlas-rule)] hover:bg-[var(--atlas-surface-alt)] font-medium'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {trailMeta
                        ? `${trailMeta.num} ${trailMeta.label} — ${item.label}`
                        : item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>
        )}

        {/* Mobile Breadcrumb Strip */}
        <div className="lg:hidden px-4 py-1.5 bg-[var(--atlas-bg)] border-b border-[var(--atlas-rule)] flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--atlas-ink)]">{currentNav.label}</span>
          <span className="font-mono text-[11px] text-[var(--atlas-muted)] truncate max-w-[180px]">
            {missionName}
          </span>
        </div>

        {/* Guided 2-Minute Demo Stepper */}
        {guidedDemoActive && (
          <div
            className="border-t border-[var(--atlas-rule-strong)] bg-[var(--atlas-teal-wash)] px-4 py-2.5 lg:px-6 flex flex-wrap items-center justify-between gap-3"
            role="region"
            aria-label="Guided demo walkthrough"
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--atlas-ink)]">
                Guided Demo ({guidedDemoStep + 1} of {GUIDED_DEMO_STEPS.length}):{' '}
                {GUIDED_DEMO_STEPS[guidedDemoStep].title}
              </p>
              <p className="text-xs text-[var(--atlas-muted)]">
                {GUIDED_DEMO_STEPS[guidedDemoStep].note}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setGuidedDemoStep(guidedDemoStep - 1)}
                disabled={guidedDemoStep === 0}
                className="atlas-btn-secondary px-3 py-1.5 text-xs font-medium disabled:opacity-40 min-h-[34px]"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setGuidedDemoStep(guidedDemoStep + 1)}
                disabled={guidedDemoStep === GUIDED_DEMO_STEPS.length - 1}
                className="atlas-btn-primary px-3 py-1.5 text-xs font-semibold disabled:opacity-40 min-h-[34px]"
              >
                Next Step
              </button>
              <button
                type="button"
                onClick={stopGuidedDemo}
                className="atlas-btn-secondary px-3 py-1.5 text-xs font-medium min-h-[34px]"
              >
                Exit Tour
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Field Atlas Viewport */}
      <main
        id="main-content"
        className="flex-1 w-full max-w-[1440px] mx-auto p-4 lg:p-6 overflow-x-hidden"
      >
        <div aria-live="polite" className="sr-only">
          {analysisStatusText}
        </div>
        {analysisError && (
          <div
            role="alert"
            aria-live="assertive"
            className="mb-4 rounded-[3px] border border-[var(--atlas-critical)] bg-[var(--atlas-critical-wash)] px-4 py-3 text-sm text-[var(--atlas-ink)]"
          >
            <span className="font-mono font-semibold text-[var(--atlas-critical)] mr-2">
              ALERT:
            </span>
            {analysisError}
          </div>
        )}
        {analysisStatusText && !analysisError && (
          <div className="mb-4 rounded-[3px] border border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] px-4 py-2 text-xs text-[var(--atlas-ink)] flex flex-wrap items-center justify-between gap-2">
            <span>{analysisStatusText}</span>
            <span className="font-mono text-[var(--atlas-teal)] font-semibold shrink-0">
              {lowConnectivity ? 'LOCAL EDGE MODE' : 'READY'}
            </span>
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
