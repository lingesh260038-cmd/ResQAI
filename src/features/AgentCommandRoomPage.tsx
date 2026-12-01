import React, {useState} from 'react';
import {Bot, CheckCircle2, Play, Send, ShieldAlert, Wrench} from 'lucide-react';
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
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Agent Command Room</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Sequential 6-agent orchestrator calling allow-listed server tools via Gemini function calling, validated with Zod and audited by the Verification Critic.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {!scenarioLoaded && (
            <button
              type="button"
              onClick={() => void loadDemoScenario()}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 min-h-[40px]"
            >
              Load Demo Scenario
            </button>
          )}
          <button
            type="button"
            onClick={() => void runFullAnalysis()}
            disabled={analysisRunning || !scenarioLoaded}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 min-h-[40px]"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>{analysisRunning ? 'Running 6 Agents...' : 'Run 6-Agent Pipeline'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Live Agent Execution Trace */}
        <section className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold">Live Agent Execution Trace</h2>
            {criticVerified !== null && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {criticVerified ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>Critic Verified</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="h-4 w-4 text-red-500" aria-hidden="true" />
                    <span className="text-red-600 dark:text-red-400">Critic Flagged Claims</span>
                  </>
                )}
              </span>
            )}
          </div>

          {agentTrace.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Click &ldquo;Run 6-Agent Pipeline&rdquo; to execute Image Interpretation, Damage Analysis, Spatial Reasoning, Prioritisation, Response Planning, and Verification Critic.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {agentTrace.map((step, index) => (
                <article key={step.agentId} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bot className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                      <h3 className="text-sm font-semibold">
                        0{index + 1}. {step.agentName}
                      </h3>
                      <SourceTag source={step.source} />
                    </div>
                    <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <span>Status: {step.status}</span>
                      <span>{step.durationMs} ms</span>
                    </div>
                  </div>

                  <p className="text-sm text-slate-800 dark:text-slate-200">{step.summary}</p>
                  {step.details && (
                    <p className="text-xs text-slate-600 dark:text-slate-400">{step.details}</p>
                  )}

                  {step.toolCalls.length > 0 && (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tool Calls ({step.toolCalls.length})</span>
                      </p>
                      <div className="space-y-1.5 text-xs font-mono">
                        {step.toolCalls.map((tc, idx) => (
                          <div key={idx} className="flex flex-wrap justify-between gap-2">
                            <span className="text-sky-700 dark:text-sky-300">
                              {tc.toolName}({tc.inputSummary})
                            </span>
                            <span className="text-slate-600 dark:text-slate-400">
                              {tc.resultSummary} · {tc.durationMs}ms [{tc.status}]
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Ask the Mission Panel */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-[620px]">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold">Ask the Mission</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Grounded Q&amp;A using mission tools only; cites exact record IDs.
            </p>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {chatHistory.length === 0 && (
              <div className="text-xs text-slate-500 dark:text-slate-400 space-y-2">
                <p>Try asking:</p>
                <button
                  type="button"
                  onClick={() => setQuestion('Which zone needs boats first and why is the main bridge unavailable?')}
                  className="block text-left text-sky-600 dark:text-sky-400 hover:underline"
                >
                  &ldquo;Which zone needs boats first and why is the main bridge unavailable?&rdquo;
                </button>
                <button
                  type="button"
                  onClick={() => setQuestion('How many stranded people were detected and at what coordinates?')}
                  className="block text-left text-sky-600 dark:text-sky-400 hover:underline"
                >
                  &ldquo;How many stranded people were detected and at what coordinates?&rdquo;
                </button>
              </div>
            )}

            {chatHistory.map((msg, idx) => (
              <div
                key={idx}
                className={`rounded-lg p-3 text-xs space-y-1.5 ${
                  msg.role === 'user'
                    ? 'bg-sky-600 text-white ml-6'
                    : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 mr-4'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{msg.role === 'user' ? 'Commander' : 'Mission Advisor'}</span>
                  {msg.source && <SourceTag source={msg.source} />}
                </div>
                <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                {msg.citedIds && msg.citedIds.length > 0 && (
                  <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Cited IDs: {msg.citedIds.join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>

          {chatError && (
            <p role="alert" className="px-4 py-2 text-xs text-red-600 dark:text-red-400">
              {chatError}
            </p>
          )}

          <form
            onSubmit={(e) => void handleAskMission(e)}
            className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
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
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs min-h-[40px]"
            />
            <button
              type="submit"
              disabled={asking || !scenarioLoaded}
              aria-label="Send mission question"
              className="inline-flex items-center justify-center h-10 w-10 rounded-lg bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 shrink-0"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
