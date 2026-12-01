# Security Policy & Threat Model — ResQAI

## 1. Threat Model

ResQAI processes disaster imagery, NavIC/GNSS NMEA receiver logs, UAV flight telemetry, facility locations, and emergency dispatch proposals. Primary threats include:

1. **Credential / API Key Leakage**: Exposure of `GEMINI_API_KEY` via client bundles, logs, or API responses.
2. **File Upload & Memory Abuse**: Oversized images or NMEA logs, spoofed MIME types (e.g., SVG/HTML disguised as PNG/JPEG), or malformed NMEA coordinates.
3. **Untrusted Tile Service / SSRF / CSP Drift**: Injection of arbitrary external tile URLs or non-HTTPS endpoints via `BHUVAN_WMS_URL`.
4. **LLM Prompt Injection & Hallucinated Actions**: Untrusted text in CSV/JSON telemetry or prompts attempting to manipulate Gemini agent outputs or invent non-existent zones/routes.
5. **Injection & Spreadsheet Attacks**: Cross-site scripting via map popups or CSV formula injection (`=`, `+`, `-`, `@`) when emergency reports are opened in Excel/LibreOffice.
6. **Availability / Quota Exhaustion**: Unbounded automated calls draining AI quota or saturating Render web service instances.
7. **Privacy & Ethical Misuse**: Facial recognition or re-identification of disaster survivors in UAV imagery.

## 2. Implemented Controls

| Control Area | Implementation | Location |
|---|---|---|
| **Server-Side Secret Isolation** | `GEMINI_API_KEY` is read exclusively in Node.js (`process.env`) and never exposed to Vite, `/api/config`, or logs. | `server/config.ts`, `server/geminiClient.ts` |
| **Bhuvan WMS Origin Allow-Listing & Dynamic CSP** | `BHUVAN_WMS_URL` is restricted strictly to `https:` on official `isro.gov.in` / `nrsc.gov.in` domains without embedded credentials. Production Helmet CSP adds ONLY that validated origin to `img-src`/`connect-src`. Google Maps stays disabled. | `server/config.ts`, `server/middleware/security.ts` |
| **NMEA 0183 Validation** | `.nmea`/`.txt` logs enforce a 1 MB size cap, 5,000-line limit, mandatory `$...*HH` XOR checksum verification, DMS range validation, and strict NavIC evidence checks (`GI`/GSA used PRNs vs `GSV` visibility only). | `src/lib/nmea.ts`, `src/features/DataIntakePage.tsx` |
| **Same-Origin Enforcement** | No wildcard CORS; mutating API routes verify matching `Origin` vs `Host` / `X-Forwarded-Host`. | `server/middleware/security.ts` |
| **Rate Limiting & Quota Caps** | Render `trust proxy` enabled; 120 req/min general limit, 25 req/min AI route limit, plus daily `MAX_DAILY_AI_CALLS` counter (default 250) and 60 s SHA-256 response cache. | `server/app.ts`, `server/middleware/security.ts`, `server/geminiClient.ts` |
| **Upload & Magic-Byte Validation** | Express JSON body capped at 7 MB; decoded image buffers capped at 6 MB in RAM; JPEG (`FF D8 FF`), PNG (`89 50 4E 47`), and WebP (`RIFF...WEBP`) magic bytes validated server-side. No disk writes. | `server/middleware/security.ts`, `server/routes/api.ts` |
| **Strict Schema & Tool Allow-Listing** | All API inputs and Gemini JSON outputs are parsed via Zod. Agents can only call 5 allow-listed server tools (`getDetections`, `findNearbyFacilities`, `computeRoute`, `scoreZones`, `allocateResources`). | `shared/schemas.ts`, `server/agents/tools.ts`, `server/agents/orchestrator.ts` |
| **Verification Critic & HITL Gate** | The Verification Critic cross-checks AI claims against mission IDs and stock limits. Dispatch recommendations require explicit operator Approve / Edit / Reject with a logged reason. | `server/agents/orchestrator.ts`, `src/features/PrioritiesAndResourcesPage.tsx` |
| **XSS & CSV Formula Safety** | Zero `dangerouslySetInnerHTML`; popup text escaping helper; CSV cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` are prefixed with `'`. | `src/lib/exports.ts` |
| **Privacy Safeguard** | No face recognition or survivor identification; MediaPipe detects coarse COCO `person`/`vehicle` classes and Gemini system prompts prohibit individual identification. | `src/features/UavDetectionPage.tsx`, `server/routes/api.ts` |
| **Safe Error Handling & Logging** | Generic HTTP errors to clients; structured JSON logs to `stdout` for Render logging without secrets or stack traces. | `server/app.ts`, `server/config.ts` |

## 3. Known Security & Scope Limits

- **Single-Instance In-Memory State**: Rate-limit counters, daily quota tracking, and mission state are stored in memory rather than an external database; scaling horizontally across multiple Render instances requires Redis backing for shared counters.
- **No End-User Authentication**: Designed as a single-tenant command station prototype; production multi-agency deployments should add SSO/RBAC before exposing `/api/*`.
- **SAR & Hyperspectral Imagery**: Accepted strictly as pre-rendered preview images without server-side raster GDAL/GeoTIFF parsing to avoid native binary parser attack surfaces.
