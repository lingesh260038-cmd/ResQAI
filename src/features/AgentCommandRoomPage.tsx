import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Play,
  Radio,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { SourceTag } from '../components/SeverityLabel.tsx';
import { useMission } from '../context/MissionContext.tsx';
import type { AgentId } from '../../shared/types.ts';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  citedIds?: string[];
  source?: 'LIVE AI' | 'COMPUTED';
}

const STATION_ORDER: Array<{
  agentId: AgentId;
  shortName: string;
  role: string;
}> = [
  { agentId: 'image_interpretation', shortName: 'Image', role: 'UAV & pixel indexing' },
  { agentId: 'damage_analysis', shortName: 'Damage', role: 'Structural & flood severity' },
  { agentId: 'spatial_reasoning', shortName: 'Spatial', role: 'Roads & facility graph' },
  { agentId: 'prioritisation', shortName: 'Priority', role: 'Weighted 5-factor ranking' },
  { agentId: 'response_planning', shortName: 'Dispatch', role: 'Dijkstra route allocation' },
  { agentId: 'verification_critic', shortName: 'Critic', role: 'Evidence & claim audit' },
];

export default function AgentCommandRoomPage() {
  const {
    missionName,
    lowConnectivity,
    detections,
    damageItems,
    zones,
    facilities,
    nodes,
    edges,
    resources,
    agentTrace,
    criticVerified,
    analysisRunning,
    runFullAnalysis,
    scenarioLoaded,
    loadDemoScenario,
  } = useMission();

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);
  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);
  const [showFullLog, setShowFullLog] = useState(true);

  const handleAskMission = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length < 2) return;

    setAsking(true);
    setChatError(null);
    setChatHistory((prev) => [...prev, { role: 'user', text: trimmed }]);
    setQuestion('');

    try {
      const resp = await fetch('/api/mission/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          mission: {
            missionName,
            lowConnectivity,
            detections: detections.map((d) => ({
              id: d.id,
              className: d.className,
              confidence: d.confidence,
              lat: d.lat,
              lon: d.lon,
              timestampSec: d.timestampSec,
              source: d.source,
            })),
            damageItems: damageItems.map((d) => ({
              id: d.id,
              className: d.className,
              damageLevel: d.damageLevel,
              confidence: d.confidence,
              reason: d.reason,
              zoneId: d.zoneId,
            })),
            zones: zones.map((z) => ({
              id: z.id,
              name: z.name,
              centroid: z.centroid,
              population: z.population,
              damageScoreRaw: z.damageScoreRaw,
              peopleDetectedCount: z.peopleDetectedCount,
              facilityProximityRaw: z.facilityProximityRaw,
              accessDifficultyRaw: z.accessDifficultyRaw,
              floodedAccessOnly: z.floodedAccessOnly,
              nearestNodeId: z.nearestNodeId,
              priorityScore: z.priorityScore,
            })),
            facilities,
            nodes,
            edges,
            resources,
          },
        }),
      });

      const body = (await resp.json()) as {
        answer?: string;
        citedIds?: string[];
        source?: 'LIVE AI' | 'COMPUTED';
        error?: string;
      };
      if (!resp.ok || !body.answer) {
        throw new Error(body.error || 'Failed to query Ask the Mission.');
      }

      setChatHistory((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: body.answer!,
          citedIds: body.citedIds ?? [],
          source: body.source ?? 'COMPUTED',
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to answer mission query.');
    } finally {
      setAsking(false);
    }
  };

  const traceById = new Map(agentTrace.map((t) => [t.agentId, t]));
  const activeStation =
    agentTrace.find((t) => t.agentId === selectedStationId) ?? agentTrace[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="atlas-panel-elevated atlas-header-contours px-5 py-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <span className="font-mono text-xs uppercase tracking-wider text-[var(--atlas-muted)]">
            06 Agents · Agent Command Room
          </span>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[var(--atlas-ink)]">
            Six-Agent Command Relay
          </h1>
          <p className="text-sm text-[var(--atlas-muted)] max-w-3xl">
            Six specialized stations hand off verified findings from raw imagery to dispatch routes,
            with every claim checked by the Verification Critic.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {!scenarioLoaded && (
            <button
              type="button"
              onClick={() => void loadDemoScenario()}
              className="atlas-btn-secondary px-4 py-2 text-xs font-semibold min-h-[40px]"
            >
              Load Demo Scenario
            </button>
          )}
          <button
            type="button"
            onClick={() => void runFullAnalysis()}
            disabled={analysisRunning || !scenarioLoaded}
            className="atlas-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold disabled:opacity-50 min-h-[42px]"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>{analysisRunning ? 'Running 6 Agents...' : 'Run 6-Agent Pipeline'}</span>
          </button>
        </div>
      </div>

      {/* Connected 6-Station Relay Diagram (driven strictly by real agentTrace) */}
      <section aria-label="Six-agent relay stations" className="atlas-panel-elevated p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[var(--atlas-ink)]">Relay Handoff Path</h2>
            <p className="text-xs text-[var(--atlas-muted)]">
              {analysisRunning
                ? 'Pipeline running on server — awaiting real station handoffs...'
                : agentTrace.length > 0
                  ? 'Select any station to inspect its real handoff output and tool calls.'
                  : 'Stations are on standby until you run the 6-agent pipeline.'}
            </p>
          </div>

          {criticVerified !== null && (
            <span
              className={`atlas-stamp inline-flex items-center gap-1.5 px-3 py-1 text-xs font-mono font-bold ${
                criticVerified
                  ? 'border-[var(--atlas-safe)] bg-[var(--atlas-safe-wash)] text-[var(--atlas-safe)]'
                  : 'border-[var(--atlas-critical)] bg-[var(--atlas-critical-wash)] text-[var(--atlas-critical)]'
              }`}
            >
              {criticVerified ? (
                <>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>CRITIC VERIFIED</span>
                </>
              ) : (
                <>
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  <span>CRITIC FLAGGED CLAIMS</span>
                </>
              )}
            </span>
          )}
        </div>

        <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          {STATION_ORDER.map((station, idx) => {
            // Match exact agentId or fallback index match if trace uses custom IDs
            const traceStep = traceById.get(station.agentId) ?? agentTrace[idx] ?? null;
            const isSelected =
              activeStation && traceStep && activeStation.agentId === traceStep.agentId;

            const statusLabel = analysisRunning
              ? 'WAITING'
              : traceStep
                ? traceStep.status.toUpperCase()
                : 'STANDBY';

            const statusColor = !traceStep
              ? 'text-[var(--atlas-muted)]'
              : traceStep.status === 'completed'
                ? 'text-[var(--atlas-safe)]'
                : traceStep.status === 'fallback'
                  ? 'text-[var(--atlas-high)]'
                  : 'text-[var(--atlas-critical)]';

            return (
              <li key={station.agentId} className="relative flex items-stretch gap-2">
                <button
                  type="button"
                  onClick={() => traceStep && setSelectedStationId(traceStep.agentId)}
                  disabled={!traceStep}
                  className={`flex-1 text-left p-3.5 rounded-[6px] border transition-all space-y-1.5 ${
                    isSelected
                      ? 'border-[var(--atlas-teal)] bg-[var(--atlas-teal-wash)] shadow-[var(--atlas-shadow-sm)]'
                      : traceStep
                        ? 'border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] hover:bg-[var(--atlas-surface-alt)]'
                        : 'border-[var(--atlas-rule)] bg-[var(--atlas-surface-alt)] opacity-80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="font-bold text-[var(--atlas-teal)]">
                      STN {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className={`font-bold ${statusColor}`}>{statusLabel}</span>
                  </div>
                  <p className="font-display text-base font-bold text-[var(--atlas-ink)]">
                    {station.shortName}
                  </p>
                  <p className="text-[11px] text-[var(--atlas-muted)] leading-snug">
                    {traceStep ? traceStep.summary : station.role}
                  </p>
                  {traceStep && (
                    <p className="font-mono text-[10px] text-[var(--atlas-muted)] pt-1">
                      {traceStep.toolCalls.length} tool(s) · {traceStep.durationMs} ms
                    </p>
                  )}
                </button>

                {idx < STATION_ORDER.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="hidden lg:flex items-center text-[var(--atlas-rule-strong)] shrink-0 -mr-1"
                  >
                    <ArrowRight
                      className={`h-4 w-4 ${
                        traceStep ? 'text-[var(--atlas-teal)]' : 'text-[var(--atlas-rule-strong)]'
                      }`}
                    />
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Agent Trace as Radio Logbook */}
        <section
          aria-label="Agent radio logbook"
          className="xl:col-span-2 atlas-panel overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-[var(--atlas-rule)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-[var(--atlas-teal)]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[var(--atlas-ink)]">
                Radio Logbook — Station Trace &amp; Tool Calls
              </h2>
            </div>

            {agentTrace.length > 0 && (
              <button
                type="button"
                onClick={() => setShowFullLog((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-[var(--atlas-teal)] hover:underline min-h-[32px]"
              >
                <span>{showFullLog ? 'Hide technical log' : 'Show technical log'}</span>
                {showFullLog ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            )}
          </div>

          {agentTrace.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--atlas-muted)]">
              Click &ldquo;Run 6-Agent Pipeline&rdquo; to log transmissions from Image
              Interpretation, Damage Analysis, Spatial Reasoning, Prioritisation, Response Planning,
              and Verification Critic.
            </div>
          ) : (
            showFullLog && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface-alt)] font-mono text-[11px] uppercase text-[var(--atlas-muted)]">
                    <tr>
                      <th className="py-2.5 px-3 whitespace-nowrap">Seq / Time</th>
                      <th className="py-2.5 px-3">Agent</th>
                      <th className="py-2.5 px-3">Tool(s) Invoked</th>
                      <th className="py-2.5 px-3">Log Entry / Result</th>
                      <th className="py-2.5 px-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--atlas-rule)] align-top">
                    {agentTrace.map((step, index) => (
                      <tr
                        key={step.agentId}
                        className={
                          activeStation?.agentId === step.agentId
                            ? 'bg-[var(--atlas-teal-wash)]'
                            : 'hover:bg-[var(--atlas-surface-alt)]'
                        }
                      >
                        <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                          <div className="font-bold text-[var(--atlas-teal)]">
                            CH-{String(index + 1).padStart(2, '0')}
                          </div>
                          <div className="text-[11px] text-[var(--atlas-muted)]">
                            {step.durationMs} ms
                          </div>
                        </td>
                        <td className="py-3 px-3 min-w-[140px]">
                          <p className="font-semibold text-[var(--atlas-ink)]">{step.agentName}</p>
                          <div className="mt-0.5">
                            <SourceTag source={step.source} />
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] min-w-[170px]">
                          {step.toolCalls.length === 0 ? (
                            <span className="text-[var(--atlas-muted)]">—</span>
                          ) : (
                            <ul className="space-y-1.5">
                              {step.toolCalls.map((tc, idx) => (
                                <li
                                  key={idx}
                                  className="border-l-2 border-[var(--atlas-teal)] pl-2"
                                >
                                  <div className="font-semibold text-[var(--atlas-ink)]">
                                    {tc.toolName}({tc.inputSummary})
                                  </div>
                                  <div className="text-[var(--atlas-muted)]">
                                    → {tc.resultSummary} ({tc.durationMs}ms)
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                        <td className="py-3 px-3 min-w-[220px]">
                          <p className="text-[var(--atlas-ink)] leading-relaxed">{step.summary}</p>
                          {step.details && (
                            <p className="mt-1 text-[11px] text-[var(--atlas-muted)]">
                              {step.details}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold uppercase whitespace-nowrap">
                          <span
                            className={
                              step.status === 'completed'
                                ? 'text-[var(--atlas-safe)]'
                                : step.status === 'fallback'
                                  ? 'text-[var(--atlas-high)]'
                                  : 'text-[var(--atlas-critical)]'
                            }
                          >
                            {step.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </section>

        {/* Ask the Mission Panel */}
        <section className="atlas-panel-elevated flex flex-col h-[560px]">
          <div className="px-5 py-3.5 border-b border-[var(--atlas-rule)]">
            <h2 className="text-base font-bold text-[var(--atlas-ink)]">Ask the Mission</h2>
            <p className="text-xs text-[var(--atlas-muted)]">
              Grounded Q&amp;A using mission tools only; cites exact record IDs.
            </p>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {chatHistory.length === 0 && (
              <div className="text-xs text-[var(--atlas-muted)] space-y-2.5">
                <p className="font-mono uppercase text-[11px]">Sample queries:</p>
                <button
                  type="button"
                  onClick={() =>
                    setQuestion(
                      'Which zone needs boats first and why is the main bridge unavailable?',
                    )
                  }
                  className="block text-left text-[var(--atlas-teal)] hover:underline"
                >
                  &ldquo;Which zone needs boats first and why is the main bridge unavailable?&rdquo;
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setQuestion('How many stranded people were detected and at what coordinates?')
                  }
                  className="block text-left text-[var(--atlas-teal)] hover:underline"
                >
                  &ldquo;How many stranded people were detected and at what coordinates?&rdquo;
                </button>
              </div>
            )}

            {chatHistory.map((msg, idx) => (
              <div
                key={idx}
                className={`rounded-[5px] p-3 text-xs space-y-1.5 border ${
                  msg.role === 'user'
                    ? 'bg-[var(--atlas-teal)] text-[var(--atlas-on-accent)] border-[var(--atlas-teal)] ml-6'
                    : 'border-[var(--atlas-rule)] bg-[var(--atlas-surface-alt)] text-[var(--atlas-ink)] mr-4'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold uppercase text-[11px]">
                    {msg.role === 'user' ? 'Commander' : 'Mission Advisor'}
                  </span>
                  {msg.source && <SourceTag source={msg.source} />}
                </div>
                <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                {msg.citedIds && msg.citedIds.length > 0 && (
                  <p className="font-mono text-[11px] text-[var(--atlas-muted)]">
                    Cited IDs: {msg.citedIds.join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>

          {chatError && (
            <p
              role="alert"
              className="px-4 py-2 text-xs text-[var(--atlas-critical)] font-semibold"
            >
              {chatError}
            </p>
          )}

          <form
            onSubmit={(e) => void handleAskMission(e)}
            className="p-3 border-t border-[var(--atlas-rule)] flex items-center gap-2"
          >
            <label htmlFor="ask-mission-input" className="sr-only">
              Ask a question about the current mission
            </label>
            <input
              id="ask-mission-input"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about zones, routes, or detections..."
              className="flex-1 rounded-[4px] border border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] text-[var(--atlas-ink)] px-3 py-2 text-xs min-h-[40px]"
            />
            <button
              type="submit"
              disabled={asking || !scenarioLoaded}
              aria-label="Send mission question"
              className="atlas-btn-primary inline-flex items-center justify-center h-10 w-10 disabled:opacity-50 shrink-0"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
