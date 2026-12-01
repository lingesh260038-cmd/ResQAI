// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../../src/components/AppShell.tsx';
import LeafletBhuvanMap from '../../src/components/LeafletBhuvanMap.tsx';
import { SurveyMapFrame } from '../../src/components/SurveyMapFrame.tsx';
import { MissionProvider, useMission } from '../../src/context/MissionContext.tsx';
import AboutAndHelpPage from '../../src/features/AboutAndHelpPage.tsx';
import DamageAssessmentPage from '../../src/features/DamageAssessmentPage.tsx';
import DataIntakePage from '../../src/features/DataIntakePage.tsx';
import LiveMapPage from '../../src/features/LiveMapPage.tsx';
import MissionOverviewPage from '../../src/features/MissionOverviewPage.tsx';
import PrioritiesAndResourcesPage from '../../src/features/PrioritiesAndResourcesPage.tsx';
import L from 'leaflet';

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
      tileLayer: { wms: vi.fn(() => mockWmsLayer) },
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
      'color-contrast': { enabled: false },
    },
  });
  expect(results.violations).toEqual([]);
}

function DemoAutoLoader({ children }: { children: React.ReactNode }) {
  const { loadDemoScenario, scenarioLoaded } = useMission();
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
  it('MissionOverviewPage renders one h1 (opening split hero when empty) and passes axe accessibility checks', async () => {
    const { container } = render(
      <MissionProvider>
        <MissionOverviewPage />
      </MissionProvider>,
    );
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('See the flood. Reach people first.');
    expect(screen.getByRole('button', { name: /Start the flood mission/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Use my own data/i })).toBeInTheDocument();
    await assertZeroAxeViolations(container);
  });

  it('PrioritiesAndResourcesPage renders one h1 and passes axe accessibility checks', async () => {
    const { container } = render(
      <MissionProvider>
        <PrioritiesAndResourcesPage />
      </MissionProvider>,
    );
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    await assertZeroAxeViolations(container);
  });

  it('AboutAndHelpPage and AppShell render ResQAI branding and pass axe checks', async () => {
    const { container } = render(
      <MissionProvider>
        <AppShell>
          <AboutAndHelpPage />
        </AppShell>
      </MissionProvider>,
    );
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent(/About ResQAI/i);
    expect(screen.getByText('ResQAI')).toBeInTheDocument();
    await assertZeroAxeViolations(container);
  });

  it('DataIntakePage renders NavIC NMEA receiver log controls and passes axe checks', async () => {
    const { container } = render(
      <MissionProvider>
        <DataIntakePage />
      </MissionProvider>,
    );
    expect(
      screen.getByRole('heading', { name: /NavIC \/ GNSS NMEA Receiver Log/i }),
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

    const { container } = render(
      <MissionProvider>
        <DemoAutoLoader>
          <LiveMapPage />
        </DemoAutoLoader>
      </MissionProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Demo Load' }));

    // When mocked Leaflet WMS fires tileerror, LiveMapPage switches to the built-in SVG map and shows notice
    await waitFor(() => {
      expect(
        screen.getByText(
          /Bhuvan WMS tiles failed to load; switched automatically to the built-in SVG map/i,
        ),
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

    const { container } = render(
      <MissionProvider>
        <DemoAutoLoader>
          <LiveMapPage />
        </DemoAutoLoader>
      </MissionProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Demo Load' }));

    await waitFor(() => {
      expect(
        screen.getByText(
          /ISRO \/ NRSC Bhuvan WMS is not configured .* built-in SVG map is active/i,
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('img', {
          name: /Built-in tactical flood disaster map showing zones, roads, routes, facilities, and detections/i,
        }),
      ).toBeInTheDocument();
    });

    await assertZeroAxeViolations(container);
  });

  it('LeafletBhuvanMap escapes dynamic HTML characters in zone tooltips', () => {
    render(
      <LeafletBhuvanMap
        wmsUrl="https://bhuvan-vec1.nrsc.gov.in/bhuvan/wms"
        wmsLayer="india3"
        layers={{
          detections: false,
          damage: false,
          changes: false,
          zones: true,
          facilities: false,
          population: true,
          roads: false,
          routes: false,
          uncertainty: false,
        }}
        zones={[
          {
            id: '<script>alert(1)</script>',
            name: 'Unsafe Zone',
            centroid: { lat: 13.01, lng: 80.23 },
            polygon: [
              { lat: 13.01, lng: 80.23 },
              { lat: 13.02, lng: 80.24 },
              { lat: 13.0, lng: 80.24 },
            ],
            population: 1200,
            damageScoreRaw: 75,
            peopleDetectedCount: 4,
            facilityProximityRaw: 50,
            accessDifficultyRaw: 60,
            floodedAccessOnly: false,
            nearestNodeId: 'N-1',
            priorityScore: 78.5,
            contributions: {
              damage: 22.5,
              populationExposure: 15,
              peopleDetected: 8,
              criticalFacilityProximity: 7.5,
              accessDifficulty: 6,
            },
            evidenceIds: [],
            source: 'COMPUTED',
          },
        ]}
        edges={[]}
        nodes={[]}
        facilities={[]}
        detections={[]}
        damageItems={[]}
        changeRegions={[]}
        recommendations={[]}
        onTileStatusChange={vi.fn()}
        onSelectPopup={vi.fn()}
      />,
    );

    const polygonMock = L.polygon as unknown as ReturnType<typeof vi.fn>;
    expect(polygonMock).toHaveBeenCalled();
    const polyInstance = polygonMock.mock.results[polygonMock.mock.results.length - 1]?.value as {
      bindTooltip: ReturnType<typeof vi.fn>;
    };
    expect(polyInstance.bindTooltip).toHaveBeenCalled();
    const tooltipArg = polyInstance.bindTooltip.mock.calls[
      polyInstance.bindTooltip.mock.calls.length - 1
    ]?.[0] as string;
    expect(tooltipArg).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(tooltipArg).not.toContain('<script>');
  });

  it('DamageAssessmentPage shows empty state without fake detections when no demo or AI items exist', async () => {
    const { container } = render(
      <MissionProvider>
        <DamageAssessmentPage />
      </MissionProvider>,
    );
    expect(screen.getByText(/Detected Damage Inventory \(0\)/i)).toBeInTheDocument();
    expect(screen.getByText(/No damage detections returned/i)).toBeInTheDocument();
    await assertZeroAxeViolations(container);
  });

  it('AppShell navigates across Overview, 01–09 Mission Trail, and About in both Day and Night Field themes with zero axe violations', async () => {
    const App = (await import('../../src/App.tsx')).default;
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

    const { container } = render(<App />);
    // Default theme is Day survey paper (not dark)
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    await assertZeroAxeViolations(container);

    // Toggle to Night Field theme and back
    fireEvent.click(screen.getByRole('button', { name: /Switch to Night Field theme/i }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    await assertZeroAxeViolations(container);

    fireEvent.click(screen.getByRole('button', { name: /Switch to Day survey paper theme/i }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // Visit every numbered Mission Trail step + About
    const routeChecks: Array<{ button: RegExp; heading: RegExp }> = [
      { button: /01\s*Intake/i, heading: /Load Imagery, Sensors & Road Data/i },
      { button: /02\s*Detect/i, heading: /Spot Stranded People & Vehicles/i },
      { button: /03\s*Assess/i, heading: /Assess Structural & Flood Damage/i },
      { button: /04\s*Change/i, heading: /Compare Before & After Flood Imagery/i },
      { button: /05\s*Map/i, heading: /Live Flood Survey Map/i },
      { button: /06\s*Agents/i, heading: /Six-Agent Command Relay/i },
      { button: /07\s*Respond/i, heading: /Prioritize Zones & Dispatch Teams/i },
      { button: /08\s*Verify/i, heading: /Verify Map Location Accuracy/i },
      { button: /09\s*Report/i, heading: /Field Situation Report & Exports/i },
      { button: /^About$/i, heading: /About ResQAI/i },
      { button: /^Overview$/i, heading: /See the flood\. Reach people first\./i },
    ];

    for (const check of routeChecks) {
      const btns = screen.getAllByRole('button', { name: check.button });
      fireEvent.click(btns[0]);
      await waitFor(() => {
        expect(screen.getByRole('heading', { level: 1, name: check.heading })).toBeInTheDocument();
      });
    }
    await assertZeroAxeViolations(container);
  });

  it('MissionOverviewPage loads simulated flood atlas, clears loading status, opens ZoneFieldDossier, toggles What-If roads, and replays RescueTimeline', async () => {
    const App = (await import('../../src/App.tsx')).default;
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

    const { container } = render(<App />);

    // Load simulated demo scenario from OpeningFloodHero
    fireEvent.click(screen.getByRole('button', { name: /Start the flood mission/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /Flood Mission Overview/i }),
      ).toBeInTheDocument();
      expect(screen.getByRole('region', { name: /Rescue Timeline Replay/i })).toBeInTheDocument();
      expect(screen.getByRole('region', { name: /Ranked Rescue Queue/i })).toBeInTheDocument();
    });

    // Status text must settle and not remain stuck on "Generating..."
    expect(screen.queryByText(/Generating\.\.\./i)).not.toBeInTheDocument();

    // Verify simulated route preview & demo terrain honesty labels
    expect(screen.getByText(/Route preview, simulated/i)).toBeInTheDocument();
    expect(screen.getByText(/Illustrated simulated terrain & route previews/i)).toBeInTheDocument();

    // Animation pause toggle works
    const pauseAnimBtn = screen.getByRole('button', { name: /Pause animations/i });
    fireEvent.click(pauseAnimBtn);
    expect(screen.getByRole('button', { name: /Resume animations/i })).toBeInTheDocument();

    // Click a zone button to open slide-in ZoneFieldDossier with water-level gauge
    const inspectBtns = screen.getAllByRole('button', { name: /Inspect .* dossier/i });
    fireEvent.click(inspectBtns[0]);
    await waitFor(() => {
      expect(screen.getByRole('complementary', { name: /Field dossier for/i })).toBeInTheDocument();
      expect(
        screen.getByRole('img', { name: /Priority water-level gauge showing/i }),
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Close zone field dossier/i }));

    // Toggle "What if this road floods?" mode and cycle a road status
    fireEvent.click(screen.getByRole('button', { name: /What if this road floods\?/i }));
    const roadBtns = screen.getAllByRole('button', { name: /Toggle road status for/i });
    fireEvent.click(roadBtns[0]);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Reset roads/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Reset roads/i }));

    // Verify un-timestamped steps do not invent fake wall-clock times
    expect(screen.getByText(/Step order 04 \(timestamp not recorded\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Step order 05 \(timestamp not recorded\)/i)).toBeInTheDocument();

    // Playback & keyboard controls on compact RescueTimeline
    const timelineRegion = screen.getByRole('region', { name: /Rescue Timeline Replay/i });
    fireEvent.click(screen.getByRole('button', { name: /Next timeline step/i }));
    expect(screen.getByText(/STEP 02/i)).toBeInTheDocument();

    fireEvent.keyDown(timelineRegion, { key: 'ArrowRight' });
    expect(screen.getByText(/STEP 03/i)).toBeInTheDocument();

    fireEvent.keyDown(timelineRegion, { key: 'ArrowLeft' });
    expect(screen.getByText(/STEP 02/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Play$/i }));
    expect(screen.getByRole('button', { name: /^Pause$/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Pause$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Reset/i }));
    expect(screen.getByText(/STEP 01/i)).toBeInTheDocument();

    await assertZeroAxeViolations(container);

    // Clicking a timeline step opens its related page
    fireEvent.click(screen.getByRole('button', { name: /02\s*READY\s*UAV Detections/i }));
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /Spot Stranded People & Vehicles/i }),
      ).toBeInTheDocument();
    });
  });

  it('SurveyMapFrame omits illustrated demo terrain when isSimulatedDemo is false (user-uploaded data)', () => {
    const { container } = render(
      <SurveyMapFrame
        isSimulatedDemo={false}
        zones={[]}
        edges={[]}
        nodes={[]}
        facilities={[]}
        detections={[]}
        damageItems={[]}
        changeRegions={[]}
        recommendations={[]}
      />,
    );
    expect(
      screen.getByText(/User coordinate overlay \(no invented terrain drawn\)/i),
    ).toBeInTheDocument();
    expect(container.querySelector('.atlas-water-ripple')).toBeNull();
  });

  it('PrioritiesAndResourcesPage renders numbered field dossiers, 5-factor score bars, and working Approve/Edit/Reject decision stamps', async () => {
    const { container } = render(
      <MissionProvider>
        <DemoAutoLoader>
          <PrioritiesAndResourcesPage />
        </DemoAutoLoader>
      </MissionProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Demo Load' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Zone Field Dossiers/i })).toBeInTheDocument();
    });

    const factorBars = screen.getAllByRole('img', {
      name: /five-factor score breakdown/i,
    });
    expect(factorBars.length).toBeGreaterThanOrEqual(4);

    // Stamp an approval and confirm decision log records it
    const approveButtons = screen.getAllByRole('button', { name: /^Approve$/i });
    fireEvent.click(approveButtons[0]);

    expect(screen.getByText(/Human-in-the-Loop Decision Log \(1\)/i)).toBeInTheDocument();
    await assertZeroAxeViolations(container);
  });

  it('AgentCommandRoomPage renders Radio Logbook table for agent trace and passes axe checks', async () => {
    const AgentCommandRoomPage = (await import('../../src/features/AgentCommandRoomPage.tsx'))
      .default;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : '';
      if (url.includes('/api/agents/run')) {
        return {
          ok: true,
          json: async () => ({
            trace: [
              {
                agentId: 'image_interpretation',
                agentName: 'Image Interpretation Agent',
                status: 'completed',
                summary: 'Indexed 6 detections.',
                durationMs: 12,
                source: 'COMPUTED',
                toolCalls: [
                  {
                    toolName: 'queryDetections',
                    inputSummary: 'all',
                    resultSummary: '6 tracks',
                    durationMs: 4,
                    status: 'ok',
                  },
                ],
              },
            ],
            scoredZones: [],
            recommendations: [],
            unmetNeeds: [],
            criticVerified: true,
            mode: 'COMPUTED',
          }),
        } as Response;
      }
      return {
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
      } as Response;
    });

    const { container } = render(
      <MissionProvider>
        <DemoAutoLoader>
          <AgentCommandRoomPage />
        </DemoAutoLoader>
      </MissionProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Demo Load' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Run 6-Agent Pipeline/i })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /Run 6-Agent Pipeline/i }));

    await waitFor(() => {
      expect(screen.getByText('STN 01')).toBeInTheDocument();
      expect(screen.getByText('STN 06')).toBeInTheDocument();
      expect(screen.getByText('CH-01')).toBeInTheDocument();
      expect(screen.getByText(/CRITIC VERIFIED/i)).toBeInTheDocument();
    });

    await assertZeroAxeViolations(container);
  });
});
