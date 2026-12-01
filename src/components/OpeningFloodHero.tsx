import { Compass, Sparkles, Upload } from 'lucide-react';

interface OpeningFloodHeroProps {
  onStartFloodMission: () => void;
  onUseOwnData: () => void;
  onStartGuidedDemo: () => void;
}

export function OpeningFloodHero({
  onStartFloodMission,
  onUseOwnData,
  onStartGuidedDemo,
}: OpeningFloodHeroProps) {
  return (
    <section
      aria-label="Welcome to ResQAI Flood Atlas"
      className="atlas-panel-elevated overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-0"
    >
      {/* Editorial Mission Brief */}
      <div className="lg:col-span-6 p-6 sm:p-10 lg:p-12 flex flex-col justify-between gap-8 bg-[var(--atlas-surface)]">
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono uppercase tracking-widest text-[var(--atlas-teal)]">
            <span>ResQAI · Rescue Field Atlas</span>
            <span aria-hidden="true">·</span>
            <span className="text-[var(--atlas-muted)]">Disaster Command</span>
          </div>

          <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[var(--atlas-ink)] leading-[1.08]">
            See the flood. Reach people first.
          </h1>

          <p className="text-base text-[var(--atlas-muted)] leading-relaxed max-w-xl">
            Load drone video, satellite imagery, and local road maps into one clear survey atlas.
            Spot stranded residents, see which bridges are blocked, and dispatch boats or ambulances
            along passable corridors with transparent reasons.
          </p>
        </div>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onStartFloodMission}
              className="atlas-btn-primary inline-flex items-center gap-2.5 px-6 py-3.5 text-sm font-semibold min-h-[48px]"
            >
              <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Start the flood mission</span>
            </button>

            <button
              type="button"
              onClick={onUseOwnData}
              className="atlas-btn-secondary inline-flex items-center gap-2 px-5 py-3.5 text-sm font-semibold min-h-[48px]"
            >
              <Upload className="h-4 w-4 text-[var(--atlas-teal)] shrink-0" aria-hidden="true" />
              <span>Use my own data</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[var(--atlas-muted)]">
            <button
              type="button"
              onClick={onStartGuidedDemo}
              className="inline-flex items-center gap-1.5 font-semibold text-[var(--atlas-teal)] hover:underline min-h-[32px]"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Take the 2-minute guided tour</span>
            </button>
            <span aria-hidden="true">·</span>
            <span>Simulated drill scenario or your own GeoJSON, CSV, NMEA &amp; imagery</span>
          </div>
        </div>
      </div>

      {/* Illustrated Flooded Town Preview */}
      <figure className="lg:col-span-6 bg-[var(--atlas-bg)] p-5 sm:p-8 flex flex-col justify-between gap-3 border-t lg:border-t-0 lg:border-l border-[var(--atlas-rule)]">
        <div className="rounded-[6px] overflow-hidden bg-[var(--atlas-land)] border border-[var(--atlas-rule)] shadow-[var(--atlas-shadow-sm)]">
          <svg
            viewBox="0 0 640 420"
            className="w-full h-auto block"
            role="img"
            aria-label="Illustration of a flooded riverside town with a broken bridge, stranded residents on rooftops, relief shelter on high ground, and a simulated rescue boat route"
          >
            {/* Paper terrain & elevation contour lines */}
            <rect width="640" height="420" fill="var(--atlas-land)" />
            <path
              d="M -20 96 C 140 52, 310 120, 480 74 S 610 56, 660 88 L 660 0 L -20 0 Z"
              fill="var(--atlas-land-high)"
            />
            <path
              d="M 380 420 C 430 330, 500 265, 660 250 L 660 420 Z"
              fill="var(--atlas-land-high)"
            />
            <g fill="none" stroke="var(--atlas-land-contour)" strokeWidth="1.2" opacity="0.65">
              <path d="M -10 112 C 130 68, 300 132, 490 88 S 610 72, 650 100" />
              <path d="M -10 132 C 130 92, 290 152, 485 110 S 610 96, 650 122" />
              <path d="M 395 420 C 445 342, 515 282, 650 268" />
            </g>

            {/* Floodwater Plume & River Channel */}
            <path
              d="M -10 185 C 125 148, 240 205, 375 182 C 485 162, 565 185, 655 166 L 655 312 C 530 292, 445 335, 315 352 C 185 368, 80 340, -10 315 Z"
              fill="var(--atlas-water-flood)"
              fillOpacity="0.44"
            />
            <path
              d="M -10 212 C 120 185, 235 238, 365 215 C 480 194, 565 218, 655 200 L 655 262 C 555 276, 470 252, 358 272 C 230 294, 118 248, -10 268 Z"
              fill="var(--atlas-water)"
              fillOpacity="0.88"
            />
            <path
              d="M -10 228 C 120 202, 235 252, 365 230 C 480 210, 565 234, 655 216"
              fill="none"
              stroke="var(--atlas-water-deep)"
              strokeWidth="10"
              strokeLinecap="round"
              opacity="0.45"
            />

            {/* Gentle water ripples */}
            <g
              fill="none"
              stroke="var(--atlas-water-ripple)"
              strokeWidth="1.8"
              strokeLinecap="round"
              opacity="0.65"
            >
              <path d="M 65 236 Q 92 229 118 236" />
              <path d="M 190 260 Q 222 253 252 260" />
              <path d="M 445 232 Q 478 225 510 232" />
              <path d="M 135 314 Q 168 307 198 314" />
            </g>

            {/* Tree clusters */}
            <g fill="var(--atlas-foliage)" opacity="0.85">
              <circle cx="64" cy="72" r="13" />
              <circle cx="80" cy="76" r="10" />
              <circle cx="54" cy="82" r="9" />
              <circle cx="540" cy="64" r="14" />
              <circle cx="558" cy="72" r="11" />
              <circle cx="496" cy="340" r="12" />
              <circle cx="514" cy="346" r="9" />
            </g>

            {/* Double-cased Roads & Broken Central Bridge */}
            <g fill="none" strokeLinecap="round">
              {/* North arterial road */}
              <path
                d="M 28 118 Q 220 124 345 124 L 580 120"
                stroke="var(--atlas-road-casing)"
                strokeWidth="12"
              />
              <path
                d="M 28 118 Q 220 124 345 124 L 580 120"
                stroke="var(--atlas-safe)"
                strokeWidth="5.5"
              />

              {/* East bypass over high ground */}
              <path
                d="M 520 120 L 526 325 L 350 356"
                stroke="var(--atlas-road-casing)"
                strokeWidth="11"
              />
              <path d="M 520 120 L 526 325 L 350 356" stroke="var(--atlas-safe)" strokeWidth="5" />

              {/* Bridge approach + collapsed span */}
              <path d="M 332 124 L 332 194" stroke="var(--atlas-road-casing)" strokeWidth="12" />
              <path d="M 332 124 L 332 194" stroke="var(--atlas-safe)" strokeWidth="5" />
              <path d="M 332 276 L 332 365" stroke="var(--atlas-road-casing)" strokeWidth="12" />
              <path
                d="M 332 276 L 332 365"
                stroke="var(--atlas-teal)"
                strokeWidth="5"
                strokeDasharray="7 5"
              />
            </g>

            {/* Collapsed Bridge Span + Barrier */}
            <rect
              x="322"
              y="190"
              width="20"
              height="22"
              rx="2"
              fill="var(--atlas-building-stroke)"
            />
            <rect
              x="325"
              y="224"
              width="16"
              height="24"
              rx="2"
              fill="var(--atlas-critical)"
              opacity="0.85"
              transform="rotate(18 333 236)"
            />
            <rect
              x="322"
              y="258"
              width="20"
              height="20"
              rx="2"
              fill="var(--atlas-building-stroke)"
            />
            {/* Barrier badge */}
            <g transform="translate(332, 236)">
              <circle
                r="11"
                fill="var(--atlas-critical)"
                stroke="var(--atlas-surface)"
                strokeWidth="2"
              />
              <line
                x1="-5"
                y1="-5"
                x2="5"
                y2="5"
                stroke="var(--atlas-on-accent)"
                strokeWidth="2.2"
              />
              <line
                x1="5"
                y1="-5"
                x2="-5"
                y2="5"
                stroke="var(--atlas-on-accent)"
                strokeWidth="2.2"
              />
            </g>

            {/* Flooded neighborhood houses + dry highground hospital/shelter */}
            {/* Hospital on north ridge */}
            <g transform="translate(132, 54)">
              <rect
                width="58"
                height="38"
                rx="3"
                fill="var(--atlas-surface)"
                stroke="var(--atlas-teal)"
                strokeWidth="2"
              />
              <rect x="25" y="9" width="8" height="20" fill="var(--atlas-critical)" rx="1" />
              <rect x="19" y="15" width="20" height="8" fill="var(--atlas-critical)" rx="1" />
            </g>

            {/* Highground relief camp */}
            <g transform="translate(462, 294)">
              <polygon points="0,28 24,4 48,28" fill="var(--atlas-teal)" opacity="0.92" />
              <rect
                x="6"
                y="26"
                width="36"
                height="10"
                fill="var(--atlas-surface)"
                stroke="var(--atlas-teal)"
                strokeWidth="1.5"
              />
            </g>

            {/* Partially submerged south homes */}
            <g>
              <rect
                x="132"
                y="294"
                width="46"
                height="32"
                rx="2"
                fill="var(--atlas-building)"
                stroke="var(--atlas-building-stroke)"
                strokeWidth="1.5"
              />
              <polygon
                points="128,294 155,274 182,294"
                fill="var(--atlas-critical)"
                opacity="0.85"
              />
              {/* Stranded residents marker on roof */}
              <circle
                cx="155"
                cy="284"
                r="4.5"
                fill="var(--atlas-on-accent)"
                stroke="var(--atlas-critical)"
                strokeWidth="2"
              />

              <rect
                x="208"
                y="314"
                width="44"
                height="30"
                rx="2"
                fill="var(--atlas-building)"
                stroke="var(--atlas-building-stroke)"
                strokeWidth="1.5"
              />
              <polygon points="204,314 230,295 256,314" fill="var(--atlas-high)" opacity="0.85" />
            </g>

            {/* Simulated rescue route arc + boat marker */}
            <path
              d="M 76 118 Q 140 164 156 268"
              fill="none"
              stroke="var(--atlas-route)"
              strokeWidth="3.2"
              strokeDasharray="7 5"
              strokeLinecap="round"
            />
            <g transform="translate(128, 198) rotate(68)">
              <polygon
                points="-10,-5 12,0 -10,5 -6,0"
                fill="var(--atlas-route)"
                stroke="var(--atlas-surface)"
                strokeWidth="1.5"
              />
            </g>

            {/* Map callout tags */}
            <g fontFamily="var(--font-mono)" fontSize="10" fontWeight="600">
              <rect
                x="202"
                y="64"
                width="84"
                height="20"
                rx="3"
                fill="var(--atlas-surface)"
                stroke="var(--atlas-rule-strong)"
              />
              <text x="244" y="77" textAnchor="middle" fill="var(--atlas-ink)">
                HOSPITAL
              </text>

              <rect
                x="352"
                y="226"
                width="102"
                height="20"
                rx="3"
                fill="var(--atlas-surface)"
                stroke="var(--atlas-critical)"
              />
              <text x="403" y="239" textAnchor="middle" fill="var(--atlas-critical)">
                BRIDGE BLOCKED
              </text>

              <rect
                x="176"
                y="182"
                width="118"
                height="20"
                rx="3"
                fill="var(--atlas-surface)"
                stroke="var(--atlas-route)"
              />
              <text x="235" y="195" textAnchor="middle" fill="var(--atlas-route)">
                BOAT PREVIEW
              </text>
            </g>
          </svg>
        </div>

        <figcaption className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[var(--atlas-muted)]">
          <span>Illustration — simulated flooded town preview (not live imagery)</span>
          <span>WGS84 · Day Atlas</span>
        </figcaption>
      </figure>
    </section>
  );
}
