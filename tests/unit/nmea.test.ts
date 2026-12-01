import { describe, expect, it } from 'vitest';
import { georeferencePixel } from '../../src/lib/georeference.ts';
import {
  MAX_NMEA_LINES,
  SIMULATED_NAVIC_NMEA_LOG,
  buildNmeaSentence,
  fuseNmeaWithAttitudeTelemetry,
  nmeaCoordToDecimal,
  parseNmeaLog,
  verifyNmeaChecksum,
} from '../../src/lib/nmea.ts';

describe('NavIC / GNSS NMEA 0183 Parser & Fusion', () => {
  it('validates checksums and rejects corrupted NMEA sentences', () => {
    const valid = buildNmeaSentence(
      'GIGGA,041500.00,1300.9000,N,08013.8420,E,1,06,1.1,124.5,M,-88.2,M,,',
    );
    expect(verifyNmeaChecksum(valid)).toBe(true);

    // Flip checksum hex byte to force mismatch
    const corrupted = valid.slice(0, -2) + '00';
    expect(verifyNmeaChecksum(corrupted)).toBe(false);
    expect(verifyNmeaChecksum('$GIGGA,041500.00,1300.9000,N,08013.8420,E,1')).toBe(false);

    const parsed = parseNmeaLog(corrupted);
    expect(parsed.fixes).toHaveLength(0);
    expect(parsed.checksumFailureCount).toBe(1);
    expect(parsed.errors[0]).toContain('checksum');
  });

  it('converts degrees-minutes coordinates accurately in all four hemispheres (N/S/E/W)', () => {
    // Northern & Eastern (Chennai ~ 13.015 N, 80.2307 E)
    const latN = nmeaCoordToDecimal('1300.9000', 'N', false);
    const lonE = nmeaCoordToDecimal('08013.8420', 'E', true);
    expect(latN).toBeCloseTo(13.015, 5);
    expect(lonE).toBeCloseTo(80.2307, 5);

    // Southern & Western (Rio/Santiago/Pacific ~ 33.45 S, 70.6667 W)
    const latS = nmeaCoordToDecimal('3327.0000', 'S', false);
    const lonW = nmeaCoordToDecimal('07040.0000', 'W', true);
    expect(latS).toBeCloseTo(-33.45, 5);
    expect(lonW).toBeCloseTo(-70.6666667, 5);

    // Northern & Western
    const latNW = nmeaCoordToDecimal('3746.4940', 'N', false);
    const lonNW = nmeaCoordToDecimal('12225.1640', 'W', true);
    expect(latNW).toBeCloseTo(37.7749, 4);
    expect(lonNW).toBeCloseTo(-122.4194, 4);

    // Southern & Eastern
    const latSE = nmeaCoordToDecimal('3352.1280', 'S', false);
    const lonSE = nmeaCoordToDecimal('15112.5580', 'E', true);
    expect(latSE).toBeCloseTo(-33.8688, 4);
    expect(lonSE).toBeCloseTo(151.2093, 4);

    // Reject impossible minutes >= 60 or invalid hemisphere
    expect(nmeaCoordToDecimal('1365.0000', 'N', false)).toBeNull();
    expect(nmeaCoordToDecimal('1300.9000', 'X', false)).toBeNull();
  });

  it('labels GI vs GN fixes strictly: GI -> NavIC only, GN+NavIC GSA -> Mixed, GN alone or GSV-only -> NavIC use not verified', () => {
    const log = [
      // Epoch 1: NavIC only (GI fix + GI GSA)
      buildNmeaSentence('GIRMC,041500.00,A,1300.9000,N,08013.8420,E,10.0,090.0,011226,,,A'),
      buildNmeaSentence('GIGGA,041500.00,1300.9000,N,08013.8420,E,1,06,1.1,120.0,M,-88.0,M,,'),
      buildNmeaSentence('GIGSA,A,3,02,03,05,06,09,,,,,,,,1.8,1.0,1.4,6'),

      // Epoch 2: Mixed GNSS including NavIC (GN fix + GPS GSA + systemId=6 GSA)
      buildNmeaSentence('GNRMC,041502.00,A,1300.8800,N,08013.9000,E,10.0,090.0,011226,,,A'),
      buildNmeaSentence('GNGGA,041502.00,1300.8800,N,08013.9000,E,1,11,0.9,120.0,M,-88.0,M,,'),
      buildNmeaSentence('GPGSA,A,3,04,07,08,16,,,,,,,,,1.3,0.9,1.0,1'),
      buildNmeaSentence('GNGSA,A,3,02,03,05,,,,,,,,,,1.3,0.9,1.0,6'),

      // Epoch 3: GN alone + GIGSV visibility ONLY (no NavIC GSA use proof!)
      buildNmeaSentence('GNRMC,041504.00,A,1300.8600,N,08013.9500,E,10.0,090.0,011226,,,A'),
      buildNmeaSentence('GNGGA,041504.00,1300.8600,N,08013.9500,E,1,08,1.0,120.0,M,-88.0,M,,'),
      buildNmeaSentence('GNGSA,A,3,04,07,08,16,,,,,,,,,1.5,1.0,1.1,1'),
      buildNmeaSentence('GIGSV,1,1,04,02,58,142,41,03,44,210,38,05,67,085,43,06,52,305,40,1'),
    ].join('\n');

    const res = parseNmeaLog(log);
    expect(res.errors).toHaveLength(0);
    expect(res.fixes).toHaveLength(3);

    expect(res.fixes[0].navicStatus).toBe('NavIC only');
    expect(res.fixes[0].navicSatellitesUsed).toBe(5);

    expect(res.fixes[1].navicStatus).toBe('Mixed GNSS including NavIC');
    expect(res.fixes[1].navicSatellitesUsed).toBe(3);

    expect(res.fixes[2].navicStatus).toBe('NavIC use not verified');
    expect(res.fixes[2].navicSatellitesUsed).toBe(0);
    expect(res.fixes[2].navicSatellitesInView).toBe(4);
  });

  it('flags missing date when GGA lacks RMC date and applies user-supplied UTC date without inventing one', () => {
    const ggaOnly = [
      buildNmeaSentence('GIGGA,041500.00,1300.9000,N,08013.8420,E,1,06,1.1,120.0,M,-88.0,M,,'),
      buildNmeaSentence('GIGSA,A,3,02,03,05,06,09,,,,,,,,1.8,1.0,1.4,6'),
    ].join('\n');

    const noDateRes = parseNmeaLog(ggaOnly);
    expect(noDateRes.fixes).toHaveLength(1);
    expect(noDateRes.needsDateInput).toBe(true);
    expect(noDateRes.dateSource).toBe('missing');
    expect(noDateRes.fixes[0].utcDate).toBeNull();
    expect(noDateRes.fixes[0].utcIso).toBeNull();

    const withDateRes = parseNmeaLog(ggaOnly, { fallbackDate: '2026-12-01' });
    expect(withDateRes.needsDateInput).toBe(false);
    expect(withDateRes.dateSource).toBe('user_supplied');
    expect(withDateRes.fixes[0].utcDate).toBe('2026-12-01');
    expect(withDateRes.fixes[0].utcIso).toBe('2026-12-01T04:15:00.00Z');
  });

  it('requires separate attitude/AGL telemetry, preserves it, and feeds NMEA positions into georeferencing', () => {
    const parsed = parseNmeaLog(SIMULATED_NAVIC_NMEA_LOG, { sourceLabel: 'SIMULATED SAMPLE' });
    expect(parsed.checksumFailureCount).toBe(0);
    expect(parsed.fixes.length).toBeGreaterThanOrEqual(4);

    // Without separate attitude telemetry, fusion rejects instead of inventing pitch/roll/yaw/AGL
    const missingAttitude = fuseNmeaWithAttitudeTelemetry(parsed.fixes, []);
    expect(missingAttitude.fused).toHaveLength(0);
    expect(missingAttitude.error).toContain('attitude');

    // Separate attitude + AGL stream (initial dummy 0,0 pos replaced by NMEA receiver fixes)
    const separateAttitude = [
      {
        timestampSec: 0,
        lat: 0,
        lon: 0,
        heightM: 120,
        yawDeg: 0,
        pitchDeg: -90,
        rollDeg: 0,
        groundElevationM: 4,
      },
    ];
    const fused = fuseNmeaWithAttitudeTelemetry(parsed.fixes, separateAttitude);
    expect(fused.error).toBeUndefined();
    expect(fused.fused[0].lat).toBeCloseTo(13.015, 4);
    expect(fused.fused[0].lon).toBeCloseTo(80.2307, 4);
    expect(fused.fused[0].heightM).toBe(120);
    expect(fused.fused[0].pitchDeg).toBe(-90);
    expect(fused.fused[0].positionSource).toBe('nmea_log');

    const geo = georeferencePixel({
      pixelX: 640,
      pixelY: 360,
      frameWidth: 1280,
      frameHeight: 720,
      telemetry: fused.fused[0],
      intrinsics: {
        fx: 1000,
        fy: 1000,
        cx: 640,
        cy: 360,
        calibrationWidth: 1280,
        calibrationHeight: 720,
      },
    });
    expect(geo.valid).toBe(true);
    expect(geo.lat).toBeCloseTo(13.015, 4);
    expect(geo.lon).toBeCloseTo(80.2307, 4);
  });

  it('enforces NMEA line limits with safe error messages', () => {
    const tooManyLines = Array.from({ length: MAX_NMEA_LINES + 5 }, () => '$GIGGA').join('\n');
    const res = parseNmeaLog(tooManyLines);
    expect(res.fixes).toHaveLength(0);
    expect(res.errors[0]).toContain('line limit');
  });
});
