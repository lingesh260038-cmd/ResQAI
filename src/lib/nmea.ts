import type {
  DataSourceLabel,
  NavicVerificationLabel,
  NmeaFixRecord,
  TelemetrySample,
} from '../../shared/types.ts';

export const MAX_NMEA_FILE_BYTES = 1024 * 1024; // 1 MB safety limit
export const MAX_NMEA_LINES = 5000;

export interface NmeaParseResult {
  fixes: NmeaFixRecord[];
  needsDateInput: boolean;
  dateSource: 'rmc' | 'user_supplied' | 'missing';
  detectedDate: string | null;
  validSentenceCount: number;
  checksumFailureCount: number;
  errors: string[];
  warnings: string[];
}

/**
 * Computes the two-character uppercase hexadecimal XOR checksum of an NMEA sentence body
 * (all characters strictly between `$` and `*`).
 */
export function computeNmeaChecksum(body: string): string {
  let xor = 0;
  for (let i = 0; i < body.length; i++) {
    xor ^= body.charCodeAt(i);
  }
  return xor.toString(16).toUpperCase().padStart(2, '0');
}

/**
 * Builds a properly formatted NMEA sentence with `$` prefix and computed `*HH` checksum.
 */
export function buildNmeaSentence(bodyWithoutDollarOrStar: string): string {
  return `$${bodyWithoutDollarOrStar}*${computeNmeaChecksum(bodyWithoutDollarOrStar)}`;
}

/**
 * Validates the `$...*HH` XOR checksum of a single NMEA 0183 sentence.
 */
export function verifyNmeaChecksum(sentence: string): boolean {
  const trimmed = sentence.trim();
  if (!trimmed.startsWith('$')) return false;
  const starIdx = trimmed.lastIndexOf('*');
  if (starIdx <= 1 || starIdx + 3 !== trimmed.length) return false;
  const body = trimmed.slice(1, starIdx);
  const supplied = trimmed.slice(starIdx + 1).toUpperCase();
  if (!/^[0-9A-F]{2}$/.test(supplied)) return false;
  return computeNmeaChecksum(body) === supplied;
}

/**
 * Converts NMEA degrees-minutes (`ddmm.mmmm` for lat, `dddmm.mmmm` for lon) + hemisphere (`N/S/E/W`)
 * to signed decimal degrees. Returns null on malformed input or out-of-range coordinates.
 */
export function nmeaCoordToDecimal(
  rawCoord: string,
  hemisphere: string,
  isLongitude: boolean,
): number | null {
  const coord = rawCoord.trim();
  const hemi = hemisphere.trim().toUpperCase();
  if (!coord || !/^\d+(\.\d+)?$/.test(coord)) return null;

  const degDigits = isLongitude ? 3 : 2;
  const dotIdx = coord.indexOf('.');
  const intPartLen = dotIdx >= 0 ? dotIdx : coord.length;
  if (intPartLen < degDigits + 2) return null;

  const degrees = Number(coord.slice(0, degDigits));
  const minutes = Number(coord.slice(degDigits));
  if (!Number.isFinite(degrees) || !Number.isFinite(minutes) || minutes < 0 || minutes >= 60) {
    return null;
  }

  let decimal = degrees + minutes / 60;
  if (isLongitude) {
    if (hemi === 'W') decimal = -decimal;
    else if (hemi !== 'E') return null;
    if (Math.abs(decimal) > 180) return null;
  } else {
    if (hemi === 'S') decimal = -decimal;
    else if (hemi !== 'N') return null;
    if (Math.abs(decimal) > 90) return null;
  }

  return Number(decimal.toFixed(7));
}

function parseNmeaUtcTimeSeconds(
  rawTime: string,
): { formatted: string; secondsOfDay: number } | null {
  const clean = rawTime.trim();
  const match = clean.match(/^(\d{2})(\d{2})(\d{2})(\.\d+)?$/);
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  const ss = Number(match[3] + (match[4] ?? ''));
  if (hh > 23 || mm > 59 || ss >= 60) return null;
  const formatted = `${match[1]}:${match[2]}:${match[3]}${match[4] ?? ''}`;
  return { formatted, secondsOfDay: hh * 3600 + mm * 60 + ss };
}

