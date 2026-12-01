import React, {useState} from 'react';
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
  Radar,
  ShieldAlert,
  Sun,
  Upload,
  Video,
  WifiOff,
  X,
} from 'lucide-react';
import type {PageId} from '../../shared/types.ts';
import {GUIDED_DEMO_STEPS, useMission} from '../context/MissionContext.tsx';

export const NAV_ITEMS: Array<{
  id: PageId;
  label: string;
  icon: React.ComponentType<{className?: string}>;
}> = [
  {id: 'overview', label: 'Mission Overview', icon: Activity},
  {id: 'intake', label: 'Data Intake', icon: Upload},
  {id: 'uav', label: 'UAV Detection', icon: Video},
  {id: 'damage', label: 'Damage Assessment', icon: ShieldAlert},
  {id: 'change', label: 'Change Detection', icon: GitCompare},
  {id: 'map', label: 'Live Map', icon: MapPin},
  {id: 'agents', label: 'Agent Command Room', icon: Bot},
  {id: 'priorities', label: 'Priorities & Resources', icon: Layers},
  {id: 'accuracy', label: 'Accuracy Lab', icon: Crosshair},
  {id: 'reports', label: 'Reports & Export', icon: FileSpreadsheet},
  {id: 'about', label: 'About & Help', icon: HelpCircle},
];

export function AppShell({children}: {children: React.ReactNode}) {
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

  const currentNav = NAV_ITEMS.find((item) => item.id === activePage) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm">
        <div className="flex items-center justify-between gap-4 px-4 py-3 lg:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden inline-flex items-center justify-center h-10 w-10 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <div className="flex items-center gap-2.5 min-w-0">
              <Radar className="h-5 w-5 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span className="text-base font-bold tracking-tight whitespace-nowrap shrink-0">
                ResQAI
              </span>
              <span className="hidden sm:inline text-slate-400 dark:text-slate-600" aria-hidden="true">
                /
              </span>
              <span className="hidden sm:inline text-sm text-slate-600 dark:text-slate-400 truncate max-w-[220px] md:max-w-xs">
                {currentNav.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLowConnectivity(!lowConnectivity)}
              aria-pressed={lowConnectivity}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                lowConnectivity
                  ? 'border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              title="Keep detection, georeferencing, scoring, and routing local when Gemini is unavailable"
            >
              <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden md:inline">
                {lowConnectivity ? 'Low-Connectivity On' : 'Low-Connectivity'}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center justify-center h-10 w-10 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {!scenarioLoaded ? (
              <button
                type="button"
                onClick={() => void loadDemoScenario()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Load Demo Scenario</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void runFullAnalysis()}
                disabled={analysisRunning}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{analysisRunning ? 'Running...' : 'Run Analysis'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Guided 2-Minute Demo Stepper */}
        {guidedDemoActive && (
          <div
            className="border-t border-sky-200 dark:border-sky-900 bg-sky-50 dark:bg-sky-950/60 px-4 py-2.5 lg:px-6 flex flex-wrap items-center justify-between gap-3"
            role="region"
            aria-label="Guided demo walkthrough"
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold text-sky-900 dark:text-sky-100">
                Guided Demo ({guidedDemoStep + 1} of {GUIDED_DEMO_STEPS.length}):{' '}
                {GUIDED_DEMO_STEPS[guidedDemoStep].title}
              </p>
              <p className="text-xs text-sky-800 dark:text-sky-300">
                {GUIDED_DEMO_STEPS[guidedDemoStep].note}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setGuidedDemoStep(guidedDemoStep - 1)}
                disabled={guidedDemoStep === 0}
                className="px-3 py-1.5 text-xs font-medium rounded border border-sky-300 dark:border-sky-700 text-sky-900 dark:text-sky-100 disabled:opacity-40 min-h-[34px]"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setGuidedDemoStep(guidedDemoStep + 1)}
                disabled={guidedDemoStep === GUIDED_DEMO_STEPS.length - 1}
                className="px-3 py-1.5 text-xs font-semibold rounded bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-40 min-h-[34px]"
              >
                Next Step
              </button>
              <button
                type="button"
                onClick={stopGuidedDemo}
                className="px-3 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 min-h-[34px]"
              >
                Exit Tour
              </button>
            </div>
          </div>
        )}
      </header>

      <div className="flex-1 flex min-h-0">
        {/* Left Navigation Sidebar */}
        <aside
          className={`${
            mobileMenuOpen ? 'fixed inset-y-0 left-0 z-40 w-64 pt-16' : 'hidden'
          } lg:static lg:block lg:w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70`}
          aria-label="Primary command sections"
        >
          <div className="p-4 border-b border-slate-200 dark:border-slate-800">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Mission</p>
            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {missionName}
            </p>
          </div>
          <nav className="p-2.5 space-y-1" aria-label="Workspace pages">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActivePage(item.id);
                    setMobileMenuOpen(false);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg text-left transition-colors min-h-[42px] ${
                    isActive
                      ? 'bg-sky-600 text-white font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content Viewport */}
        <main id="main-content" className="flex-1 min-w-0 p-4 lg:p-6 overflow-x-hidden">
          <div aria-live="polite" className="sr-only">
            {analysisStatusText}
          </div>
          {analysisError && (
            <div
              role="alert"
              aria-live="assertive"
              className="mb-4 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-4 py-3 text-sm text-red-800 dark:text-red-200"
            >
              {analysisError}
            </div>
          )}
          {analysisStatusText && !analysisError && (
            <div className="mb-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-xs text-slate-700 dark:text-slate-300 flex items-center justify-between gap-2">
              <span>{analysisStatusText}</span>
              <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0">
                {lowConnectivity ? 'Local Edge Mode' : 'Ready'}
              </span>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
