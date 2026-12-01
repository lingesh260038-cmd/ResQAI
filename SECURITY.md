# Security Policy & Threat Model — ResQAI

## 1. Threat Model

ResQAI processes disaster imagery, NavIC/GNSS NMEA receiver logs, UAV flight telemetry, facility locations, and emergency dispatch proposals. Primary threats include:

1. **Credential / API Key Leakage**: Exposure of `GEMINI_API_KEY` via client bundles, logs, or API responses.
2. **File Upload & Memory Abuse**: Oversized images or NMEA logs, spoofed MIME types (e.g., SVG/HTML disguised as PNG/JPEG), or malformed NMEA coordinates.
3. **Untrusted Tile Service / SSRF / CSP Drift**: Injection of arbitrary external tile URLs or non-HTTPS endpoints via `BHUVAN_WMS_URL`, or overly permissive CSP/framing policies.
4. **LLM Prompt Injection & Hallucinated Actions**: Untrusted text in CSV/JSON telemetry or prompts attempting to manipulate Gemini agent outputs or invent non-existent zones/routes.
5. **Injection & Spreadsheet Attacks**: Cross-site scripting via Leaflet map tooltips/popups or CSV formula injection (`=`, `+`, `-`, `@`) when emergency reports are opened in Excel/LibreOffice.
6. **Availability / Quota Exhaustion**: Unbounded automated calls draining AI quota or saturating Render web service instances.
7. **Privacy & Ethical Misuse**: Facial recognition or re-identification of disaster survivors in UAV imagery.

## 2. Implemented Controls

| Control Area | Implementation | Location |
|---|---|---|
| **Server-Side Secret Isolation** | `GEMINI_API_KEY` is read exclusively in Node.js (`process.env`) and never exposed to Vite, `/api/config`, or logs. | `server/config.ts`, `server/geminiClient.ts` |
| **Bhuvan WMS Allow-Listing & Dynamic CSP** | `BHUVAN_WMS_URL` is restricted strictly to `https:` on official `isro.gov.in` / `nrsc.gov.in` domains without embedded credentials. Production Helmet CSP (`NODE_ENV=production`) sets `frame-ancestors 'self'`, restricts `connect-src` to `'self'`, `https://storage.googleapis.com`, `blob:`, and (when configured) the validated Bhuvan origin (no `tfhub.dev`). Development skips Helmet CSP so the preview iframe works. | `server/config.ts`, `server/middleware/security.ts` |
| **NMEA 0183 Validation** | `.nmea`/`.txt` logs enforce a 1 MB size cap, 5,000-line limit, mandatory `$...*HH` XOR checksum verification, DMS range validation, and strict NavIC evidence checks (`GI`/GSA used PRNs vs `GSV` visibility only). | `src/lib/nmea.ts`, `src/features/DataIntakePage.tsx` |
| **Same-Origin Enforcement** | No wildcard CORS; `/api/*` verifies `Origin` against the HTTP `Host` header (or `APP_URL` host if configured) and ignores client-supplied `X-Forwarded-Host` headers. | `server/middleware/security.ts` |
| **Rate Limiting, Timeouts & Quota Caps** | Render `trust proxy` enabled; 120 req/min general `/api` limit, 25 req/min single-call AI route limit, strict 6 req/min limit on `/api/agents/run`, and 12-call per-run Gemini cap in the agent orchestrator. Daily `MAX_DAILY_AI_CALLS` counter (default 250) counts every Gemini request attempt including retries, aborts timed-out calls at 18 s via `AbortController`, and skips retries on quota (`429`) or invalid-request (`400`/`401`/`403`/`404`/schema) errors. 60 s TTL (64-entry LRU) SHA-256 cache hashes complete image bytes + MIME type + model. | `server/app.ts`, `server/middleware/security.ts`, `server/geminiClient.ts`, `server/agents/orchestrator.ts` |
| **Upload & Magic-Byte Validation** | Express JSON body capped at 7 MB (returning JSON 413); malformed JSON returns JSON 400; unknown `/api/*` routes return JSON 404. Decoded image buffers are capped at 6 MB in RAM; JPEG (`FF D8 FF`), PNG (`89 50 4E 47`), and WebP (`RIFF...WEBP`) magic bytes validated server-side. No disk writes. | `server/app.ts`, `server/middleware/security.ts`, `server/routes/api.ts` |
| **Strict Schema & Tool Allow-Listing** | All API inputs and Gemini JSON outputs are parsed via Zod. Agents 1–5 invoke only 5 allow-listed server tools (`getDetections`, `findNearbyFacilities`, `computeRoute`, `scoreZones`, `allocateResources`), and `allocateResources()` deterministically enforces stock and road-access rules. | `shared/schemas.ts`, `server/agents/tools.ts`, `server/agents/orchestrator.ts` |
| **Verification Critic & HITL Gate** | Upstream Live AI agent `citedRecordIds` are verified against `validEntityIds`. The Verification Critic audits upstream agent summaries/details and cited IDs against valid mission IDs and deterministic `scoredZones` priority scores (via Gemini in `LIVE AI` mode, or regex ID matching against mission entity IDs in fallback mode). Dispatch recommendations require explicit operator Approve / Edit / Reject with a logged reason. | `server/agents/orchestrator.ts`, `src/features/PrioritiesAndResourcesPage.tsx` |
| **XSS & CSV Formula Safety** | Zero `dangerouslySetInnerHTML`; Leaflet zone tooltip text and popup text are HTML-escaped via `escapeHtmlText`; CSV cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` are prefixed with `'`. | `src/components/LeafletBhuvanMap.tsx`, `src/lib/exports.ts` |
| **Privacy Safeguard** | No face recognition or survivor identification; MediaPipe detects coarse COCO `person`/`vehicle` classes and Gemini system prompts prohibit individual identification. | `src/features/UavDetectionPage.tsx`, `server/routes/api.ts` |
| **Safe Error Handling & Logging** | Generic JSON HTTP errors to clients; structured JSON logs to `stdout` without secrets or stack traces. | `server/app.ts`, `server/config.ts` |

## 3. Known Security & Scope Limits

- **No Sign-In / Authentication**: ResQAI has **no user sign-in or authentication**; production multi-agency deployments should place authentication/RBAC (SSO/IAP) in front of `/api/*`.
- **In-Memory Limits Reset on Restart**: All IP rate-limit counters, the daily `MAX_DAILY_AI_CALLS` quota counter, the 60 s AI response cache, and mission state are stored in process memory and **reset whenever the Node.js server restarts** (scaling horizontally across multiple instances requires Redis backing).
- **SAR & Hyperspectral Imagery**: Accepted strictly as pre-rendered preview images without server-side raster GDAL/GeoTIFF parsing to avoid native binary parser attack surfaces.
