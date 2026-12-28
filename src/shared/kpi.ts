import type {
  ColourBand,
  EnvLogEntry,
  ProtocolDef,
  RunMetrics,
  TestCaseDef,
  VehicleMassMeasurement,
} from './types';

export interface KpiEvaluation {
  colour?: ColourBand;
  reasonZh: string;
  warningZh?: string;
}

export function evaluateCaseKpi(tc: TestCaseDef, kpiType: string, metrics: RunMetrics): KpiEvaluation {
  const vut = typeof tc.vutSpeed === 'number' ? tc.vutSpeed : 0;

  if (kpiType === 'Vimpact') {
    if (typeof metrics.vImpact !== 'number' || Number.isNaN(metrics.vImpact)) {
      return { reasonZh: '未录入碰撞速度 Vimpact' };
    }
    if (metrics.vImpact <= 0) {
      return { colour: 'Green', reasonZh: 'Vimpact = 0 km/h（完全避撞）' };
    }
    return { colour: 'Red', reasonZh: `Vimpact = ${metrics.vImpact} km/h > 0（未完全避撞）` };
  }

  if (kpiType === 'FCW_TTC') {
    if (typeof metrics.fcwTtc !== 'number' || Number.isNaN(metrics.fcwTtc)) {
      // Allow AEB full avoidance fallback per §3.2.1
      if (typeof metrics.vImpact === 'number' && metrics.vImpact === 0) {
        return { colour: 'Green', reasonZh: 'AEB 实现完全避撞（自动满足 FCW 得分条件）' };
      }
      return { reasonZh: '未录入预警时间 FCW TTC' };
    }
    if (metrics.fcwTtc >= 1.7) {
      return { colour: 'Green', reasonZh: `FCW TTC = ${metrics.fcwTtc.toFixed(2)} s ≥ 1.7 s` };
    }
    if (typeof metrics.vImpact === 'number' && metrics.vImpact === 0) {
      return { colour: 'Green', reasonZh: `TTC < 1.7 s，但 AEB 完全避撞（Vimpact=0）予以得分` };
    }
    return { colour: 'Red', reasonZh: `FCW TTC = ${metrics.fcwTtc.toFixed(2)} s < 1.7 s` };
  }

  if (kpiType === 'Vreduction') {
    let vRed = metrics.vReduction;
    if (typeof vRed !== 'number' && typeof metrics.vImpact === 'number' && vut > 0) {
      vRed = Math.max(0, vut - metrics.vImpact);
    }
    if (typeof vRed !== 'number' || Number.isNaN(vRed)) {
      return { reasonZh: '未录入降速量 Vreduction' };
    }
    let colour: ColourBand;
    if (vRed < 10) colour = 'Red';
    else if (vRed < 20) colour = 'Orange';
    else colour = 'Green';

    const warningZh =
      vut >= 40 && vRed > 35
        ? '提示：VUT ≥ 40 km/h 且降速量 > 35 km/h，按 v1.2 §5.2 须提交真实道路低误报率（False Positive）平衡卷宗'
        : undefined;
    return {
      colour,
      reasonZh: `降速量 Vreduction = ${vRed.toFixed(1)} km/h`,
      warningZh,
    };
  }

  if (kpiType === 'Vrel_impact') {
    // Euro NCAP 2026 Frontal Collisions v1.2 Figure 5-1
    let vRel = metrics.vRelImpact;
    if (typeof vRel !== 'number' && typeof metrics.vImpact === 'number') {
      // Note: per §5.2, for crossing VRU scenarios longitudinal target velocity component is 0
      const isCrossingVru = ['CPNA', 'CPFA', 'CPNCO', 'CBNA', 'CBFA', 'CBNAO'].some((p) =>
        tc.scenarioCode.startsWith(p)
      );
      const tLong = isCrossingVru ? 0 : tc.targetSpeed;
      vRel = metrics.vImpact <= 0 ? 0 : Math.max(0, metrics.vImpact - tLong);
    }
    if (typeof vRel !== 'number' || Number.isNaN(vRel)) {
      return { reasonZh: '未录入相对碰撞速度 Vrel_impact（或 Vimpact）' };
    }

    let colour: ColourBand;
    if (vRel <= 0) {
      colour = 'Green';
    } else if (vut <= 20) {
      colour = 'Red';
    } else if (vut <= 30) {
      colour = vRel <= 10 ? 'Brown' : 'Red';
    } else if (vut <= 40) {
      if (vRel <= 10) colour = 'Orange';
      else if (vRel <= 20) colour = 'Brown';
      else colour = 'Red';
    } else {
      // VUT >= 50 km/h
      if (vRel <= 10) colour = 'Yellow';
      else if (vRel <= 20) colour = 'Orange';
      else if (vRel <= 30) colour = 'Brown';
      else colour = 'Red';
    }
    return {
      colour,
      reasonZh: `VUT ${vut} km/h，Vrel_impact = ${vRel.toFixed(1)} km/h（验色双向容差 ±2 km/h）`,
    };
  }

  if (kpiType === 'C2C431_CCR') {
    // Assessment Protocol SA Collision Avoidance v10.4.1 §3.3.2
    const isMoving = tc.scenarioCode === 'CCRm';
    const raw = isMoving
      ? metrics.vRelImpact ?? (typeof metrics.vImpact === 'number' ? Math.max(0, metrics.vImpact - tc.targetSpeed) : undefined)
      : metrics.vImpact;
    if (typeof raw !== 'number' || Number.isNaN(raw)) {
      return { reasonZh: isMoving ? '未录入相对碰撞速度 Vrel_impact' : '未录入碰撞速度 Vimpact' };
    }
    const vRef = isMoving ? vut - tc.targetSpeed : vut; // effective relative test speed
    let colour: ColourBand;
    if (raw <= 0) {
      colour = 'Green';
    } else if (vRef <= 20) {
      colour = raw < 5 ? 'Green' : raw < 15 ? 'Yellow' : 'Red';
    } else if (vRef <= 40) {
      if (raw < 5) colour = 'Green';
      else if (raw < 15) colour = 'Yellow';
      else if (raw < 25) colour = 'Orange';
      else if (raw < 35) colour = 'Brown';
      else colour = 'Red';
    } else {
      // 50+ km/h table (§3.3.2 example at 50 km/h: <5 Green, 5-15 Yellow, 15-30 Orange, 30-40 Brown, >=40 Red)
      if (raw < 5) colour = 'Green';
      else if (raw < 15) colour = 'Yellow';
      else if (raw < 30) colour = 'Orange';
      else if (raw < 40) colour = 'Brown';
      else colour = 'Red';
    }
    return {
      colour,
      reasonZh: `${isMoving ? 'Vrel_impact' : 'Vimpact'} = ${raw.toFixed(1)} km/h（v10.4.1 色档，验色容差 ±2 km/h）`,
    };
  }

  if (kpiType === 'C2C431_SCP') {
    if (typeof metrics.vImpact !== 'number' || Number.isNaN(metrics.vImpact)) {
      return { reasonZh: '未录入碰撞速度 Vimpact' };
    }
    if (metrics.vImpact <= 0) {
      return { colour: 'Green', reasonZh: '完全避撞（100% 满分）' };
    }
    if (vut >= 40) {
      const red = vut - metrics.vImpact;
      if (red >= 30) {
        return { colour: 'Orange', reasonZh: `碰撞降速 ${red.toFixed(1)} km/h ≥ 30 km/h（50% 半分）` };
      }
    }
    return { colour: 'Red', reasonZh: `Vimpact = ${metrics.vImpact.toFixed(1)} km/h（0 分）` };
  }

  if (kpiType === 'C2C431_HO') {
    const red =
      metrics.vReduction ??
      (typeof metrics.vImpact === 'number' && vut > 0 ? Math.max(0, vut - metrics.vImpact) : undefined);
    if (typeof red !== 'number' || Number.isNaN(red)) {
      return { reasonZh: '未录入降速量 Vreduction' };
    }
    if (red >= 20) return { colour: 'Green', reasonZh: `降速 ${red.toFixed(1)} km/h ≥ 20 km/h（0.25 分）` };
    if (red >= 10) return { colour: 'Orange', reasonZh: `降速 ${red.toFixed(1)} km/h ∈ [10, 20)（0.125 分）` };
    return { colour: 'Red', reasonZh: `降速 ${red.toFixed(1)} km/h < 10 km/h（0 分）` };
  }

  return { reasonZh: '未定义评价规则' };
}

