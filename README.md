# ResQAI — Agentic Disaster Assessment & Emergency Response System

**ResQAI** is an end-to-end multimodal geospatial command centre built for rapid flood and disaster triage. An emergency responder ingests satellite before/after imagery, UAV video + attitude telemetry + **NavIC/GNSS NMEA receiver logs**, camera intrinsics, facility/road GeoJSON, and relief stock CSVs; detects persons and vehicles on-device in the browser; assesses structural damage and temporal change; inspects verified priorities, flooded road detours, and dispatches on an interactive **Leaflet** map (with optional **ISRO/NRSC Bhuvan WMS** basemap and automatic SVG fallback); and exports multilingual situation reports and operator decision logs.

> **Honesty & Data Provenance**: Every metric, detection, score, and route displays its explicit source tag (`LIVE AI`, `ON-DEVICE`, `COMPUTED`, or `SIMULATED SAMPLE`). No AI output, accuracy figure, live NavIC hardware test, or live satellite feed is fabricated.

---

## System Architecture

```mermaid
flowchart LR
  subgraph Client["Browser Command Centre (React 19 + TS + Tailwind)"]
    UI["11 Operational Modules + Dark/Light + WCAG 2.2 AA"]
    NMEA["NMEA 0183 Receiver Log Processor\n(GGA, RMC, GSA, GSV + Checksum + Attitude Fusion)"]
    MP["MediaPipe Tasks Vision\n(EfficientDet-Lite0 + Local WASM + IoU Tracker)"]
    GEO["Pure TS Geospatial Math\n(ENU Projection, Uncertainty, Scoring, Dijkstra)"]
    WW["Web Worker\n(3-Pt Affine, Brightness Norm, Tile Diff)"]
    MAP["Live Map\n(Leaflet + Optional Bhuvan WMS / Built-in SVG Fallback)"]
  end

  subgraph Server["Node + Express + TypeScript (Render 0.0.0.0:$PORT)"]
    SEC["Production Helmet CSP (frame-ancestors 'self' + Bhuvan) + Same-Origin + Rate Limiters + Magic-Byte Check"]
    API["/api/health · /api/config · /api/damage/assess\n/api/change/classify · /api/agents/run · /api/mission/ask · /api/reports/situation"]
    ORCH["6-Agent Orchestrator + 5 Allow-Listed Tools + Verification Critic"]
    LOG["Structured JSON Logs -> stdout"]
  end

  subgraph External["Configured External Services"]
    GEM["Gemini API (@google/genai)"]
    MPS["MediaPipe GCS Model Storage"]
    BHV["ISRO / NRSC Bhuvan WMS (Optional, HTTPS Only)"]
  end

  UI --> NMEA --> GEO
  UI --> MP --> MPS
  MP --> GEO
  UI --> WW
  UI --> MAP --> BHV
  Client -->|Same-Origin JSON/Base64| SEC --> API --> ORCH
  ORCH -->|Server-Only Key + Quota + 60s Cache| GEM
  ORCH --> LOG
```

## Six-Agent Workflow & Verification

1. **Image Interpretation Agent**: Calls `getDetections` to summarize on-device MediaPipe UAV detections and Gemini damage records.
2. **Damage Analysis Agent**: Calls `getDetections` to rank destroyed/major infrastructure impacts across zones.
3. **Spatial Reasoning Agent**: Calls `findNearbyFacilities` and `computeRoute` to evaluate facility proximity and blocked/flooded corridor constraints (ENU pixel-to-WGS84 projection and `>= 0.05` nadir uncertainty flagging happen client-side in `src/lib/georeference.ts`).
4. **Prioritisation Agent**: Calls `scoreZones` to apply the transparent deterministic formula `0.30*damage + 0.25*population + 0.20*peopleDetected + 0.15*facilityProximity + 0.10*accessDifficulty` and exposes per-factor "Why this zone?" bars.
5. **Resource Allocator**: Calls `allocateResources`, running Dijkstra shortest path (`blocked` excluded, `flooded` restricted to boats/amphibious teams, ambulances restricted to open roads) while strictly capping allocations at available stock.
6. **Verification Critic**: Audits upstream agent summaries, details, and cited IDs against valid mission entity IDs (`validEntityIds`) and deterministic `scoredZones` priority scores (using Gemini in `LIVE AI` mode, or regex ID verification against mission IDs in `COMPUTED` fallback mode). Upstream `citedRecordIds` from Agents 1–5 are also checked deterministically against `validEntityIds`, and dispatch recommendations require Human-in-the-Loop (HITL) operator Approve / Edit / Reject with logged reasons.