function parseRmcDate(rawDate: string): string | null {
  const clean = rawDate.trim();
  if (!/^\d{6}$/.test(clean)) return null;
  const dd = Number(clean.slice(0, 2));
  const mm = Number(clean.slice(2, 4));
  const yy = Number(clean.slice(4, 6));
  if (dd < 1 || dd > 31 || mm < 1 || mm > 12) return null;
  const year = yy >= 80 ? 1900 + yy : 2000 + yy;
  const iso = `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  const check = new Date(`${iso}T00:00:00Z`);
  if (
    Number.isNaN(check.getTime()) ||
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== mm ||
    check.getUTCDate() !== dd
  ) {
    return null;
  }
  return iso;
}

function systemNameFromTalkerOrId(talker: string, systemId?: string): string {
  if (systemId === '1') return 'GPS';
  if (systemId === '2') return 'GLONASS';
  if (systemId === '3') return 'Galileo';
  if (systemId === '4') return 'BeiDou';
  if (systemId === '5') return 'QZSS';
  if (systemId === '6') return 'NavIC';
  if (talker === 'GI') return 'NavIC';
  if (talker === 'GP') return 'GPS';
  if (talker === 'GL') return 'GLONASS';
  if (talker === 'GA') return 'Galileo';
  if (talker === 'GB' || talker === 'BD') return 'BeiDou';
  if (talker === 'GQ') return 'QZSS';
  return talker;
}

interface EpochAccumulator {
  utcKey: string;
  utcTime: string;
  secondsOfDay: number;
  utcDate: string | null;
  lat: number | null;
  lon: number | null;
  altitudeMslM: number | null;
  fixQuality: number | null;
  fixTalkers: Set<string>;
  navicUsedPrns: Set<string>;
  otherUsedSystems: Set<string>;
  navicVisiblePrns: Set<string>;
  navicVisibleCountReported: number;
  hasAnyGsaEvidence: boolean;
}

/**
 * Parses an NMEA 0183 receiver log (`.nmea` or `.txt`) supporting GGA, RMC, GSA, and GSV.
 * - Enforces byte size and line count limits with safe non-throwing error reporting.
 * - Validates `*HH` checksum on every NMEA sentence before reading fields.
 * - Converts degrees-minutes to signed decimal degrees.
 * - Distinguishes `NavIC only`, `Mixed GNSS including NavIC`, and `NavIC use not verified`
 *   strictly from GI talkers and GSA used-satellite/systemId evidence (GSV is visibility only;
 *   GN alone is never proof of NavIC usage).
 * - Never invents a date if GGA lacks an RMC date and no fallbackDate is supplied.
 */
export function parseNmeaLog(
  rawText: string,
  options?: {
    fallbackDate?: string;
    sourceLabel?: DataSourceLabel;
  },
): NmeaParseResult {
  const sourceLabel: DataSourceLabel = options?.sourceLabel ?? 'COMPUTED';
  const fallbackDate =
    options?.fallbackDate && /^\d{4}-\d{2}-\d{2}$/.test(options.fallbackDate.trim())
      ? options.fallbackDate.trim()
      : null;

  if (!rawText || !rawText.trim()) {
    return {
      fixes: [],
      needsDateInput: false,
      dateSource: 'missing',
      detectedDate: null,
      validSentenceCount: 0,
      checksumFailureCount: 0,
      errors: ['NMEA log file is empty.'],
      warnings: [],
    };
  }

  const byteLen = new TextEncoder().encode(rawText).length;
  if (byteLen > MAX_NMEA_FILE_BYTES) {
    return {
      fixes: [],
      needsDateInput: false,
      dateSource: 'missing',
      detectedDate: null,
      validSentenceCount: 0,
      checksumFailureCount: 0,
      errors: [
        `NMEA file exceeds maximum size limit (${(MAX_NMEA_FILE_BYTES / 1024).toFixed(0)} KB).`,
      ],
      warnings: [],
    };
  }

  const lines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length > MAX_NMEA_LINES) {
    return {
      fixes: [],
      needsDateInput: false,
      dateSource: 'missing',
      detectedDate: null,
      validSentenceCount: 0,
      checksumFailureCount: 0,
      errors: [`NMEA file exceeds maximum line limit (${MAX_NMEA_LINES} lines).`],
      warnings: [],
    };
  }

  let validSentenceCount = 0;
  let checksumFailureCount = 0;
  const warnings: string[] = [];
  const errors: string[] = [];

  const epochs = new Map<string, EpochAccumulator>();
  let latestUtcKey = '__pre__';
  let currentRmcDate: string | null = null;
  let sawAnyRmcDate = false;

  const getOrCreateEpoch = (
    utcKey: string,
    utcTime: string,
    secondsOfDay: number,
  ): EpochAccumulator => {
    let ep = epochs.get(utcKey);
    if (!ep) {
      ep = {
        utcKey,
        utcTime,
        secondsOfDay,
        utcDate: currentRmcDate ?? fallbackDate,
        lat: null,
        lon: null,
        altitudeMslM: null,
        fixQuality: null,
        fixTalkers: new Set<string>(),
        navicUsedPrns: new Set<string>(),
        otherUsedSystems: new Set<string>(),
        navicVisiblePrns: new Set<string>(),
        navicVisibleCountReported: 0,
        hasAnyGsaEvidence: false,
      };
      epochs.set(utcKey, ep);
    }
    return ep;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.startsWith('$')) {
      continue;
    }

    if (!verifyNmeaChecksum(line)) {
      checksumFailureCount += 1;
      if (warnings.length < 5) {
        warnings.push(`Line ${i + 1} rejected: invalid or missing NMEA checksum.`);
      }
      continue;
    }

    validSentenceCount += 1;
    const starIdx = line.lastIndexOf('*');
    const body = line.slice(1, starIdx);
    const fields = body.split(',');
    const header = fields[0]?.toUpperCase() ?? '';
    if (header.length < 5) continue;

    const talker = header.slice(0, 2);
    const sentenceType = header.slice(2);

    if (sentenceType === 'RMC') {
      const timeParsed = parseNmeaUtcTimeSeconds(fields[1] ?? '');
      const status = (fields[2] ?? '').trim().toUpperCase();
      const lat = nmeaCoordToDecimal(fields[3] ?? '', fields[4] ?? '', false);
      const lon = nmeaCoordToDecimal(fields[5] ?? '', fields[6] ?? '', true);
      const parsedDate = parseRmcDate(fields[9] ?? '');

      if (parsedDate) {
        currentRmcDate = parsedDate;
        sawAnyRmcDate = true;
      }

      if (timeParsed) {
        latestUtcKey = timeParsed.formatted;
        const ep = getOrCreateEpoch(latestUtcKey, timeParsed.formatted, timeParsed.secondsOfDay);
        if (parsedDate) {
          ep.utcDate = parsedDate;
        } else if (!ep.utcDate && fallbackDate) {
          ep.utcDate = fallbackDate;
        }
        if (status === 'A' && lat !== null && lon !== null) {
          ep.lat = lat;
          ep.lon = lon;
          ep.fixTalkers.add(talker);
          if (ep.fixQuality === null) ep.fixQuality = 1;
        }
      }
    } else if (sentenceType === 'GGA') {
      const timeParsed = parseNmeaUtcTimeSeconds(fields[1] ?? '');
      const lat = nmeaCoordToDecimal(fields[2] ?? '', fields[3] ?? '', false);
      const lon = nmeaCoordToDecimal(fields[4] ?? '', fields[5] ?? '', true);
      const quality = Number(fields[6] ?? 0);
      const altM = fields[9] ? Number(fields[9]) : null;

      if (timeParsed) {
        latestUtcKey = timeParsed.formatted;
        const ep = getOrCreateEpoch(latestUtcKey, timeParsed.formatted, timeParsed.secondsOfDay);
        if (!ep.utcDate) {
          ep.utcDate = currentRmcDate ?? fallbackDate;
        }
        if (Number.isFinite(quality) && quality > 0 && lat !== null && lon !== null) {
          ep.lat = lat;
          ep.lon = lon;
          ep.fixQuality = quality;
          ep.fixTalkers.add(talker);
          if (altM !== null && Number.isFinite(altM)) {
            ep.altitudeMslM = altM;
          }
        }
      }
    } else if (sentenceType === 'GSA') {
      const ep = epochs.get(latestUtcKey);
      if (!ep) continue;

      const fixType = Number(fields[2] ?? 1);
      const usedPrns = fields
        .slice(3, 15)
        .map((p) => p.trim())
        .filter((p) => p.length > 0);

      // NMEA 4.10+ includes optional systemId as field 18 (`6` = NavIC / IRNSS)
      const systemId = fields.length > 18 ? fields[18].trim() : undefined;
      if (fixType >= 2 && usedPrns.length > 0) {
        ep.hasAnyGsaEvidence = true;
        const isNavicGsa = talker === 'GI' || systemId === '6';
        if (isNavicGsa) {
          for (const prn of usedPrns) ep.navicUsedPrns.add(prn);
        } else {
          ep.otherUsedSystems.add(systemNameFromTalkerOrId(talker, systemId));
        }
      }
    } else if (sentenceType === 'GSV') {
      // Visibility only — NEVER counts as evidence of use in the position fix!
      const ep = epochs.get(latestUtcKey);
      if (!ep) continue;
      const satsInView = Number(fields[3] ?? 0);
      // Note: NMEA 4.11 GSV may include signalId as trailing field when groups are complete
      const isNavicGsv = talker === 'GI';
      if (isNavicGsv) {
        if (Number.isFinite(satsInView) && satsInView > ep.navicVisibleCountReported) {
          ep.navicVisibleCountReported = satsInView;
        }
        for (let f = 4; f + 3 < fields.length; f += 4) {
          const prn = fields[f]?.trim();
          if (prn && /^\d+$/.test(prn)) {
            ep.navicVisiblePrns.add(prn);
          }
        }
      }
    }
  }

  const validEpochs = Array.from(epochs.values()).filter(
    (ep) => ep.lat !== null && ep.lon !== null,
  );

  if (validEpochs.length === 0) {
    if (checksumFailureCount > 0 && validSentenceCount === 0) {
      errors.push(
        `All ${checksumFailureCount} NMEA sentence(s) failed checksum validation. File rejected.`,
      );
    } else if (checksumFailureCount > 0) {
      errors.push(
        `No valid position fixes found (${checksumFailureCount} sentence(s) failed checksum validation).`,
      );
    } else {
      errors.push('No valid GGA or RMC position fixes were found in the NMEA log.');
    }
    return {
      fixes: [],
      needsDateInput: false,
      dateSource: 'missing',
      detectedDate: null,
      validSentenceCount,
      checksumFailureCount,
      errors,
      warnings,
    };
  }

  const baseSeconds = validEpochs[0].secondsOfDay;
  let dayRolloverOffset = 0;
  let prevSeconds = baseSeconds;
  let missingDateCount = 0;

  const fixes: NmeaFixRecord[] = validEpochs.map((ep, idx) => {
    if (ep.secondsOfDay < prevSeconds - 3600) {
      dayRolloverOffset += 86400;
    }
    prevSeconds = ep.secondsOfDay;

    const timestampSec = Number((ep.secondsOfDay - baseSeconds + dayRolloverOffset).toFixed(2));
    const talkers = Array.from(ep.fixTalkers);
    const primaryTalker = talkers.includes('GI')
      ? 'GI'
      : talkers.includes('GN')
        ? 'GN'
        : (talkers[0] ?? 'UN');

    const navicUsedCount = ep.navicUsedPrns.size;
    const otherSystems = Array.from(ep.otherUsedSystems);
    const navicVisibleCount = Math.max(ep.navicVisibleCountReported, ep.navicVisiblePrns.size);

    let navicStatus: NavicVerificationLabel;
    let evidenceSummary: string;

    if (navicUsedCount > 0 && otherSystems.length === 0) {
      navicStatus = 'NavIC only';
      evidenceSummary = `GSA confirms ${navicUsedCount} NavIC satellite(s) used in fix with no other constellation active.`;
    } else if (
      navicUsedCount === 0 &&
      primaryTalker === 'GI' &&
      !talkers.some((t) => t !== 'GI') &&
      otherSystems.length === 0
    ) {
      navicStatus = 'NavIC only';
      evidenceSummary = 'Fix reported with GI talker ID and no competing constellation active.';
    } else if (navicUsedCount > 0 && otherSystems.length > 0) {
      navicStatus = 'Mixed GNSS including NavIC';
      evidenceSummary = `GSA confirms ${navicUsedCount} NavIC satellite(s) used alongside ${otherSystems.join(', ')}.`;
    } else {
      navicStatus = 'NavIC use not verified';
      if (navicVisibleCount > 0) {
        evidenceSummary = `${primaryTalker} fix has ${navicVisibleCount} NavIC satellite(s) in view (GSV visibility only), without GSA fix-use proof.`;
      } else if (primaryTalker === 'GN') {
        evidenceSummary =
          'GN multi-GNSS talker alone is not proof of NavIC usage (no GI/systemId=6 GSA fix evidence).';
      } else {
        evidenceSummary = `Fix reported by ${primaryTalker} talker with no NavIC GSA evidence.`;
      }
    }

    const effectiveDate = ep.utcDate ?? fallbackDate;
    if (!effectiveDate) missingDateCount += 1;

    const usedSystems =
      navicUsedCount > 0
        ? ['NavIC', ...otherSystems]
        : otherSystems.length > 0
          ? otherSystems
          : [primaryTalker];

    return {
      index: idx,
      utcTime: ep.utcTime,
      utcDate: effectiveDate,
      utcIso: effectiveDate ? `${effectiveDate}T${ep.utcTime}Z` : null,
      timestampSec,
      lat: ep.lat!,
      lon: ep.lon!,
      altitudeMslM: ep.altitudeMslM,
      fixQuality: ep.fixQuality,
      talker: primaryTalker,
      navicStatus,
      navicSatellitesUsed: navicUsedCount,
      navicSatellitesInView: navicVisibleCount,
      usedSystems,
      evidenceSummary,
      source: sourceLabel,
    };
  });

  const needsDateInput = missingDateCount > 0;
  if (needsDateInput) {
    warnings.push(
      'GGA messages do not contain a calendar date and no RMC date was present. Enter a UTC mission date to complete ISO timestamps.',
    );
  }

  return {
    fixes,
    needsDateInput,
    dateSource: sawAnyRmcDate ? 'rmc' : fallbackDate ? 'user_supplied' : 'missing',
    detectedDate: currentRmcDate ?? fallbackDate,
    validSentenceCount,
    checksumFailureCount,
    errors,
    warnings,
  };
}

/**
 * Fuses NMEA receiver positions `(lat, lon)` onto separate UAV attitude & AGL telemetry
 * (`heightM`, `yawDeg`, `pitchDeg`, `rollDeg`). Never invents attitude or height above ground.
 */
export function fuseNmeaWithAttitudeTelemetry(
  nmeaFixes: NmeaFixRecord[],
  attitudeTelemetry: TelemetrySample[],
): { fused: TelemetrySample[]; error?: string } {
  if (nmeaFixes.length === 0) {
    return { fused: [], error: 'No NMEA position fixes are loaded.' };
  }
  if (attitudeTelemetry.length === 0) {
    return {
      fused: [],
      error:
        'Separate UAV attitude and height-above-ground telemetry (pitch, roll, yaw, heightM) is required. NMEA supplies position only.',
    };
  }

  const sortedFixes = [...nmeaFixes].sort((a, b) => a.timestampSec - b.timestampSec);

  const interpolateFix = (
    tSec: number,
  ): { lat: number; lon: number; navicStatus: NavicVerificationLabel } => {
    if (tSec <= sortedFixes[0].timestampSec) {
      return {
        lat: sortedFixes[0].lat,
        lon: sortedFixes[0].lon,
        navicStatus: sortedFixes[0].navicStatus,
      };
    }
    const last = sortedFixes[sortedFixes.length - 1];
    if (tSec >= last.timestampSec) {
      return { lat: last.lat, lon: last.lon, navicStatus: last.navicStatus };
    }
    for (let i = 0; i < sortedFixes.length - 1; i++) {
      const a = sortedFixes[i];
      const b = sortedFixes[i + 1];
      if (tSec >= a.timestampSec && tSec <= b.timestampSec) {
        const span = b.timestampSec - a.timestampSec;
        const frac = span > 0 ? (tSec - a.timestampSec) / span : 0;
        return {
          lat: Number((a.lat + (b.lat - a.lat) * frac).toFixed(7)),
          lon: Number((a.lon + (b.lon - a.lon) * frac).toFixed(7)),
          navicStatus: a.navicStatus,
        };
      }
    }
    return { lat: last.lat, lon: last.lon, navicStatus: last.navicStatus };
  };

  const fused: TelemetrySample[] = attitudeTelemetry.map((sample) => {
    const pos = interpolateFix(sample.timestampSec);
    return {
      ...sample,
      lat: pos.lat,
      lon: pos.lon,
      positionSource: 'nmea_log',
      navicStatus: pos.navicStatus,
    };
  });

  return { fused };
}

/**
 * Compact SIMULATED sample NMEA receiver log with mathematically valid checksums.
 * Covers both "NavIC only" (GI talker + GIGSA) and "Mixed GNSS including NavIC"
 * (GN combined fix with GPGSA + GIGSA systemId=6 + GIGSV visibility).
 */
export const SIMULATED_NAVIC_NMEA_LOG = [
  '# SIMULATED SAMPLE NMEA 0183 LOG — NOT LIVE NAVIC HARDWARE DATA',
  buildNmeaSentence('GIRMC,041500.00,A,1300.9000,N,08013.8420,E,14.2,090.0,011226,,,A'),
  buildNmeaSentence('GIGGA,041500.00,1300.9000,N,08013.8420,E,1,06,1.1,124.5,M,-88.2,M,,'),
  buildNmeaSentence('GIGSA,A,3,02,03,05,06,09,11,,,,,,,1.9,1.1,1.5,6'),
  buildNmeaSentence('GIGSV,1,1,06,02,58,142,41,03,44,210,38,05,67,085,43,06,52,305,40,1'),
  buildNmeaSentence('GNRMC,041502.00,A,1300.8880,N,08013.8900,E,14.5,092.0,011226,,,A'),
  buildNmeaSentence('GNGGA,041502.00,1300.8880,N,08013.8900,E,1,12,0.9,124.2,M,-88.2,M,,'),
  buildNmeaSentence('GPGSA,A,3,04,07,08,16,21,27,,,,,,,1.4,0.9,1.1,1'),
  buildNmeaSentence('GIGSA,A,3,02,03,05,06,09,,,,,,,,1.4,0.9,1.1,6'),
  buildNmeaSentence('GNRMC,041504.00,A,1300.8760,N,08013.9440,E,14.4,091.0,011226,,,A'),
  buildNmeaSentence('GNGGA,041504.00,1300.8760,N,08013.9440,E,1,13,0.9,123.8,M,-88.2,M,,'),
  buildNmeaSentence('GPGSA,A,3,04,07,08,16,21,27,,,,,,,1.3,0.8,1.0,1'),
  buildNmeaSentence('GNGSA,A,3,02,03,05,06,09,,,,,,,,1.3,0.8,1.0,6'),
  buildNmeaSentence('GNRMC,041506.00,A,1300.8640,N,08013.9980,E,14.1,089.5,011226,,,A'),
  buildNmeaSentence('GNGGA,041506.00,1300.8640,N,08013.9980,E,1,13,0.9,123.6,M,-88.2,M,,'),
  buildNmeaSentence('GPGSA,A,3,04,07,08,16,21,27,,,,,,,1.3,0.8,1.0,1'),
  buildNmeaSentence('GNGSA,A,3,02,03,05,06,09,,,,,,,,1.3,0.8,1.0,6'),
].join('\n');
