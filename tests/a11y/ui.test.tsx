// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import axe from 'axe-core';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {AppShell} from '../../src/components/AppShell.tsx';
import {MissionProvider, useMission} from '../../src/context/MissionContext.tsx';
import AboutAndHelpPage from '../../src/features/AboutAndHelpPage.tsx';
import DataIntakePage from '../../src/features/DataIntakePage.tsx';
import LiveMapPage from '../../src/features/LiveMapPage.tsx';
import MissionOverviewPage from '../../src/features/MissionOverviewPage.tsx';
import PrioritiesAndResourcesPage from '../../src/features/PrioritiesAndResourcesPage.tsx';

vi.mock('leaflet', () => {
  const listeners = new Map<string, Array<() => void>>();
  const mockLayerGroup = {
    addTo: vi.fn().mockReturnThis(),
    clearLayers: vi.fn(),
  };
  const mockWmsLayer = {
    on: vi.fn((event: string, cb: () => void) => {
      const arr = listeners.get(event) ?? [];
      arr.push(cb);
      listeners.set(event, arr);
      if (event === 'tileerror') {
        // Simulate WMS tile load errors on mount
        queueMicrotask(() => {
          cb();
          cb();
        });
      }
      return mockWmsLayer;
    }),
    addTo: vi.fn().mockReturnThis(),
  };
  const mockMap = {
    remove: vi.fn(),
  };
  const vectorStub = {
    bindTooltip: vi.fn().mockReturnThis(),
    on: vi.fn().mockReturnThis(),
    addTo: vi.fn().mockReturnThis(),
  };

  return {
    default: {
      map: vi.fn(() => mockMap),
      tileLayer: {wms: vi.fn(() => mockWmsLayer)},
      layerGroup: vi.fn(() => mockLayerGroup),
      polygon: vi.fn(() => vectorStub),
      polyline: vi.fn(() => vectorStub),
      circleMarker: vi.fn(() => vectorStub),
      circle: vi.fn(() => vectorStub),
    },
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function assertZeroAxeViolations(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: {
      // jsdom does not compute color styles accurately for contrast checks
      'color-contrast': {enabled: false},
    },
  });
  expect(results.violations).toEqual([]);
}

function DemoAutoLoader({children}: {children: React.ReactNode}) {
  const {loadDemoScenario, scenarioLoaded} = useMission();
  if (!scenarioLoaded) {
    return (
      <div>
        <button type="button" onClick={() => void loadDemoScenario()}>
          Trigger Demo Load
        </button>
        {children}
      </div>
    );
  }
  return <>{children}</>;
}

describe('Component, Map Fallback & Accessibility Tests (axe-core)', () => {
  it('MissionOverviewPage renders one h1 and passes axe accessibility checks', async () => {
    const {container} = render(
      <MissionProvider>
        <MissionOverviewPage />
      </MissionProvider>,
    );
    const headings = screen.getAllByRole('heading', {level: 1});
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Mission Overview');
    await assertZeroAxeViolations(container);
  });

  it('PrioritiesAndResourcesPage renders one h1 and passes axe accessibility checks', async () => {
    const {container} = render(
      <MissionProvider>
        <PrioritiesAndResourcesPage />
      </MissionProvider>,
    );
    const headings = screen.getAllByRole('heading', {level: 1});
    expect(headings).toHaveLength(1);
    await assertZeroAxeViolations(container);
  });

  it('AboutAndHelpPage and AppShell render ResQAI branding and pass axe checks', async () => {
    const {container} = render(
      <MissionProvider>
        <AppShell>
          <AboutAndHelpPage />
        </AppShell>
      </MissionProvider>,
    );
    const headings = screen.getAllByRole('heading', {level: 1});
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent(/About ResQAI/i);
    expect(screen.getByText('ResQAI')).toBeInTheDocument();
    await assertZeroAxeViolations(container);
  });

  it('DataIntakePage renders NavIC NMEA receiver log controls and passes axe checks', async () => {
    const {container} = render(
      <MissionProvider>
        <DataIntakePage />
      </MissionProvider>,
    );
    expect(
      screen.getByRole('heading', {name: /NavIC \/ GNSS NMEA Receiver Log/i}),
    ).toBeInTheDocument();
    await assertZeroAxeViolations(container);
  });

  it('LiveMapPage falls back to built-in SVG map with zones/markers/routes when Bhuvan is unset or tiles fail', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        googleMapsEnabled: false,
        bhuvanConfigured: true,
        bhuvanWmsUrl: 'https://bhuvan-vec1.nrsc.gov.in/bhuvan/wms',
        bhuvanWmsLayer: 'india3',
        bhuvanWmsOrigin: 'https://bhuvan-vec1.nrsc.gov.in',
        bhuvanConfigError: null,
        deploymentTarget: 'Render',
        geminiConfigured: false,
        geminiModel: 'gemini-4-hydrogen',
        dailyAiCallsUsed: 0,
        dailyAiCallsLimit: 250,
        environment: 'test',
      }),
    } as Response);

    const {container} = render(
      <MissionProvider>
        <DemoAutoLoader>
          <LiveMapPage />
        </DemoAutoLoader>
      </MissionProvider>,
    );

    fireEvent.click(screen.getByRole('button', {name: 'Trigger Demo Load'}));

    // When mocked Leaflet WMS fires tileerror, LiveMapPage switches to the built-in SVG map and shows notice
    await waitFor(() => {
      expect(
        screen.getByText(/Bhuvan WMS tiles failed to load; switched automatically to the built-in SVG map/i),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('img', {
          name: /Built-in tactical flood disaster map showing zones, roads, routes, facilities, and detections/i,
        }),
      ).toBeInTheDocument();
    });

    await assertZeroAxeViolations(container);
  });

  it('LiveMapPage renders built-in SVG map when Bhuvan WMS is not set', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        googleMapsEnabled: false,
        bhuvanConfigured: false,
        bhuvanWmsUrl: null,
        bhuvanWmsLayer: null,
        bhuvanWmsOrigin: null,
        bhuvanConfigError: null,
        deploymentTarget: 'Render',
        geminiConfigured: false,
        geminiModel: 'gemini-4-hydrogen',
        dailyAiCallsUsed: 0,
        dailyAiCallsLimit: 250,
        environment: 'test',
      }),
    } as Response);

    const {container} = render(
      <MissionProvider>
        <DemoAutoLoader>
          <LiveMapPage />
        </DemoAutoLoader>
      </MissionProvider>,
    );

    fireEvent.click(screen.getByRole('button', {name: 'Trigger Demo Load'}));

    await waitFor(() => {
      expect(
        screen.getByText(/ISRO \/ NRSC Bhuvan WMS is not configured .* built-in SVG map is active/i),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('img', {
          name: /Built-in tactical flood disaster map showing zones, roads, routes, facilities, and detections/i,
        }),
      ).toBeInTheDocument();
    });

    await assertZeroAxeViolations(container);
  });
});