---

## NavIC NMEA Receiver Log Processing

ResQAI supports **NMEA 0183 receiver log processing** (`.nmea` or `.txt`, up to 1 MB and 5,000 lines) for `GGA`, `RMC`, `GSA`, and `GSV` sentences:

- **Strict Validation**: Every sentence must pass `$...*HH` XOR checksum validation before parsing. Degrees-minutes (`ddmm.mmmm` / `dddmm.mmmm`) are converted cleanly to signed decimal degrees across all four hemispheres (`N`/`S`/`E`/`W`).
- **Evidence-Based NavIC Labelling**:
  - **`NavIC only`**: `GI` talker fix or GSA confirming exclusively NavIC (`GI` / `systemId=6`) satellites used in the fix.
  - **`Mixed GNSS including NavIC`**: Multi-constellation fix (`GN`) with GSA evidence (`GI` or `systemId=6` with used PRNs) confirming NavIC satellites participated in the fix alongside other constellations.
  - **`NavIC use not verified`**: Combined `GN` talker alone without NavIC GSA fix evidence, or `GIGSV` visibility messages without `GSA` fix usage (`GSV` shows visibility only, never use in the position fix).
- **Date & Attitude Separation**: Because `GGA` has no date field, ResQAI extracts UTC dates from `RMC` or prompts the operator for the UTC mission date without inventing one. NMEA supplies drone position only; camera pitch, roll, yaw, and height above ground come strictly from separate attitude telemetry and are never invented.
- **No Live Hardware Claim**: Includes a compact, checksum-valid `SIMULATED SAMPLE` NMEA log for reproducible testing; no live NavIC receiver hardware testing is claimed.

---

## Services Used & Runtime Status

| Service | Purpose in ResQAI | Primary File(s) | Status Behavior | Documentation |
|---|---|---|---|---|
| **Gemini API (`@google/genai`)** | Server-side multimodal damage bounding boxes (`box_2d`), change crop classification, 6-agent function calling, Ask the Mission Q&A, English/Tamil/Hindi situation reports. Model set via `GEMINI_MODEL` (default `gemini-4-hydrogen`). | `server/geminiClient.ts`, `server/agents/orchestrator.ts`, `server/routes/api.ts` | Active when `GEMINI_API_KEY` is set; when absent or in Low-Connectivity Mode, `/api/damage/assess` returns empty detections (`"AI damage analysis unavailable"`), change crops show computed pixel deltas, and agent/report endpoints run deterministic `COMPUTED` fallbacks (`SIMULATED SAMPLE` detections appear only in the built-in demo). | https://ai.google.dev/gemini-api/docs |
| **MediaPipe Tasks Vision** | In-browser on-device `person` and `vehicle` detection on UAV video with GPU delegate & CPU fallback; WASM copied from `@mediapipe/tasks-vision` into `dist/mediapipe/wasm`; EfficientDet-Lite0 fetched from GCS at runtime. | `src/features/UavDetectionPage.tsx`, `vite.config.ts` | Active in browser (`ON-DEVICE`) with local WASM hosting. | https://ai.google.dev/edge/mediapipe/solutions/vision/object_detector |
| **NavIC NMEA Log Processing** | Parses `.nmea`/`.txt` receiver logs (`GGA`/`RMC`/`GSA`/`GSV`) and fuses validated coordinates with separate UAV attitude/AGL telemetry for ENU georeferencing. | `src/lib/nmea.ts`, `src/features/DataIntakePage.tsx` | Active for receiver log files and `SIMULATED SAMPLE` logs (no live hardware test claimed). | https://www.isro.gov.in/SatelliteNavigation.html |
| **Leaflet + ISRO / NRSC Bhuvan WMS** | Interactive Leaflet tactical map with optional HTTPS Bhuvan WMS base layer configured via `BHUVAN_WMS_URL` and `BHUVAN_WMS_LAYER` (strictly official `isro.gov.in` / `nrsc.gov.in` hosts). | `src/components/LeafletBhuvanMap.tsx`, `src/features/LiveMapPage.tsx`, `server/config.ts` | Active **only when WMS tiles actually load**; switches automatically to the built-in SVG map with all overlays and a visible notice if unset or tiles fail. | https://bhuvan.nrsc.gov.in/ |
| **Google Maps JavaScript API** | Intentionally disabled in favor of Leaflet + optional Bhuvan WMS and built-in SVG fallback. | `server/config.ts`, `server/routes/api.ts` | Disabled (`googleMapsEnabled: false`). | https://leafletjs.com/ |
| **Render Hosting** | Web service target (`render.yaml`) listening on `0.0.0.0:$PORT`, `trust proxy` enabled, `/api/health` readiness check, structured JSON stdout logs. | `render.yaml`, `server.ts`, `server/app.ts` | Production deployment target on Render. | https://render.com/docs |

