import React, {useState} from 'react';
import {CheckCircle2, Play, Radio, Send, ShieldAlert} from 'lucide-react';
import {SourceTag} from '../components/SeverityLabel.tsx';
import {useMission} from '../context/MissionContext.tsx';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  citedIds?: string[];
  source?: 'LIVE AI' | 'COMPUTED';
}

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

  const handleAskMission = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length < 2) return;

    setAsking(true);
    setChatError(null);
    setChatHistory((prev) => [...prev, {role: 'user', text: trimmed}]);
    setQuestion('');

    try {
      const resp = await fetch('/api/mission/ask', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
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

  return (
    <div className="space-y-6">
      <div className="atlas-panel atlas-header-contours px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <span className="font-mono text-xs uppercase tracking-wider text-[var(--atlas-muted)]">
            06 Agents · Radio Dispatch Logbook
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--atlas-ink)]">
            Agent Command Room
          </h1>
          <p className="text-sm text-[var(--atlas-muted)]">
            Sequential 6-agent orchestrator calling allow-listed server tools via Gemini function calling, validated with Zod and audited by the Verification Critic.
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
            className="atlas-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold disabled:opacity-50 min-h-[40px]"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>{analysisRunning ? 'Running 6 Agents...' : 'Run 6-Agent Pipeline'}</span>
          </button>
        </div>
      </div>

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
                Radio Logbook — Live Agent Trace
              </h2>
            </div>
            {criticVerified !== null && (
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-mono font-bold ${
                  criticVerified ? 'text-[var(--atlas-safe)]' : 'text-[var(--atlas-critical)]'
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

          {agentTrace.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--atlas-muted)]">
              Click &ldquo;Run 6-Agent Pipeline&rdquo; to log transmissions from Image Interpretation, Damage Analysis, Spatial Reasoning, Prioritisation, Response Planning, and Verification Critic.
            </div>
          ) : (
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
                    <tr key={step.agentId} className="hover:bg-[var(--atlas-surface-alt)]">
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
                              <li key={idx} className="border-l-2 border-[var(--atlas-teal)] pl-2">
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
                          <p className="mt-1 text-[11px] text-[var(--atlas-muted)]">{step.details}</p>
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
          )}
        </section>

        {/* Ask the Mission Panel */}
        <section className="atlas-panel flex flex-col h-[620px]">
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
                  onClick={() => setQuestion('Which zone needs boats first and why is the main bridge unavailable?')}
                  className="block text-left text-[var(--atlas-teal)] hover:underline"
                >
                  &ldquo;Which zone needs boats first and why is the main bridge unavailable?&rdquo;
                </button>
                <button
                  type="button"
                  onClick={() => setQuestion('How many stranded people were detected and at what coordinates?')}
                  className="block text-left text-[var(--atlas-teal)] hover:underline"
                >
                  &ldquo;How many stranded people were detected and at what coordinates?&rdquo;
                </button>
              </div>
            )}

            {chatHistory.map((msg, idx) => (
              <div
                key={idx}
                className={`rounded-[3px] p-3 text-xs space-y-1.5 border ${
                  msg.role === 'user'
                    ? 'bg-[var(--atlas-teal)] text-[var(--atlas-on-accent)] border-[var(--atlas-teal)] ml-6'
                    : 'border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface-alt)] text-[var(--atlas-ink)] mr-4'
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
            <p role="alert" className="px-4 py-2 text-xs text-[var(--atlas-critical)] font-semibold">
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
              className="flex-1 rounded-[2px] border border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] text-[var(--atlas-ink)] px-3 py-2 text-xs min-h-[40px]"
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
