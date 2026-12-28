import { describe, expect, it } from 'vitest';
import { evaluateCaseKpi, evaluateEnvLog, evaluateVehicleMass } from '../src/shared/kpi';
import type { TestCaseDef } from '../src/shared/types';

function mockCase(overrides: Partial<TestCaseDef> = {}): TestCaseDef {
  return {
    caseKey: '2026FC::CCRs::V50',
    protocolId: '2026FC',
    scenarioCode: 'CCRs',
    rowLabel: '50%',
    colLabel: '50',
    vutSpeed: 50,
    targetSpeed: 0,
    impactLocation: '50%',
    rangeType: 'Standard',
    funcType: 'AEB',
    light: 'Day',
    isCornerCase: false,
    summaryZh: 'CCRs 50km/h',
    ...overrides,
  };
}

describe('Euro NCAP KPI Colour Bands, Vehicle Mass & Environment Checks', () => {
  it('evaluates 2026FC Vrel_impact colour bands per Figure 5-1', () => {
    const tc50 = mockCase({ vutSpeed: 50, targetSpeed: 0 });
    expect(evaluateCaseKpi(tc50, 'Vrel_impact', { vRelImpact: 0 }).colour).toBe('Green');
    expect(evaluateCaseKpi(tc50, 'Vrel_impact', { vRelImpact: 8 }).colour).toBe('Yellow');
    expect(evaluateCaseKpi(tc50, 'Vrel_impact', { vRelImpact: 18 }).colour).toBe('Orange');
    expect(evaluateCaseKpi(tc50, 'Vrel_impact', { vRelImpact: 25 }).colour).toBe('Brown');
    expect(evaluateCaseKpi(tc50, 'Vrel_impact', { vRelImpact: 35 }).colour).toBe('Red');

    const tc20 = mockCase({ vutSpeed: 20 });
    expect(evaluateCaseKpi(tc20, 'Vrel_impact', { vRelImpact: 0 }).colour).toBe('Green');
    expect(evaluateCaseKpi(tc20, 'Vrel_impact', { vRelImpact: 5 }).colour).toBe('Red');
  });

  it('evaluates 2026FC Vreduction (CCFhos/CCFhol/CM oncoming) and >35 km/h false-positive warning', () => {
    const tcHo = mockCase({ scenarioCode: 'CCFhos', vutSpeed: 50, targetSpeed: 50 });
    expect(evaluateCaseKpi(tcHo, 'Vreduction', { vReduction: 5 }).colour).toBe('Red');
    expect(evaluateCaseKpi(tcHo, 'Vreduction', { vReduction: 15 }).colour).toBe('Orange');

    const highRed = evaluateCaseKpi(tcHo, 'Vreduction', { vReduction: 38 });
    expect(highRed.colour).toBe('Green');
    expect(highRed.warningZh).toContain('35 km/h');
  });

  it('evaluates FCW_TTC (>= 1.7s or AEB full avoidance fallback)', () => {
    const tcFcw = mockCase({ vutSpeed: 70, funcType: 'FCW' });
    expect(evaluateCaseKpi(tcFcw, 'FCW_TTC', { fcwTtc: 1.85 }).colour).toBe('Green');
    expect(evaluateCaseKpi(tcFcw, 'FCW_TTC', { fcwTtc: 1.4 }).colour).toBe('Red');
    expect(evaluateCaseKpi(tcFcw, 'FCW_TTC', { fcwTtc: 1.3, vImpact: 0 }).colour).toBe('Green');
  });

  it('evaluates C2C v4.3.1 CCR / SCP / HO scoring bands', () => {
    const ccr = mockCase({ protocolId: 'C2C431', scenarioCode: 'CCRs', vutSpeed: 50 });
    expect(evaluateCaseKpi(ccr, 'C2C431_CCR', { vImpact: 0 }).colour).toBe('Green');
    expect(evaluateCaseKpi(ccr, 'C2C431_CCR', { vImpact: 10 }).colour).toBe('Yellow');
    expect(evaluateCaseKpi(ccr, 'C2C431_CCR', { vImpact: 20 }).colour).toBe('Orange');

    const scp = mockCase({ protocolId: 'C2C431', scenarioCode: 'CCCscp', vutSpeed: 60 });
    expect(evaluateCaseKpi(scp, 'C2C431_SCP', { vImpact: 0 }).colour).toBe('Green');
    expect(evaluateCaseKpi(scp, 'C2C431_SCP', { vImpact: 25 }).colour).toBe('Orange'); // 60-25 = 35 >= 30 km/h
    expect(evaluateCaseKpi(scp, 'C2C431_SCP', { vImpact: 40 }).colour).toBe('Red');
  });

  it('validates vehicle kerb mass + 200kg ballast (±1%) and axle distribution (±5%)', () => {
    const passRes = evaluateVehicleMass({
      fuelPct: 95,
      unladenFrontKg: 1000,
      unladenRearKg: 800,
      driverPlusEquipKg: 130,
      testedFrontKg: 1110,
      testedRearKg: 890,
    });
    expect(passRes.allPassed).toBe(true);
    expect(passRes.requiredBallastKg).toBe(70);
    expect(passRes.targetTestedTotalKg).toBe(2000);

    const failMass = evaluateVehicleMass({
      fuelPct: 85, // < 90%
      unladenFrontKg: 1000,
      unladenRearKg: 800,
      testedFrontKg: 1250, // total 2050 (+2.5% > 1%)
      testedRearKg: 800,
    });
    expect(failMass.allPassed).toBe(false);
    expect(failMass.fuelOk).toBe(false);
    expect(failMass.totalMassOk).toBe(false);
  });

  it('validates 30-minute environment log thresholds', () => {
    const limits = {
      tempMinC: 5,
      tempMaxC: 40,
      windMaxMps: 10,
      dayLuxMin: 2000,
      visibilityMinKm: 1,
      pbcMin: 0.9,
    };

    const okDay = evaluateEnvLog(
      {
        recordedAt: new Date().toISOString(),
        ambientTempC: 23,
        trackTempC: 30,
        windSpeedMps: 3.2,
        windDirection: 'NE',
        illuminationLux: 18000,
        isNightMode: false,
        noPrecipitation: true,
        visibilityOk: true,
      },
      limits
    );
    expect(okDay.passed).toBe(true);

    const badDay = evaluateEnvLog(
      {
        recordedAt: new Date().toISOString(),
        ambientTempC: 42,
        trackTempC: 55,
        windSpeedMps: 11,
        windDirection: 'W',
        illuminationLux: 1200,
        isNightMode: false,
        noPrecipitation: true,
        visibilityOk: true,
      },
      limits
    );
    expect(badDay.passed).toBe(false);
    expect(badDay.issues.length).toBe(3);
  });
});