---

## Setup, Environment Variables & Render Deployment

Copy `.env.example` to `.env` for local configuration (never commit `.env`):

- `GEMINI_API_KEY`: Server-only Gemini API key (optional — deterministic `COMPUTED` analysis & built-in demo work without it).
- `GEMINI_MODEL`: Optional Gemini model ID override (defaults to `gemini-4-hydrogen`).
- `BHUVAN_WMS_URL`: Optional HTTPS WMS endpoint on an official `isro.gov.in` or `nrsc.gov.in` domain (must be paired with `BHUVAN_WMS_LAYER`; built-in SVG map is used when unset).
- `BHUVAN_WMS_LAYER`: Optional WMS layer identifier matching `BHUVAN_WMS_URL` (built-in SVG map is used when unset).
- `MAX_DAILY_AI_CALLS`: Optional server daily Gemini call budget (defaults to `250`, counting every Gemini request attempt including retries; in-memory limit resets on restart).
- `PORT`: Listening port (Render injects `PORT`; `npm start` listens on `process.env.PORT`, defaulting to `3000`).

> **Access & Limits Note**: ResQAI has no user sign-in. IP rate limits (`120/min` general `/api`, `25/min` single-call AI routes, `6/min` `/api/agents/run`), the `12`-call per-run agent budget, daily `MAX_DAILY_AI_CALLS` quota, and the 60 s image-hash+MIME+model AI response cache live in process memory and reset on server restart.

```bash
npm install --include=dev
npm run dev        # Start Express + Vite dev server on http://0.0.0.0:3000
npm run lint       # Run ESLint across src/, server/, shared/, tests/
npm run typecheck  # Strict TypeScript check (no any)
npm test           # Run Vitest unit, Supertest API, and axe-core accessibility tests
npm run build      # Build Vite client (dist/), server bundle (dist-server/server.mjs), and MediaPipe WASM
npm start          # Run production server (NODE_ENV=production node dist-server/server.mjs)
```

Deploy directly on **Render** using the included [`render.yaml`](./render.yaml) Web Service blueprint (`buildCommand: npm install --include=dev && npm run build`, `startCommand: npm start`, `healthCheckPath: /api/health`).

---

## ISRO Disaster Management Support Relevance & Disclaimer

ResQAI aligns conceptually with real-world post-event flood mapping workflows such as the **ISRO Disaster Management Support Programme (DMSP)** and **NRSC Bhuvan Disaster Services**, and supports optional standard NMEA receiver log ingestion alongside an optional user-configured HTTPS Bhuvan WMS base layer.

*Disclaimer: ResQAI is an independent hackathon prototype. There is no partnership, endorsement, or official integration with ISRO, NRSC, NDMA, NDRF, or Google; no live NavIC hardware testing is claimed, and all built-in scenario imagery and NMEA sample logs are fictional (`SIMULATED SAMPLE`).*

## Assumptions & Limitations

- **Bhuvan Tile Verification**: Bhuvan is reported active only after Leaflet receives actual WMS tile responses (`tileload`); if `BHUVAN_WMS_URL` / `BHUVAN_WMS_LAYER` are unset, point outside `isro.gov.in` / `nrsc.gov.in`, or tiles fail, the map switches automatically to the built-in SVG vector view with source attribution.
- **Flat-Ground Georeferencing**: ENU projection assumes flat terrain around `groundElevationM`; steep mountain relief without a DEM introduces elevation parallax error.
- **Change Detection Caveats**: Regions smaller than a few pixels, misregistration larger than 3-point affine correction, cloud/tree shadows, and seasonal vegetation changes cannot be reliably distinguished.
- **Browser Edge Inference**: MediaPipe runs on WebGL/WASM inside the user's browser and has not been benchmarked on embedded NVIDIA Jetson or Google Coral hardware.
- **SAR & Hyperspectral Inputs**: Accepted only as pre-rendered RGB preview images; raw multi-band GeoTIFF/HDF5 calibration is out of scope.
