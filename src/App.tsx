import {Suspense, lazy} from 'react';
import {AppShell} from './components/AppShell.tsx';
import {MissionProvider, useMission} from './context/MissionContext.tsx';

const MissionOverviewPage = lazy(() => import('./features/MissionOverviewPage.tsx'));
const DataIntakePage = lazy(() => import('./features/DataIntakePage.tsx'));
const UavDetectionPage = lazy(() => import('./features/UavDetectionPage.tsx'));
const DamageAssessmentPage = lazy(() => import('./features/DamageAssessmentPage.tsx'));
const ChangeDetectionPage = lazy(() => import('./features/ChangeDetectionPage.tsx'));
const LiveMapPage = lazy(() => import('./features/LiveMapPage.tsx'));
const AgentCommandRoomPage = lazy(() => import('./features/AgentCommandRoomPage.tsx'));
const PrioritiesAndResourcesPage = lazy(
  () => import('./features/PrioritiesAndResourcesPage.tsx'),
);
const AccuracyLabPage = lazy(() => import('./features/AccuracyLabPage.tsx'));
const ReportsAndExportPage = lazy(() => import('./features/ReportsAndExportPage.tsx'));
const AboutAndHelpPage = lazy(() => import('./features/AboutAndHelpPage.tsx'));

function ActivePageSwitch() {
  const {activePage} = useMission();

  return (
    <Suspense
      fallback={
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-sm text-slate-500 dark:text-slate-400"
        >
          Loading module...
        </div>
      }
    >
      {activePage === 'overview' && <MissionOverviewPage />}
      {activePage === 'intake' && <DataIntakePage />}
      {activePage === 'uav' && <UavDetectionPage />}
      {activePage === 'damage' && <DamageAssessmentPage />}
      {activePage === 'change' && <ChangeDetectionPage />}
      {activePage === 'map' && <LiveMapPage />}
      {activePage === 'agents' && <AgentCommandRoomPage />}
      {activePage === 'priorities' && <PrioritiesAndResourcesPage />}
      {activePage === 'accuracy' && <AccuracyLabPage />}
      {activePage === 'reports' && <ReportsAndExportPage />}
      {activePage === 'about' && <AboutAndHelpPage />}
    </Suspense>
  );
}

export default function App() {
  return (
    <MissionProvider>
      <AppShell>
        <ActivePageSwitch />
      </AppShell>
    </MissionProvider>
  );
}