export interface MassCheckResult {
  ready: boolean;
  unladenTotalKg?: number;
  targetTestedTotalKg?: number;
  actualTestedTotalKg?: number;
  requiredBallastKg?: number;
  totalMassDiffPct?: number;
  frontDistDiffPct?: number;
  fuelOk?: boolean;
  totalMassOk?: boolean;
  axleDistOk?: boolean;
  allPassed: boolean;
  messages: string[];
}

export function evaluateVehicleMass(m: VehicleMassMeasurement): MassCheckResult {
  const msgs: string[] = [];
  const fuelOk = typeof m.fuelPct === 'number' ? m.fuelPct >= 90 : undefined;
  if (fuelOk === false) {
    msgs.push(`油箱液位 ${m.fuelPct}% < 90% 协议最低要求`);
  }

  if (typeof m.unladenFrontKg !== 'number' || typeof m.unladenRearKg !== 'number') {
    return {
      ready: false,
      fuelOk,
      allPassed: false,
      messages: [...msgs, '请填写空载整备前/后轴荷（kg）以自动计算配重与轴荷容差'],
    };
  }

  const unladenTotalKg = m.unladenFrontKg + m.unladenRearKg;
  const targetTestedTotalKg = unladenTotalKg + 200;
  const requiredBallastKg =
    typeof m.driverPlusEquipKg === 'number' ? Math.max(0, 200 - m.driverPlusEquipKg) : undefined;

  if (typeof m.testedFrontKg !== 'number' || typeof m.testedRearKg !== 'number') {
    return {
      ready: false,
      unladenTotalKg,
      targetTestedTotalKg,
      requiredBallastKg,
      fuelOk,
      allPassed: false,
      messages: [...msgs, '请填写测试状态（含驾驶员+设备+配重）前/后轴荷（kg）'],
    };
  }

  const actualTestedTotalKg = m.testedFrontKg + m.testedRearKg;
  const totalMassDiffPct = ((actualTestedTotalKg - targetTestedTotalKg) / targetTestedTotalKg) * 100;
  const totalMassOk = Math.abs(totalMassDiffPct) <= 1.0;

  const origFrontRatio = (m.unladenFrontKg / unladenTotalKg) * 100;
  const testedFrontRatio = (m.testedFrontKg / actualTestedTotalKg) * 100;
  const frontDistDiffPct = testedFrontRatio - origFrontRatio;
  const axleDistOk = Math.abs(frontDistDiffPct) <= 5.0;

  if (!totalMassOk) {
    msgs.push(
      `测试总质量 ${actualTestedTotalKg.toFixed(1)} kg 偏离目标 ${targetTestedTotalKg.toFixed(1)} kg 达 ${totalMassDiffPct.toFixed(2)}%（超出 ±1%）`
    );
  }
  if (!axleDistOk) {
    msgs.push(
      `前轴荷占比偏差 ${frontDistDiffPct.toFixed(2)}%（原车 ${origFrontRatio.toFixed(1)}% vs 测试态 ${testedFrontRatio.toFixed(1)}%，超出 ±5%）`
    );
  }

  const allPassed = totalMassOk && axleDistOk && (fuelOk ?? true);
  if (allPassed) {
    msgs.push('整车测试质量（±1%）、前后轴荷分配（±5%）及油量均符合 Euro NCAP 要求');
  }

  return {
    ready: true,
    unladenTotalKg,
    targetTestedTotalKg,
    actualTestedTotalKg,
    requiredBallastKg,
    totalMassDiffPct,
    frontDistDiffPct,
    fuelOk,
    totalMassOk,
    axleDistOk,
    allPassed,
    messages: msgs,
  };
}

