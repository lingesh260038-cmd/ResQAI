import { useState } from 'react';
import { AlertCircle, ScanSearch } from 'lucide-react';
import { DamageSeverityIndicator, SourceTag } from '../components/SeverityLabel.tsx';
import { useMission } from '../context/MissionContext.tsx';
import type { DamageAssessmentItem } from '../../shared/types.ts';

async function imageUrlToResizedJpegBase64(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.width || 800, img.height || 520));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((img.width || 800) * scale));
      canvas.height = Math.max(1, Math.round((img.height || 520) * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => reject(new Error('Failed to decode selected image'));
    img.src = url;
  });
}

export default function DamageAssessmentPage() {
  const {
    afterImageUrl,
    sarPreviewUrl,
    damageItems,
    setDamageItems,
    lowConnectivity,
    loadDemoScenario,
  } = useMission();

  const [selectedSource, setSelectedSource] = useState<'after' | 'sar'>('after');
  const [loading, setLoading] = useState(false);
  const [summaryText, setSummaryText] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const activeImageUrl = selectedSource === 'sar' && sarPreviewUrl ? sarPreviewUrl : afterImageUrl;

  const handleAnalyzeWithGemini = async () => {
    if (!activeImageUrl) {
      setErrorText('Load the demo scenario or upload an image in Data Intake first.');
      return;
    }

    setLoading(true);
    setErrorText(null);

    try {
      const jpegBase64 = await imageUrlToResizedJpegBase64(activeImageUrl);
      const resp = await fetch('/api/damage/assess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: jpegBase64,
          mimeType: 'image/jpeg',
          contextLabel: selectedSource === 'sar' ? 'SAR preview' : 'Post-flood optical',
          lowConnectivity,
        }),
      });

      const body = (await resp.json()) as {
        summary?: string;
        items?: DamageAssessmentItem[];
        error?: string;
      };

      if (!resp.ok || !body.items) {
        throw new Error(body.error || 'Damage assessment request failed.');
      }

      setDamageItems(body.items);
      setSummaryText(body.summary ?? null);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to assess damage.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="atlas-panel-elevated atlas-header-contours px-5 py-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <span className="font-mono text-xs uppercase tracking-wider text-[var(--atlas-muted)]">
            03 Assess · Multimodal Structural &amp; Flood Analysis
          </span>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[var(--atlas-ink)]">
            Assess Structural &amp; Flood Damage
          </h1>
          <p className="text-sm text-[var(--atlas-muted)] max-w-3xl">
            Gemini vision inspects post-flood satellite or SAR previews to locate damaged buildings,
            bridges, roads, and flooded ground with strict bounding boxes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-[3px] border border-[var(--atlas-rule-strong)] p-1 bg-[var(--atlas-surface)]">
            <button
              type="button"
              onClick={() => setSelectedSource('after')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-[2px] min-h-[34px] ${
                selectedSource === 'after'
                  ? 'bg-[var(--atlas-teal)] text-[var(--atlas-on-accent)]'
                  : 'text-[var(--atlas-ink)] hover:bg-[var(--atlas-surface-alt)]'
              }`}
            >
              Optical Post-Event
            </button>
            <button
              type="button"
              onClick={() => setSelectedSource('sar')}
              disabled={!sarPreviewUrl}
              className={`px-3 py-1.5 text-xs font-semibold rounded-[2px] min-h-[34px] disabled:opacity-40 ${
                selectedSource === 'sar'
                  ? 'bg-[var(--atlas-teal)] text-[var(--atlas-on-accent)]'
                  : 'text-[var(--atlas-ink)] hover:bg-[var(--atlas-surface-alt)]'
              }`}
            >
              SAR Preview
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleAnalyzeWithGemini()}
            disabled={loading || !activeImageUrl}
            className="atlas-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold disabled:opacity-50 min-h-[40px]"
          >
            <ScanSearch className="h-4 w-4" aria-hidden="true" />
            <span>{loading ? 'Analyzing Image...' : 'Assess Damage with Gemini'}</span>
          </button>
        </div>
      </div>

      {errorText && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-[3px] border border-[var(--atlas-critical)] bg-[var(--atlas-critical-wash)] px-4 py-3 text-sm text-[var(--atlas-ink)] flex items-center gap-2"
        >
          <AlertCircle
            className="h-4 w-4 shrink-0 text-[var(--atlas-critical)]"
            aria-hidden="true"
          />
          <span>{errorText}</span>
        </div>
      )}

      {summaryText && (
        <div className="atlas-panel px-4 py-3 text-sm text-[var(--atlas-ink)]">
          <span className="font-mono font-semibold text-[var(--atlas-teal)] mr-2">SUMMARY:</span>
          {summaryText}
        </div>
      )}

      {/* Annotated Imagery Frame */}
      <section className="atlas-panel-elevated p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[var(--atlas-muted)]">
          <span>
            DAMAGE INTERPRETATION PLATE ·{' '}
            {selectedSource === 'sar' ? 'SAR PREVIEW' : 'POST-FLOOD OPTICAL'}
          </span>
          <span>{damageItems.length} annotated region(s)</span>
        </div>
        {!activeImageUrl ? (
          <div className="py-16 text-center space-y-3">
            <p className="text-sm text-[var(--atlas-muted)]">
              No post-disaster imagery loaded yet.
            </p>
            <button
              type="button"
              onClick={() => void loadDemoScenario()}
              className="atlas-btn-primary px-4 py-2 text-xs font-semibold min-h-[40px]"
            >
              Load Demo Scenario
            </button>
          </div>
        ) : (
          <div className="relative w-full max-w-4xl mx-auto rounded-[2px] overflow-hidden border border-[var(--atlas-rule-strong)]">
            <img
              src={activeImageUrl}
              alt="Post-disaster satellite imagery with damage bounding boxes"
              className="w-full h-auto block"
            />
            <svg
              viewBox="0 0 1000 1000"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full pointer-events-none"
              aria-hidden="true"
            >
              {damageItems.map((item) => {
                const [ymin, xmin, ymax, xmax] = item.box2d;
                const stroke =
                  item.damageLevel === 'destroyed'
                    ? 'var(--atlas-critical)'
                    : item.damageLevel === 'major'
                      ? 'var(--atlas-high)'
                      : item.damageLevel === 'minor'
                        ? 'var(--atlas-route)'
                        : 'var(--atlas-safe)';
                return (
                  <g key={item.id}>
                    <rect
                      x={xmin}
                      y={ymin}
                      width={Math.max(4, xmax - xmin)}
                      height={Math.max(4, ymax - ymin)}
                      fill={stroke}
                      fillOpacity={0.14}
                      stroke={stroke}
                      strokeWidth={4}
                    />
                    <rect
                      x={xmin}
                      y={Math.max(0, ymin - 28)}
                      width={235}
                      height={26}
                      fill={stroke}
                    />
                    <text
                      x={xmin + 6}
                      y={Math.max(18, ymin - 9)}
                      fill="var(--atlas-on-accent)"
                      fontSize="15"
                      fontWeight="bold"
                      fontFamily="var(--font-mono)"
                    >
                      {`${item.id} ${item.className} (${item.damageLevel})`}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </section>

      {/* Accessible Table */}
      <section className="atlas-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--atlas-rule)]">
          <h2 className="text-base font-bold text-[var(--atlas-ink)]">
            Detected Damage Inventory ({damageItems.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--atlas-rule)] text-[var(--atlas-muted)] font-mono">
              <tr>
                <th className="py-2.5 px-4">ID</th>
                <th className="py-2.5 px-4">Class</th>
                <th className="py-2.5 px-4">Damage Level</th>
                <th className="py-2.5 px-4 text-right">Conf</th>
                <th className="py-2.5 px-4">Box [ymin,xmin,ymax,xmax]</th>
                <th className="py-2.5 px-4">Reason</th>
                <th className="py-2.5 px-4">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--atlas-rule)]">
              {damageItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 px-4 text-center text-[var(--atlas-muted)]">
                    {summaryText ??
                      'No damage detections returned. Run Gemini analysis online or load the built-in SIMULATED SAMPLE demo.'}
                  </td>
                </tr>
              ) : (
                damageItems.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 px-4 font-mono">{item.id}</td>
                    <td className="py-2.5 px-4 font-medium">{item.className}</td>
                    <td className="py-2.5 px-4">
                      <DamageSeverityIndicator level={item.damageLevel} />
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {(item.confidence * 100).toFixed(0)}%
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      [{item.box2d.join(', ')}]
                    </td>
                    <td className="py-2.5 px-4 max-w-md text-[var(--atlas-muted)]">
                      {item.reason}
                    </td>
                    <td className="py-2.5 px-4">
                      <SourceTag source={item.source} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
