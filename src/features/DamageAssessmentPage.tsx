import {useState} from 'react';
import {AlertCircle, ScanSearch} from 'lucide-react';
import {DamageSeverityIndicator, SourceTag} from '../components/SeverityLabel.tsx';
import {useMission} from '../context/MissionContext.tsx';
import type {DamageAssessmentItem} from '../../shared/types.ts';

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
        headers: {'Content-Type': 'application/json'},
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
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Multimodal Damage Assessment</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            MediaPipe COCO models do not detect building collapse or floodwater damage, so Gemini
            multimodal vision identifies damaged structures, roads, bridges, and flooded areas with
            strict JSON boxes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 p-1 bg-white dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setSelectedSource('after')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md min-h-[34px] ${
                selectedSource === 'after'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              Optical Post-Event
            </button>
            <button
              type="button"
              onClick={() => setSelectedSource('sar')}
              disabled={!sarPreviewUrl}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md min-h-[34px] disabled:opacity-40 ${
                selectedSource === 'sar'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              SAR Preview
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleAnalyzeWithGemini()}
            disabled={loading || !activeImageUrl}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 min-h-[40px]"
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
          className="rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-4 py-3 text-sm text-red-800 dark:text-red-200 flex items-center gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorText}</span>
        </div>
      )}

      {summaryText && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-slate-700 dark:text-slate-300">
          <span className="font-semibold">Assessment Summary: </span>
          {summaryText}
        </div>
      )}

      {/* Annotated Imagery Frame */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        {!activeImageUrl ? (
          <div className="py-16 text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No post-disaster imagery loaded yet.
            </p>
            <button
              type="button"
              onClick={() => void loadDemoScenario()}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 min-h-[40px]"
            >
              Load Demo Scenario
            </button>
          </div>
        ) : (
          <div className="relative w-full max-w-4xl mx-auto rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800">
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
                    ? '#dc2626'
                    : item.damageLevel === 'major'
                      ? '#d97706'
                      : item.damageLevel === 'minor'
                        ? '#eab308'
                        : '#16a34a';
                return (
                  <g key={item.id}>
                    <rect
                      x={xmin}
                      y={ymin}
                      width={Math.max(4, xmax - xmin)}
                      height={Math.max(4, ymax - ymin)}
                      fill={stroke}
                      fillOpacity={0.12}
                      stroke={stroke}
                      strokeWidth={4}
                    />
                    <rect
                      x={xmin}
                      y={Math.max(0, ymin - 28)}
                      width={210}
                      height={26}
                      fill={stroke}
                    />
                    <text
                      x={xmin + 6}
                      y={Math.max(18, ymin - 9)}
                      fill="#ffffff"
                      fontSize="16"
                      fontWeight="bold"
                      fontFamily="monospace"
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
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold">Detected Damage Inventory ({damageItems.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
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
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {damageItems.map((item) => (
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
                  <td className="py-2.5 px-4 max-w-md text-slate-600 dark:text-slate-300">
                    {item.reason}
                  </td>
                  <td className="py-2.5 px-4">
                    <SourceTag source={item.source} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