export function evaluateEnvLog(
  entry: Omit<EnvLogEntry, 'id' | 'passed' | 'issues'>,
  limits: ProtocolDef['envLimits']
): { passed: boolean; issues: string[] } {
  const issues: string[] = [];
  if (!(entry.ambientTempC > limits.tempMinC && entry.ambientTempC < limits.tempMaxC)) {
    issues.push(`环境气温 ${entry.ambientTempC} °C 超出 (${limits.tempMinC}, ${limits.tempMaxC}) °C`);
  }
  if (!(entry.windSpeedMps < limits.windMaxMps)) {
    issues.push(`风速 ${entry.windSpeedMps} m/s ≥ ${limits.windMaxMps} m/s 上限`);
  }
  if (!entry.isNightMode && !(entry.illuminationLux > limits.dayLuxMin)) {
    issues.push(`白天照度 ${entry.illuminationLux} lux ≤ ${limits.dayLuxMin} lux 下限`);
  }
  if (!entry.noPrecipitation) {
    issues.push('存在降水/路面可见水分');
  }
  if (!entry.visibilityOk) {
    issues.push(`水平能见度不足 ${limits.visibilityMinKm} km 或存在直射顺/逆光`);
  }
  return {
    passed: issues.length === 0,
    issues,
  };
}
