import {CheckCircle2, ExternalLink, Info} from 'lucide-react';
import {useMission} from '../context/MissionContext.tsx';

export default function AboutAndHelpPage() {
  const {runtimeConfig} = useMission();

  const services = [
    {
      name: 'Gemini API (@google/genai)',
      role: 'Multimodal structural/flood damage JSON detection, change crop classification, 6-agent function calling, Ask the Mission Q&A, and multilingual reports.',
      file: 'server/geminiClient.ts · server/routes/api.ts · server/agents/orchestrator.ts',
      docUrl: 'https://ai.google.dev/gemini-api/docs',
      status: runtimeConfig?.geminiConfigured
        ? `Active (${runtimeConfig.geminiModel})`
        : 'Fallback (rule-based local mode — set GEMINI_API_KEY)',
      active: Boolean(runtimeConfig?.geminiConfigured),
    },
    {
      name: 'MediaPipe Tasks Vision (@mediapipe/tasks-vision)',
      role: 'On-device person, vehicle, and boat detection in uploaded UAV video using EfficientDet-Lite0 with GPU delegate and CPU fallback; WASM self-hosted.',
      file: 'src/features/UavDetectionPage.tsx · vite.config.ts',
      docUrl: 'https://ai.google.dev/edge/mediapipe/solutions/vision/object_detector/web_js',
      status: 'Active (Browser edge inference + self-hosted WASM)',
      active: true,
    },
    {
      name: 'NavIC / GNSS NMEA Receiver Log Processing',
      role: 'Parses .nmea/.txt GGA, RMC, GSA, and GSV logs with XOR checksum validation, degrees-minutes conversion, NavIC verification labels, and fusion with separate attitude/AGL telemetry.',
      file: 'src/lib/nmea.ts · src/features/DataIntakePage.tsx',
      docUrl: 'https://www.isro.gov.in/SatelliteNavigation.html',
      status: 'Active (NMEA receiver log processing — no live hardware test claimed)',
      active: true,
    },
    {
      name: 'Leaflet + ISRO / NRSC Bhuvan WMS Base Layer',
      role: 'Interactive Leaflet tactical map with optional HTTPS Bhuvan WMS base layer read from BHUVAN_WMS_URL / BHUVAN_WMS_LAYER via /api/config; falls back to SVG map if unset or tiles fail.',
      file: 'src/components/LeafletBhuvanMap.tsx · src/features/LiveMapPage.tsx · server/config.ts',
      docUrl: 'https://bhuvan.nrsc.gov.in/',
      status: runtimeConfig?.bhuvanConfigured
        ? `Configured (${runtimeConfig.bhuvanWmsOrigin} — active in Live Map only when tiles actually load)`
        : 'Fallback (Built-in SVG Tactical Map active — set BHUVAN_WMS_URL & BHUVAN_WMS_LAYER)',
      active: Boolean(runtimeConfig?.bhuvanConfigured),
    },
    {
      name: 'Google Maps JavaScript API',
      role: 'Disabled per configuration; replaced by Leaflet + optional Bhuvan WMS and built-in SVG fallback.',
      file: 'server/config.ts · server/routes/api.ts',
      docUrl: 'https://leafletjs.com/',
      status: 'Disabled',
      active: false,
    },
    {
      name: 'Render Web Service Hosting',
      role: 'Stateless Node.js + Express web service on 0.0.0.0:$PORT with trust proxy rate-limiting, /api/health check, and structured JSON logs to stdout.',
      file: 'render.yaml · server.ts · server/app.ts',
      docUrl: 'https://render.com/docs',
      status: `Active (env: ${runtimeConfig?.environment ?? 'development'})`,
      active: true,
    },
  ];

  const requirementRows = [
    [
      '1. Collect & combine multimodal, multisource, multi-temporal data',
      'Data Intake + Demo Flood Generator (satellite before/after, SAR preview, UAV video, NavIC NMEA receiver logs, attitude CSV/JSON, intrinsics, GeoJSON roads/facilities, resource CSV)',
    ],
    [
      '2. Detect objects & damage (people, vehicles, buildings, roads, flood)',
      'On-device MediaPipe EfficientDet-Lite0 with IoU tracking (UAV) + Gemini multimodal JSON damage boxes (buildings, bridges, roads, flood)',
    ],
    [
      '3. Find real-world locations via GNSS, orientation & intrinsics',
      'NavIC/GNSS NMEA receiver position + separate attitude/AGL telemetry fused into ENU ray-plane intersection in src/lib/georeference.ts with intrinsics scaling & horizon rejection',
    ],
    [
      '4. Analyse locations, nearby facilities & accessible routes',
      'Haversine facility proximity + Dijkstra road graph routing excluding blocked edges & separating boat vs. wheeled-ambulance corridors',
    ],
    [
      '5. Coordinate specialised AI agents',
      '6-agent sequential orchestrator (Image, Damage, Spatial, Prioritisation, Response Planning, Verification Critic) calling Zod-validated server tools',
    ],
    [
      '6. Recommend explainable response actions',
      'Weighted 100-pt priority formula, "Why this zone?" evidence links, What-If simulator, and Human-in-the-Loop Approve/Edit/Reject log',
    ],
    [
      '7. Annotated video, map & GeoJSON/CSV + <=10m accuracy evaluation',
      'MediaRecorder WebM export, Live Map (Leaflet Bhuvan WMS / SVG fallback) with video frame seek, GeoJSON/CSV exports, and Accuracy Lab <=10m test',
    ],
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">About ResQAI &amp; Architecture</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Emergency command centre built for the PromptWars × TechSpark challenge, supporting NavIC NMEA receiver log processing and optional ISRO/NRSC Bhuvan WMS tiles on Leaflet (no ISRO endorsement or live NavIC hardware testing claimed).
        </p>
      </div>

      {/* Services Table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold">Services Integration &amp; Runtime Status</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3 px-4">Service</th>
                <th className="py-3 px-4">Role in App</th>
                <th className="py-3 px-4">Source File(s)</th>
                <th className="py-3 px-4">Runtime Status</th>
                <th className="py-3 px-4">Docs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {services.map((svc) => (
                <tr key={svc.name}>
                  <td className="py-3 px-4 font-semibold">{svc.name}</td>
                  <td className="py-3 px-4 max-w-xs text-slate-600 dark:text-slate-300">{svc.role}</td>
                  <td className="py-3 px-4 font-mono text-[11px]">{svc.file}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center gap-1.5 font-medium ${
                        svc.active
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {svc.active ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{svc.status}</span>
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <a
                      href={svc.docUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline"
                    >
                      <span>Docs</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Requirement Mapping */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold">Problem Statement Requirement Mapping</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3 px-4">Problem Statement Line</th>
                <th className="py-3 px-4">Implemented Capability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {requirementRows.map(([req, impl]) => (
                <tr key={req}>
                  <td className="py-3 px-4 font-medium">{req}</td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{impl}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Limitations & Edge Hardware Porting */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5 text-xs">
          <h2 className="text-base font-semibold">Known Assumptions &amp; Limitations</h2>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600 dark:text-slate-300">
            <li>
              <strong>Flat-ground georeferencing assumption:</strong> ENU ray intersection assumes local ground is level at height <em>h</em>; steep terrain requires a Digital Elevation Model (DEM) ray-marcher.
            </li>
            <li>
              <strong>SAR &amp; Hyperspectral:</strong> Accepted only as pre-rendered preview images (JPEG/PNG/WebP), not raw complex SLC/ENVI sensor cubes.
            </li>
            <li>
              <strong>Change Detection:</strong> Pixel deltas smaller than a few pixels, or caused by camera parallax, shadows, or seasonal variation, cannot be reliably judged automatically.
            </li>
            <li>
              <strong>Simulated Dispatch:</strong> Resource routing and operator approvals are decision-support simulations only.
            </li>
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5 text-xs">
          <h2 className="text-base font-semibold">Edge Processing &amp; Embedded GPU Porting</h2>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            Video detection runs entirely in the browser using MediaPipe Tasks Vision WebGPU/WASM (described honestly as <strong>browser edge processing</strong>; it has not been tested on embedded GPU hardware).
          </p>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            To port onto an embedded UAV companion computer (e.g., NVIDIA Jetson Orin Nano or Google Coral): compile EfficientDet-Lite0 / YOLOv8n to TensorRT FP16 or EdgeTPU TFLite, stream MAVLink/ROS2 telemetry synchronized by monotonic PTS timestamps into the same TypeScript/C++ ENU georeferencing module, and transmit only compact GeoJSON detections over low-bandwidth links.
          </p>
        </div>
      </section>
    </div>
  );
}
