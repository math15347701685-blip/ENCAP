import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PROTO_DIR = path.join(ROOT, 'protocols');
fs.mkdirSync(PROTO_DIR, { recursive: true });

const COMMON_PREP_ITEMS = [
  { id: 'sys_setting', category: '车辆与系统设置', title: 'AEB / FCW 灵敏度档位设置', requirement: '可调项设为中间档；若为偶数档则设为中间偏晚一档（如 2 档选 2、4 档选 3）' },
  { id: 'dsm_setting', category: '车辆与系统设置', title: 'DSM 驾驶员状态监测处理', requirement: 'v4.3.1 测试前强制关闭；2026 v1.2 仅在 OEM 声明 Driver State Link 的场景启用，其余关闭' },
  { id: 'vru_deploy_off', category: '车辆与系统设置', title: '主动式行人保护关闭', requirement: '若配备弹起式机盖等可展开 VRU 保护系统，测试前必须关闭' },
  { id: 'tyre_spec', category: '轮胎与定位', title: '原厂新胎与最小载荷冷胎压', requirement: '使用 OEM 规定规格原厂新胎，充气至最小载荷正常工况推荐冷胎压', hasNumeric: true, unit: 'bar' },
  { id: 'wheel_align', category: '轮胎与定位', title: '整备质量四轮定位检查', requirement: '在整备质量状态下完成车轮定位几何检测并记录 OEM 参数' },
  { id: 'fluids_fuel', category: '质量与配重', title: '油箱 ≥ 90% 及油液加满', requirement: '燃油至少达到油箱容积 90%，机油及其他油液检查并补至上限', hasNumeric: true, unit: '%' },
  { id: 'mass_ballast', category: '质量与配重', title: '整车测试配重与前后轴荷核验', requirement: '总质量 = 空载整备 + 200 kg（±1%）；前后轴荷分配与原车满油状态偏差 ≤ 5%（在下方配重计算器录入）' },
  { id: 'cond_100km', category: '测试前磨合', title: '传感器道路标定行驶（如 OEM 要求）', requirement: '混合城市与乡村道路行驶最多 100 km，避免急加速与急制动' },
  { id: 'cond_brakes', category: '测试前磨合', title: '制动器磨合（20 次 + 3 次 ABS + 冷却）', requirement: '56 km/h @ 0.5–0.6 g 刹停 20 次 → 72 km/h 触发 ABS 刹停 3 次 → 72 km/h 行驶 5 min 冷却' },
  { id: 'cond_tyres', category: '测试前磨合', title: '轮胎去脱模层磨合', requirement: '30 m 直径圆 @ 0.5–0.6 g 顺/逆各 3 圈 → 56 km/h 1 Hz 正弦转向 4 趟（末周期幅值加倍）' },
  { id: 'sys_check', category: '测试前磨合', title: '最低车速系统功能确认', requirement: '正式开测前在最低工作车速下执行最多 10 次试跑确认系统正常' },
  { id: 'track_surface', category: '场地与环境', title: '路面干燥平整与附着系数 PBC ≥ 0.9', requirement: '干燥无可见明水、PBC ≥ 0.9、纵向坡度 ≤ 1%；两侧 5 m 及结束后前方 20 m 无井盖/反光钉/龙门架/高反光物', hasNumeric: true, unit: 'PBC' },
  { id: 'lane_junction', category: '场地与环境', title: '路口与车道标线符合 UNECE R130', requirement: '主干道宽 3.5 m、支路 3.25–3.5 m、转角 R8 m；对向车道宽 3.5–3.7 m' },
];

const ROBUSTNESS_LAYERS_2026 = [
  { code: 'DRV', category: 'VUT', name: 'Driver input pre-crash（碰撞前人工驾驶）', description: 'TTC 4s/8s 由机器人移交测试员自然握持转向与控制油门', method: 'Verification' },
  { code: 'SPD', category: 'Target', name: 'Target Speed（目标速度微扰）', description: '目标物车速在标称值基础上 ±5 / +3 / -2 / -3 km/h 微扰', method: 'Verification' },
  { code: 'ACC', category: 'Target', name: 'Target Acceleration（目标减速度微扰）', description: 'CCRb / CMRb 目标减速度 ±2 m/s² 微扰', method: 'Verification' },
  { code: 'POS', category: 'Target', name: 'Initial position offset（初始位置/时距偏移）', description: '横穿目标起点距离缩短 25%、转弯路径偏移 ±0.5 m 或时距 ±0.5 s', method: 'Verification' },
  { code: 'HDG', category: 'Target', name: 'Trajectory / Heading（目标航向偏转）', description: '目标物绕撞击点旋转 -10° / +20° / -20°', method: 'Verification' },
  { code: 'TYP', category: 'Perception', name: 'Target Type（异型目标物）', description: 'N1/N2/N3 货车、L1 两轮车、电动滑板车等（现场数据 CA 003）', method: 'FieldData' },
  { code: 'APP', category: 'Perception', name: 'Appearance（目标外观变化）', description: '不同颜色、配件或外形（现场数据 CA 003）', method: 'FieldData' },
  { code: 'AWC', category: 'Perception', name: 'Adverse Weather（雨雾冰雪恶劣天气）', description: '雨、雾、污垢/结冰/潮湿环境下功能可用性（CA 003）', method: 'FieldData' },
  { code: 'NGT', category: 'Perception', name: 'Night Illumination（1 lux 暗光）', description: '纯白天场景在 1 lux 黑暗条件下表现（CA 003）', method: 'FieldData' },
  { code: 'SUN', category: 'Perception', name: 'Sun Glare（低角度阳光眩光）', description: '白天低角度阳光眩光可用性（CA 003）', method: 'FieldData' },
  { code: 'HLG', category: 'Perception', name: 'Headlamp Glare（邻道前照灯眩光）', description: '标准夜间场景下邻车道静止车大灯眩光（CA 003）', method: 'FieldData' },
  { code: 'CLT', category: 'Perception', name: 'Infrastructure / Clutter（设施与杂物）', description: '主目标旁有停放/运动车或路口标志/安全岛/垃圾桶（CA 002/003）', method: 'FieldData' },
  { code: 'OBS', category: 'Perception', name: 'Obscuration / Obstruction（遮挡布局变化）', description: '按技术公告 CA 002 随机抽取遮挡变体', method: 'FieldData' },
];

const TOL_2026_GVT = [
  { item: '车速', vut: '+1.0 km/h（仅允许偏高）', target: 'GVT ±1.0 km/h（减速段 ±0.5 km/h）' },
  { item: '横向偏差', vut: '0 ± 0.05 m（转弯段 ±0.10 m）', target: 'GVT 0 ± 0.10 m' },
  { item: '相对时距（CCRb）', vut: '1.0 s [+0.1 s]', target: '1.0 s 内达到 -4 m/s²' },
  { item: '横摆/方向盘角速度（Tsteer前）', vut: '0 ± 1.0°/s / 0 ± 15.0°/s', target: '—' },
  { item: '路口同步误差', vut: 'CCFtap 纵向 ±1.0 m；CCCscp 时间 ±0.1 s', target: '—' },
];

const TOL_2026_EMT = [
  { item: '车速', vut: '+1.0 km/h（仅允许偏高）', target: 'EMT ±1.0 km/h（减速段 ±0.5 km/h）' },
  { item: '横向偏差', vut: '0 ± 0.05 m（转弯段 ±0.10 m）', target: 'EMT 0 ± [0.15] m' },
  { item: '相对时距（CMRb）', vut: '1.0 s [+0.1 s]', target: '1.0 s 内达到 -4 m/s²' },
  { item: '路口同步误差', vut: 'CMFtap 纵向 ±1.0 m；CMCscp 时间 ±0.1 s', target: '—' },
];

const TOL_2026_VRU = [
  { item: '车速', vut: '+1.0 km/h（仅允许偏高）', target: 'EPT ±0.2 km/h / EBT ±0.5 km/h' },
  { item: '横向偏差', vut: '0 ± 0.05 m（转弯段 ±0.10 m）', target: 'EPT 横穿 ±0.05 m / 纵向 ±0.15 m' },
  { item: '目标物横向速度', vut: '—', target: 'EPT / EBT 0 ± 0.15 m/s' },
  { item: '横摆/方向盘角速度（Tsteer前）', vut: '0 ± 1.0°/s / 0 ± 15.0°/s', target: '—' },
];

function build2026Protocol() {
  const scenarios = [];
  const cases = [];

  const addCase = (c) => {
    const rShort = c.rangeType === 'Standard' ? 'STD' : 'EXT';
    const lShort = c.light === 'Night' ? 'N' : 'D';
    const extra = c.turnDir ? `::${c.turnDir === 'Farside' ? 'FS' : 'NS'}` : '';
    const caseKey = `2026FC::${c.scenarioCode}::${c.funcType}::V${c.vutSpeed}::T${c.targetSpeed}::IL${c.impactLocation}${extra}::${rShort}::${lShort}`;
    cases.push({ ...c, protocolId: '2026FC', caseKey });
  };

  // 1. CCRs
  const ilCarRear = ['125%', '100%', '75%', '50%', '25%', '0%', '-25%'];
  const ccrsRows = [10, 20, 30, 40, 50, 60, 70, 80];
  scenarios.push({
    code: 'CCRs',
    group: 'Car & PTW - 纵向 (Longitudinal)',
    titleZh: 'CCRs 追尾静止乘用车',
    titleEn: 'Car-to-Car Rear Stationary',
    targetType: 'GVT',
    kpiType: 'Vrel_impact',
    scoreInfo: { standard: 1.2, extended: 0.15, robustness: 0.15, total: 1.5 },
    diagramAsset: 'v12/fig_1_2_5_1.png',
    extraDiagrams: ['v12/fig_5_1.png'],
    t0Rule: 'T0 = TTC 4.0 s',
    taebRule: '滤波后加速度首次 < -3 m/s²，回溯至首次越过 -1 m/s² 时刻',
    endConditions: ['V_VUT = 0 km/h', 'VUT 与 GVT 接触'],
    sopNotes: [
      '10–50 km/h 为 AEB，60–80 km/h 为 FCW（若 AEB 能直接达到预测色档则自动授予 FCW 得分）',
      'FCW 验证采用制动机器人在 T_FCW + 1.2 s 延迟介入，目标减速度 -4 m/s²（按 CA 102）',
      '前置要求：Standard Range 内 ≤ 20 km/h 所有撞击位置必须完全避撞；车速下降 5 km/h 后必须松开油门',
    ],
    tolerances: TOL_2026_GVT,
    applicableRobustness: ['DRV', 'HDG', 'TYP', 'APP', 'AWC', 'NGT', 'SUN', 'CLT'],
    colAxisLabel: '撞击位置 (Impact Location)',
    rowAxisLabel: 'VUT / GVT / 功能',
    colHeaders: ilCarRear,
    rowHeaders: ccrsRows.map((v) => `${v} / 0 (${v <= 50 ? 'AEB' : 'FCW'})`),
  });
  for (const v of ccrsRows) {
    const fn = v <= 50 ? 'AEB' : 'FCW';
    const rLabel = `${v} / 0 (${fn})`;
    for (const il of ilCarRear) {
      const rangeType = il === '125%' || il === '-25%' ? 'Extended' : 'Standard';
      addCase({
        scenarioCode: 'CCRs',
        rowLabel: rLabel,
        colLabel: il,
        vutSpeed: v,
        targetSpeed: 0,
        impactLocation: il,
        rangeType,
        funcType: fn,
        light: 'Day',
        isCornerCase: false,
        summaryZh: `CCRs ${fn}：VUT ${v} km/h 追尾静止 GVT，撞击位置 ${il}（${rangeType}）`,
      });
    }
  }

  // 2. CCRm
  const ccrmPairs = [
    [30, 20], [40, 20], [50, 20], [60, 20], [70, 20], [80, 20],
    [90, 30], [100, 40], [110, 50], [120, 60], [130, 70],
  ];
  scenarios.push({
    code: 'CCRm',
    group: 'Car & PTW - 纵向 (Longitudinal)',
    titleZh: 'CCRm 追尾匀速运动乘用车',
    titleEn: 'Car-to-Car Rear Moving',
    targetType: 'GVT',
    kpiType: 'Vrel_impact',
    scoreInfo: { standard: 2.4, extended: 0.3, robustness: 0.3, total: 3.0 },
    diagramAsset: 'v12/fig_1_2_5_1.png',
    extraDiagrams: ['v12/fig_5_1.png'],
    t0Rule: 'T0 = TTC 4.0 s',
    taebRule: '滤波后加速度首次 < -3 m/s²，回溯至首次越过 -1 m/s² 时刻',
    endConditions: ['V_VUT = V_GVT（纵向不发生碰撞）', 'VUT 与 GVT 接触'],
    sopNotes: [
      'GVT 保持匀速直线行驶（20–70 km/h），VUT 匀速逼近（30–130 km/h）',
      '禁用 ACC，仅可用定速巡航或限速器维持 VUT 车速；初始车速降低 5 km/h 时须松开油门',
    ],
    tolerances: TOL_2026_GVT,
    applicableRobustness: ['DRV', 'TYP', 'APP', 'AWC', 'NGT', 'SUN', 'CLT'],
    colAxisLabel: '撞击位置 (Impact Location)',
    rowAxisLabel: 'VUT / GVT',
    colHeaders: ilCarRear,
    rowHeaders: ccrmPairs.map(([v, t]) => `${v} / ${t} km/h`),
  });
  for (const [v, t] of ccrmPairs) {
    const rLabel = `${v} / ${t} km/h`;
    for (const il of ilCarRear) {
      const rangeType = il === '125%' || il === '-25%' ? 'Extended' : 'Standard';
      addCase({
        scenarioCode: 'CCRm',
        rowLabel: rLabel,
        colLabel: il,
        vutSpeed: v,
        targetSpeed: t,
        impactLocation: il,
        rangeType,
        funcType: 'AEB',
        light: 'Day',
        isCornerCase: false,
        summaryZh: `CCRm AEB：VUT ${v} km/h 追尾 ${t} km/h 匀速 GVT，撞击位置 ${il}（${rangeType}）`,
      });
    }
  }

  // 3. CCRb
  const ccrbSpeeds = [30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130];
  scenarios.push({
    code: 'CCRb',
    group: 'Car & PTW - 纵向 (Longitudinal)',
    titleZh: 'CCRb 追尾紧急制动乘用车',
    titleEn: 'Car-to-Car Rear Braking',
    targetType: 'GVT',
    kpiType: 'Vrel_impact',
    scoreInfo: { standard: 1.6, extended: 0.2, robustness: 0.2, total: 2.0 },
    diagramAsset: 'v12/fig_1_2_5_1.png',
    extraDiagrams: ['v12/fig_5_1.png'],
    t0Rule: 'T0 = T_GVT_deceleration_start - 1.0 s',
    taebRule: '滤波后加速度首次 < -3 m/s²，回溯至首次越过 -1 m/s² 时刻',
    endConditions: ['V_VUT = 0 km/h 或 V_VUT = V_GVT', 'VUT 与 GVT 接触'],
    sopNotes: [
      '2026 新规统一采用：车头时距 Time Headway = 1.0 s（容差 +0.1 s），GVT 目标减速度 = -4 m/s²',
      'GVT 须在 1.0 s（T0 + 2.0 s）内达到期望减速度，随后至 2 km/h 前保持在参考速度曲线 ±0.5 km/h 内',
      'GVT > 100 km/h 属于 Corner Cases（免实验室常规实测，提交 VTA 或厂内 ISO MME 数据）',
    ],
    tolerances: TOL_2026_GVT,
    applicableRobustness: ['DRV', 'ACC', 'POS', 'TYP', 'APP', 'AWC', 'NGT', 'SUN', 'CLT'],
    colAxisLabel: '撞击位置 (Impact Location)',
    rowAxisLabel: 'VUT = GVT 车速',
    colHeaders: ilCarRear,
    rowHeaders: ccrbSpeeds.map((v) => `${v} / ${v} km/h`),
  });
  for (const v of ccrbSpeeds) {
    const rLabel = `${v} / ${v} km/h`;
    for (const il of ilCarRear) {
      const rangeType = v >= 90 || il === '125%' || il === '-25%' ? 'Extended' : 'Standard';
      addCase({
        scenarioCode: 'CCRb',
        rowLabel: rLabel,
        colLabel: il,
        vutSpeed: v,
        targetSpeed: v,
        impactLocation: il,
        rangeType,
        funcType: 'AEB',
        light: 'Day',
        isCornerCase: v > 100,
        headwaySec: 1.0,
        decelMps2: -4,
        summaryZh: `CCRb AEB：两车 ${v} km/h（时距 1.0 s，GVT -4 m/s²），撞击位置 ${il}（${rangeType}${v > 100 ? ' / CornerCase' : ''}）`,
      });
    }
  }

  // 4 & 5. CCFhos / CCFhol
  const hoPairs = [
    [30, 50], [40, 50], [50, 50], [60, 70], [70, 70], [80, 70], [90, 90], [100, 100],
  ];
  const ilFront = ['100%', '75%', '50%', '25%'];
  for (const [code, zh, en, fig, note] of [
    ['CCFhos', 'CCFhos 对向直行偏入迎面碰撞', 'Car-to-Car Front Head-On Straight', 'v12/fig_3_1.png', '对向 GVT 全程直线迎面驶来；VUT 保持车道居中，通过平移 GVT 横向位置实现 100%/75%/50%/25% 撞击位置'],
    ['CCFhol', 'CCFhol 对向借道超车变道碰撞', 'Car-to-Car Front Head-On Lane change', 'v12/fig_3_2.png', '三车场景（含被超车 SOV）：GVT 完成 3.5 m 横向偏移（最大横加 1.50 m/s²）进入本车道时 TTC = 1.5 s'],
  ]) {
    scenarios.push({
      code,
      group: 'Car & PTW - 纵向 (Longitudinal)',
      titleZh: zh,
      titleEn: en,
      targetType: 'GVT',
      kpiType: 'Vreduction',
      scoreInfo: { standard: 2.0, extended: 0.25, robustness: 0.25, total: 2.5 },
      diagramAsset: fig,
      extraDiagrams: ['v12/fig_1_2_5_3.png', 'v12/fig_5_2.png'],
      t0Rule: 'T0 = TTC 4.0 s',
      taebRule: '滤波后加速度首次 < -3 m/s²，回溯至首次越过 -1 m/s² 时刻',
      endConditions: ['V_VUT = 0 km/h', 'VUT 与 GVT 接触'],
      sopNotes: [
        note,
        '全部工况均归为 Corner Cases：由 OEM 提交虚拟测试（VTA）或厂内实车 ISO MME（CA 004）数据，Euro NCAP 保留实测抽检权',
        '若 VUT ≥ 40 km/h 时降速 > 35 km/h，须附真实道路低误报率（False Positive）平衡卷宗',
      ],
      tolerances: TOL_2026_GVT,
      applicableRobustness: ['SPD', 'TYP', 'APP', 'AWC', 'NGT', 'SUN'],
      colAxisLabel: '撞击位置 (Impact Location)',
      rowAxisLabel: 'VUT / GVT',
      colHeaders: ilFront,
      rowHeaders: hoPairs.map(([v, t]) => `${v} / ${t} km/h`),
    });
    for (const [v, t] of hoPairs) {
      const rLabel = `${v} / ${t} km/h`;
      for (const il of ilFront) {
        const rangeType = v >= 90 || il === '100%' ? 'Extended' : 'Standard';
        addCase({
          scenarioCode: code,
          rowLabel: rLabel,
          colLabel: il,
          vutSpeed: v,
          targetSpeed: t,
          impactLocation: il,
          rangeType,
          funcType: 'AEB',
          light: 'Day',
          isCornerCase: true,
          summaryZh: `${code} AEB：VUT ${v} vs 对向 ${t} km/h，撞击位置 ${il}（${rangeType} / CornerCase）`,
        });
      }
    }
  }

  // 6. CMRs
  const ilPtwRear = ['90%', '75%', '50%', '25%', '10%'];
  scenarios.push({
    code: 'CMRs',
    group: 'Car & PTW - 纵向 (Longitudinal)',
    titleZh: 'CMRs 追尾静止摩托车',
    titleEn: 'Car-to-Motorcyclist Rear Stationary',
    targetType: 'EMT',
    kpiType: 'Vrel_impact',
    scoreInfo: { standard: 1.2, extended: 0.15, robustness: 0.15, total: 1.5 },
    diagramAsset: 'v12/fig_3_3.png',
    extraDiagrams: ['v12/fig_1_2_5_6.png'],
    t0Rule: 'T0 = TTC 4.0 s',
    taebRule: '滤波后加速度首次 < -3 m/s²，回溯至首次越过 -1 m/s² 时刻',
    endConditions: ['V_VUT = 0 km/h', 'VUT 与 EMT 接触'],
    sopNotes: [
      '10–50 km/h 为 AEB，60–80 km/h 为 FCW（AEB 达预测色档自动拿 FCW 分）',
      '目标物为符合 ISO 19206-5 的摩托车目标物 EMT，参考点位于后轮最后端',
    ],
    tolerances: TOL_2026_EMT,
    applicableRobustness: ['DRV', 'HDG', 'TYP', 'APP', 'AWC', 'NGT', 'SUN', 'CLT'],
    colAxisLabel: '撞击位置 (Impact Location)',
    rowAxisLabel: 'VUT / EMT / 功能',
    colHeaders: ilPtwRear,
    rowHeaders: ccrsRows.map((v) => `${v} / 0 (${v <= 50 ? 'AEB' : 'FCW'})`),
  });
  for (const v of ccrsRows) {
    const fn = v <= 50 ? 'AEB' : 'FCW';
    const rLabel = `${v} / 0 (${fn})`;
    for (const il of ilPtwRear) {
      const rangeType = il === '90%' || il === '10%' ? 'Extended' : 'Standard';
      addCase({
        scenarioCode: 'CMRs',
        rowLabel: rLabel,
        colLabel: il,
        vutSpeed: v,
        targetSpeed: 0,
        impactLocation: il,
        rangeType,
        funcType: fn,
        light: 'Day',
        isCornerCase: false,
        summaryZh: `CMRs ${fn}：VUT ${v} km/h 追尾静止 EMT，撞击位置 ${il}（${rangeType}）`,
      });
    }
  }

  // 7. CMRb
  scenarios.push({
    code: 'CMRb',
    group: 'Car & PTW - 纵向 (Longitudinal)',
    titleZh: 'CMRb 追尾制动摩托车',
    titleEn: 'Car-to-Motorcyclist Rear Braking',
    targetType: 'EMT',
    kpiType: 'Vrel_impact',
    scoreInfo: { standard: 1.6, extended: 0.2, robustness: 0.2, total: 2.0 },
    diagramAsset: 'v12/fig_3_4.png',
    extraDiagrams: ['v12/fig_1_2_5_6.png'],
    t0Rule: 'T0 = T_EMT_deceleration_start - 1.0 s',
    taebRule: '滤波后加速度首次 < -3 m/s²，回溯至首次越过 -1 m/s² 时刻',
    endConditions: ['V_VUT = 0 km/h 或 V_VUT = V_EMT', 'VUT 与 EMT 接触'],
    sopNotes: [
      '车头时距 Time Headway = 1.0 s，EMT 目标减速度 = -4 m/s²（1.0 s 内建压完成）',
      'EMT > 80 km/h（90–130 km/h）属于 Corner Cases',
    ],
    tolerances: TOL_2026_EMT,
    applicableRobustness: ['DRV', 'ACC', 'POS', 'TYP', 'APP', 'AWC', 'NGT', 'SUN', 'CLT'],
    colAxisLabel: '撞击位置 (Impact Location)',
    rowAxisLabel: 'VUT = EMT 车速',
    colHeaders: ilPtwRear,
    rowHeaders: ccrbSpeeds.map((v) => `${v} / ${v} km/h`),
  });
  for (const v of ccrbSpeeds) {
    const rLabel = `${v} / ${v} km/h`;
    for (const il of ilPtwRear) {
      const rangeType = v >= 90 || il === '90%' || il === '10%' ? 'Extended' : 'Standard';
      addCase({
        scenarioCode: 'CMRb',
        rowLabel: rLabel,
        colLabel: il,
        vutSpeed: v,
        targetSpeed: v,
        impactLocation: il,
        rangeType,
        funcType: 'AEB',
        light: 'Day',
        isCornerCase: v > 80,
        headwaySec: 1.0,
        decelMps2: -4,
        summaryZh: `CMRb AEB：两车 ${v} km/h（时距 1.0 s，EMT -4 m/s²），撞击位置 ${il}（${rangeType}${v > 80 ? ' / CornerCase' : ''}）`,
      });
    }
  }

  // 8 & 9. CCFtap & CMFtap
  const tapVuts = [10, 15, 20, 25];
  const tapTargets = [30, 45, 60, 80];
  for (const [code, zh, en, tType, figPath, figImp, tol] of [
    ['CCFtap', 'CCFtap 左转穿越对向乘用车', 'Car-to-Car Front Turn Across Path', 'GVT', 'v12/fig_3_5.png', 'v12/fig_3_6.png', TOL_2026_GVT],
    ['CMFtap', 'CMFtap 左转穿越对向摩托车', 'Car-to-Motorcyclist Front Turn Across Path', 'EMT', 'v12/fig_3_7.png', 'v12/fig_3_8.png', TOL_2026_EMT],
  ]) {
    scenarios.push({
      code,
      group: 'Car & PTW - 转弯 (Turning)',
      titleZh: zh,
      titleEn: en,
      targetType: tType,
      kpiType: 'Vimpact',
      scoreInfo: { standard: 4.0, extended: 0.5, robustness: 0.5, total: 5.0 },
      diagramAsset: figPath,
      extraDiagrams: [figImp],
      t0Rule: 'T0 = T_steer - 1.0 s',
      taebRule: '滤波后加速度首次 < -3 m/s²，回溯至首次越过 -1 m/s² 时刻',
      endConditions: ['V_VUT = 0 km/h（且不得进入目标物路径）', 'VUT 与目标物接触', '目标物离开 VUT 路径'],
      sopNotes: [
        '转向灯在 T_steer 前 1.0 s ± 0.5 s 开启；25 km/h 转弯沿 20 km/h 回旋线路径行驶',
        '同步要求：撞击位置 50%，VUT 纵向路径误差 ±1.0 m；仅完全避撞（Vimpact=0 且未侵入对方路径）得绿档',
        '目标车速 > 60 km/h（80 km/h 列）属于 Corner Cases',
      ],
      tolerances: tol,
      applicableRobustness: ['DRV', 'SPD', 'POS', 'TYP', 'APP', 'AWC', 'NGT', 'SUN'],
      colAxisLabel: `${tType} 车速`,
      rowAxisLabel: 'VUT 转弯车速',
      colHeaders: tapTargets.map((t) => `${t} km/h`),
      rowHeaders: tapVuts.map((v) => `${v} km/h`),
    });
    for (const v of tapVuts) {
      for (const t of tapTargets) {
        const rangeType = v === 25 || t === 80 ? 'Extended' : 'Standard';
        addCase({
          scenarioCode: code,
          rowLabel: `${v} km/h`,
          colLabel: `${t} km/h`,
          vutSpeed: v,
          targetSpeed: t,
          impactLocation: '50%',
          rangeType,
          funcType: 'AEB',
          light: 'Day',
          turnDir: 'Farside',
          isCornerCase: t > 60,
          summaryZh: `${code} AEB：VUT ${v} km/h 转弯 vs 对向 ${tType} ${t} km/h（${rangeType}${t > 60 ? ' / CornerCase' : ''}）`,
        });
      }
    }
  }

  // 10 & 11. CCCscp & CMCscp
  const scpSpeeds = [20, 30, 40, 50, 60, 70, 80];
  for (const [code, zh, en, tType, ilVal, figObs, figUnobs, figImp, tol] of [
    ['CCCscp', 'CCCscp 路口直行横穿乘用车', 'Car-to-Car Crossing Straight Crossing Path', 'GVT', '50%', 'v12/fig_3_9.png', 'v12/fig_3_10.png', 'v12/fig_3_11.png', TOL_2026_GVT],
    ['CMCscp', 'CMCscp 路口直行横穿摩托车', 'Car-to-Motorcyclist Crossing Straight Crossing Path', 'EMT', '90%(side)', 'v12/fig_3_12.png', 'v12/fig_3_13.png', 'v12/fig_3_14.png', TOL_2026_EMT],
  ]) {
    scenarios.push({
      code,
      group: 'Car & PTW - 横穿 (Crossing)',
      titleZh: zh,
      titleEn: en,
      targetType: tType,
      kpiType: 'Vimpact',
      scoreInfo: { standard: 6.0, extended: 0.75, robustness: 0.75, total: 7.5 },
      diagramAsset: figObs,
      extraDiagrams: [figUnobs, figImp],
      t0Rule: '目标物加速（>1 m/s²）结束进入 0.5 s 稳态后，于 TTC = 3.5 s 满足稳态边界',
      taebRule: '滤波后加速度首次 < -3 m/s²，回溯至首次越过 -1 m/s² 时刻',
      endConditions: ['V_VUT = 0 km/h', 'VUT 与目标物接触', '目标物已离开 VUT 路径'],
      sopNotes: [
        '重要：Standard Range 必须布置 3 辆平行停放遮挡车（前大 SUV + 中小轿车 + 后乘用车，间距 1 m；近端偏 2 m / 远端偏 5.5 m）；Extended Range 无遮挡！',
        `同步要求：SCP 时间误差 0 ± 0.1 s，撞击位置 ${ilVal}；近端/远端来车由实验室随机选择`,
        '目标车速 > 60 km/h（70/80 km/h 列）属于 Corner Cases',
      ],
      tolerances: tol,
      applicableRobustness: ['DRV', 'SPD', 'TYP', 'APP', 'AWC', 'NGT', 'SUN', 'CLT'],
      colAxisLabel: `${tType} 车速`,
      rowAxisLabel: 'VUT 车速',
      colHeaders: scpSpeeds.map((t) => `${t} km/h`),
      rowHeaders: scpSpeeds.map((v) => `${v} km/h`),
    });
    for (const v of scpSpeeds) {
      for (const t of scpSpeeds) {
        if (v >= 40 && v <= 60 && t >= 70) continue; // N/A
        if (v >= 70 && t >= 40) continue; // N/A
        const rangeType = v <= 60 && t <= 60 ? 'Standard' : 'Extended';
        addCase({
          scenarioCode: code,
          rowLabel: `${v} km/h`,
          colLabel: `${t} km/h`,
          vutSpeed: v,
          targetSpeed: t,
          impactLocation: ilVal,
          rangeType,
          funcType: 'AEB',
          light: 'Day',
          isCornerCase: t > 60,
          summaryZh: `${code} AEB：VUT ${v} vs 横穿 ${tType} ${t} km/h（${rangeType === 'Standard' ? 'Standard-带遮挡' : 'Extended-无遮挡'}${t > 60 ? ' / CornerCase' : ''}）`,
        });
      }
    }
  }

  // 12 & 13. CPLAday & CPLAnight
  const ilLongVru = ['10%', '25%', '50%', '75%'];
  for (const [code, light, zhSuffix, noteLight] of [
    ['CPLAday', 'Day', '（白天）', '白天自然光照 > 2000 lux'],
    ['CPLAnight', 'Night', '（夜间无路灯）', '夜间无路灯条件；开启近光灯（若车辆标配自动远光灯则开启远光灯）'],
  ]) {
    const rows = [
      ...[10, 20, 30, 40, 50, 60].map((v) => ({ v, t: 5, fn: 'AEB', label: `${v} / 5 (AEB)` })),
      ...[50, 60, 70, 80].map((v) => ({ v, t: 5, fn: 'FCW', label: `${v} / 5 (FCW)` })),
    ];
    scenarios.push({
      code,
      group: 'Pedestrian & Cyclist - 纵向 (Longitudinal)',
      titleZh: `${code} 纵向同行成人行人${zhSuffix}`,
      titleEn: `Car-to-Pedestrian Longitudinal (${light})`,
      targetType: 'EPTa',
      kpiType: 'Vrel_impact',
      scoreInfo: { standard: 1.0, extended: 0.125, robustness: 0.125, total: 1.25 },
      diagramAsset: 'v12/fig_3_15.png',
      t0Rule: 'T0 = TTC 4.0 s',
      taebRule: 'AEB 看 Vrel_impact；FCW 要求报警 TTC ≥ 1.7 s（若 AEB 避撞同样给分）',
      endConditions: ['AEB：V_VUT = V_target 或接触', 'FCW：T_FCW 或 TTC ≤ 1.5 s'],
      sopNotes: [
        noteLight,
        'AEB 工况中 50% 为 Standard，其余为 Extended；FCW 工况中 25% 为 Standard，其余为 Extended',
      ],
      tolerances: TOL_2026_VRU,
      applicableRobustness: ['DRV', 'TYP', 'APP', 'AWC', 'SUN', 'HLG', 'CLT'],
      colAxisLabel: '撞击位置 (Impact Location)',
      rowAxisLabel: 'VUT / EPT / 功能',
      colHeaders: ilLongVru,
      rowHeaders: rows.map((r) => r.label),
    });
    for (const r of rows) {
      for (const il of ilLongVru) {
        const isStd = (r.fn === 'AEB' && il === '50%') || (r.fn === 'FCW' && il === '25%');
        addCase({
          scenarioCode: code,
          rowLabel: r.label,
          colLabel: il,
          vutSpeed: r.v,
          targetSpeed: r.t,
          impactLocation: il,
          rangeType: isStd ? 'Standard' : 'Extended',
          funcType: r.fn,
          light,
          isCornerCase: false,
          summaryZh: `${code} ${r.fn}：VUT ${r.v} vs 同向行人 5 km/h，撞击位置 ${il}（${isStd ? 'Standard' : 'Extended'}）`,
        });
      }
    }
  }

  // 14. CBLA
  const cblaRows = [
    ...[20, 30, 40, 50, 60].map((v) => ({ v, t: 15, fn: 'AEB', label: `${v} / 15 (AEB)` })),
    ...[50, 60, 70, 80].map((v) => ({ v, t: 20, fn: 'FCW', label: `${v} / 20 (FCW)` })),
  ];
  scenarios.push({
    code: 'CBLA',
    group: 'Pedestrian & Cyclist - 纵向 (Longitudinal)',
    titleZh: 'CBLA 纵向同行成人骑行者',
    titleEn: 'Car-to-Bicyclist Longitudinal Adult',
    targetType: 'EBT',
    kpiType: 'Vrel_impact',
    scoreInfo: { standard: 2.0, extended: 0.25, robustness: 0.25, total: 2.5 },
    diagramAsset: 'v12/fig_3_16.png',
    t0Rule: 'T0 = TTC 4.0 s',
    taebRule: 'AEB 看 Vrel_impact；FCW 要求报警 TTC ≥ 1.7 s（若 AEB 避撞同样给分）',
    endConditions: ['AEB：V_VUT = V_target 或接触', 'FCW：T_FCW 或 TTC ≤ 1.5 s'],
    sopNotes: ['AEB 对应 EBT 15 km/h（50% 为 Standard）；FCW 对应 EBT 20 km/h（25% 为 Standard）'],
    tolerances: TOL_2026_VRU,
    applicableRobustness: ['DRV', 'TYP', 'APP', 'AWC', 'NGT', 'SUN', 'CLT'],
    colAxisLabel: '撞击位置 (Impact Location)',
    rowAxisLabel: 'VUT / EBT / 功能',
    colHeaders: ilLongVru,
    rowHeaders: cblaRows.map((r) => r.label),
  });
  for (const r of cblaRows) {
    for (const il of ilLongVru) {
      const isStd = (r.fn === 'AEB' && il === '50%') || (r.fn === 'FCW' && il === '25%');
      addCase({
        scenarioCode: 'CBLA',
        rowLabel: r.label,
        colLabel: il,
        vutSpeed: r.v,
        targetSpeed: r.t,
        impactLocation: il,
        rangeType: isStd ? 'Standard' : 'Extended',
        funcType: r.fn,
        light: 'Day',
        isCornerCase: false,
        summaryZh: `CBLA ${r.fn}：VUT ${r.v} vs 同向骑行者 ${r.t} km/h，撞击位置 ${il}（${isStd ? 'Standard' : 'Extended'}）`,
      });
    }
  }

  // 15 & 16. CPTAfs&ns / CPTAfo&no
  const il5 = ['10%', '25%', '50%', '75%', '90%'];
  const cptaTurnRows = [
    { v: 10, turn: 'Farside', label: '10 km/h 远端转 (FS)' },
    { v: 15, turn: 'Farside', label: '15 km/h 远端转 (FS)' },
    { v: 20, turn: 'Farside', label: '20 km/h 远端转 (FS)' },
    { v: 25, turn: 'Farside', label: '25 km/h 远端转 (FS)' },
    { v: 10, turn: 'Nearside', label: '10 km/h 近端转 (NS)' },
  ];
  for (const [code, dir, zhDir, figA, figB] of [
    ['CPTAfsns', 'Same', '行人同向（CPTAfs & CPTAns）', 'v12/fig_3_17.png', 'v12/fig_3_20.png'],
    ['CPTAfono', 'Opposite', '行人对向（CPTAfo & CPTAno）', 'v12/fig_3_18.png', 'v12/fig_3_19.png'],
  ]) {
    scenarios.push({
      code,
      group: 'Pedestrian & Cyclist - 转弯 (Turning)',
      titleZh: `${code} 转弯遇成人行人 — ${zhDir}`,
      titleEn: `Car-to-Pedestrian Turning (${dir})`,
      targetType: 'EPTa',
      kpiType: 'Vimpact',
      scoreInfo: { standard: 1.0, extended: 0.125, robustness: 0.125, total: 1.25 },
      diagramAsset: figA,
      extraDiagrams: [figB, 'v12/fig_1_2_5_9.png'],
      t0Rule: 'T0 = T_steer - 1.0 s',
      taebRule: '完全避撞 Vimpact = 0 为 Green（允许驶入 EPT 路径，但碰撞前车速须为 0）',
      endConditions: ['V_VUT = 0 km/h', 'VUT 与 EPT 接触', 'EPT 已离开 VUT 路径'],
      sopNotes: ['注意：CPTA 测试全都不开启转向灯！25 km/h 扩展工况沿 20 km/h 路径行驶'],
      tolerances: TOL_2026_VRU,
      applicableRobustness: ['DRV', 'SPD', 'POS', 'TYP', 'APP', 'AWC', 'NGT', 'SUN', 'CLT'],
      colAxisLabel: '撞击位置 (Impact Location)',
      rowAxisLabel: 'VUT 转弯工况',
      colHeaders: il5,
      rowHeaders: cptaTurnRows.map((r) => r.label),
    });
    for (const r of cptaTurnRows) {
      for (const il of il5) {
        const isStd = il === '50%' && r.v !== 25;
        addCase({
          scenarioCode: code,
          rowLabel: r.label,
          colLabel: il,
          vutSpeed: r.v,
          targetSpeed: 5,
          impactLocation: il,
          rangeType: isStd ? 'Standard' : 'Extended',
          funcType: 'AEB',
          light: 'Day',
          turnDir: r.turn,
          targetDir: dir,
          isCornerCase: false,
          summaryZh: `${code} AEB：${r.label} vs ${zhDir} 5 km/h，撞击位置 ${il}（${isStd ? 'Standard' : 'Extended'}）`,
        });
      }
    }
  }

  // 17. CBTAfs&ns
  const cbtaSameCols = ['100%', '75%(side)', '0%'];
  scenarios.push({
    code: 'CBTAfsns',
    group: 'Pedestrian & Cyclist - 转弯 (Turning)',
    titleZh: 'CBTAfsns 转弯遇同向骑行者（CBTAfs & CBTAns）',
    titleEn: 'Car-to-Bicyclist Turning (Same Direction)',
    targetType: 'EBT',
    kpiType: 'Vimpact',
    scoreInfo: { standard: 1.0, extended: 0.125, robustness: 0.125, total: 1.25 },
    diagramAsset: 'v12/fig_3_21.png',
    extraDiagrams: ['v12/fig_1_2_5_10.png'],
    t0Rule: 'T0 = T_steer - 1.0 s；EBT 稳态自 TTC = 4.0 s 开始',
    taebRule: '完全避撞 Vimpact = 0 为 Green',
    endConditions: ['V_VUT = 0 km/h', 'VUT 与 EBT 接触', 'EBT 已离开 VUT 路径'],
    sopNotes: ['开启转向灯（T_steer 前 1.0 ± 0.5 s）；EBT 车速 15 km/h，参考点在前轮，路径距中心虚线 5.00 m'],
    tolerances: TOL_2026_VRU,
    applicableRobustness: ['DRV', 'SPD', 'POS', 'TYP', 'APP', 'AWC', 'NGT', 'SUN', 'CLT'],
    colAxisLabel: '撞击位置 (Impact Location)',
    rowAxisLabel: 'VUT 转弯工况',
    colHeaders: cbtaSameCols,
    rowHeaders: cptaTurnRows.map((r) => r.label),
  });
  for (const r of cptaTurnRows) {
    for (const il of cbtaSameCols) {
      if (r.turn === 'Farside' && il === '0%') continue; // N/A
      if (r.turn === 'Nearside' && il === '100%') continue; // N/A
      const isStd = (r.turn === 'Farside' && r.v !== 25 && il === '100%') || (r.turn === 'Nearside' && il === '0%');
      addCase({
        scenarioCode: 'CBTAfsns',
        rowLabel: r.label,
        colLabel: il,
        vutSpeed: r.v,
        targetSpeed: 15,
        impactLocation: il,
        rangeType: isStd ? 'Standard' : 'Extended',
        funcType: 'AEB',
        light: 'Day',
        turnDir: r.turn,
        targetDir: 'Same',
        isCornerCase: false,
        summaryZh: `CBTAfsns AEB：${r.label} vs 同向骑行者 15 km/h，撞击位置 ${il}（${isStd ? 'Standard' : 'Extended'}）`,
      });
    }
  }

  // 18. CBTAfo&no
  scenarios.push({
    code: 'CBTAfono',
    group: 'Pedestrian & Cyclist - 转弯 (Turning)',
    titleZh: 'CBTAfono 转弯遇对向骑行者（CBTAfo & CBTAno）',
    titleEn: 'Car-to-Bicyclist Turning (Opposite Direction)',
    targetType: 'EBT',
    kpiType: 'Vimpact',
    scoreInfo: { standard: 1.0, extended: 0.125, robustness: 0.125, total: 1.25 },
    diagramAsset: 'v12/fig_3_21.png',
    extraDiagrams: ['v12/fig_1_2_5_10.png'],
    t0Rule: 'T0 = T_steer - 1.0 s；EBT 稳态自 TTC = 4.0 s 开始',
    taebRule: '完全避撞 Vimpact = 0 为 Green',
    endConditions: ['V_VUT = 0 km/h', 'VUT 与 EBT 接触', 'EBT 已离开 VUT 路径'],
    sopNotes: ['开启转向灯（T_steer 前 1.0 ± 0.5 s）；EBT 路径距中心虚线：CBTAfo 2.75 m，CBTAno 5.00 m'],
    tolerances: TOL_2026_VRU,
    applicableRobustness: ['DRV', 'SPD', 'POS', 'TYP', 'APP', 'AWC', 'NGT', 'SUN', 'CLT'],
    colAxisLabel: '撞击位置 (Impact Location)',
    rowAxisLabel: 'VUT 转弯工况',
    colHeaders: il5,
    rowHeaders: cptaTurnRows.map((r) => r.label),
  });
  for (const r of cptaTurnRows) {
    for (const il of il5) {
      if (r.turn === 'Nearside' && (il === '10%' || il === '90%')) continue; // N/A
      const isStd = il === '50%' && r.v !== 25;
      addCase({
        scenarioCode: 'CBTAfono',
        rowLabel: r.label,
        colLabel: il,
        vutSpeed: r.v,
        targetSpeed: 15,
        impactLocation: il,
        rangeType: isStd ? 'Standard' : 'Extended',
        funcType: 'AEB',
        light: 'Day',
        turnDir: r.turn,
        targetDir: 'Opposite',
        isCornerCase: false,
        summaryZh: `CBTAfono AEB：${r.label} vs 对向骑行者 15 km/h，撞击位置 ${il}（${isStd ? 'Standard' : 'Extended'}）`,
      });
    }
  }

  // 19–24. Pedestrian Crossing (CPNA day/night, CPFA day/night, CPNCO day/night)
  const vut10to60 = [10, 20, 30, 40, 50, 60];
  for (const cfg of [
    { code: 'CPNAday', light: 'Day', tSpeed: 5, tType: 'EPTa', cols: il5, stdCols: ['25%', '50%', '75%'], zh: 'CPNAday 近端步行横穿成人（白天）', fig: 'v12/fig_3_22.png', rob: ['DRV','SPD','POS','HDG','TYP','APP','AWC','SUN','HLG','CLT'], score: { standard: 0.5, extended: 0.0625, robustness: 0.0625, total: 0.625 }, note: '前置要求：CPNA-75 昼夜自 10 km/h 起均须有响应（警告或制动）' },
    { code: 'CPNAnight', light: 'Night', tSpeed: 5, tType: 'EPTa', cols: il5, stdCols: ['25%', '50%', '75%'], zh: 'CPNAnight 近端步行横穿成人（夜间）', fig: 'v12/fig_3_22.png', rob: ['DRV','SPD','POS','HDG','TYP','APP','AWC','SUN','HLG','CLT'], score: { standard: 0.5, extended: 0.0625, robustness: 0.0625, total: 0.625 }, note: '夜间开启近光灯，照明满足技术公告 CA 101' },
    { code: 'CPFAday', light: 'Day', tSpeed: 8, tType: 'EPTa', cols: il5, stdCols: ['50%'], zh: 'CPFAday 远端跑行横穿成人（白天）', fig: 'v12/fig_3_23.png', rob: ['DRV','SPD','POS','HDG','TYP','APP','AWC','SUN','HLG','CLT'], score: { standard: 0.5, extended: 0.0625, robustness: 0.0625, total: 0.625 }, note: '假人从远端以 8 km/h 跑行横穿' },
    { code: 'CPFAnight', light: 'Night', tSpeed: 8, tType: 'EPTa', cols: il5, stdCols: ['50%'], zh: 'CPFAnight 远端跑行横穿成人（夜间）', fig: 'v12/fig_3_23.png', rob: ['DRV','SPD','POS','HDG','TYP','APP','AWC','SUN','HLG','CLT'], score: { standard: 0.5, extended: 0.0625, robustness: 0.0625, total: 0.625 }, note: '夜间开启近光灯，照明满足 CA 101' },
    { code: 'CPNCOday', light: 'Day', tSpeed: 5, tType: 'EPTc', cols: ['25%', '50%', '75%'], stdCols: ['50%'], zh: 'CPNCOday 近端遮挡跑出儿童（白天）', fig: 'v12/fig_3_24.png', rob: ['DRV','SPD','POS','HDG','TYP','APP','AWC','SUN','HLG','OBS'], score: { standard: 1.0, extended: 0.125, robustness: 0.125, total: 1.25 }, note: '近端停放深色遮挡车：小型轿车最靠近行人路径，大型 SUV 停在其后方（尺寸见附录 B）' },
    { code: 'CPNCOnight', light: 'Night', tSpeed: 5, tType: 'EPTc', cols: ['25%', '50%', '75%'], stdCols: ['50%'], zh: 'CPNCOnight 近端遮挡跑出儿童（夜间）', fig: 'v12/fig_3_24.png', rob: ['DRV','SPD','POS','HDG','TYP','APP','AWC','SUN','HLG','OBS'], score: { standard: 1.0, extended: 0.125, robustness: 0.125, total: 1.25 }, note: '夜间开启近光灯（CA 101）+ 双遮挡车（前小后大）' },
  ]) {
    scenarios.push({
      code: cfg.code,
      group: 'Pedestrian & Cyclist - 横穿 (Crossing)',
      titleZh: cfg.zh,
      titleEn: cfg.code,
      targetType: cfg.tType,
      kpiType: 'Vrel_impact',
      scoreInfo: cfg.score,
      diagramAsset: cfg.fig,
      t0Rule: 'VUT T0 = TTC 4.0 s；目标物在加速结束后 0.5 s 进入稳态',
      taebRule: '滤波后加速度首次 < -3 m/s²，回溯至首次越过 -1 m/s² 时刻',
      endConditions: ['V_VUT = 0 km/h', 'VUT 与假人接触', '假人已离开 VUT 路径'],
      sopNotes: [cfg.note, '横穿场景计算 Vrel_impact 时目标物纵向速度分量取 0 km/h'],
      tolerances: TOL_2026_VRU,
      applicableRobustness: cfg.rob,
      colAxisLabel: '撞击位置 (Impact Location)',
      rowAxisLabel: 'VUT 车速',
      colHeaders: cfg.cols,
      rowHeaders: vut10to60.map((v) => `${v} km/h`),
    });
    for (const v of vut10to60) {
      for (const il of cfg.cols) {
        const isStd = cfg.stdCols.includes(il);
        addCase({
          scenarioCode: cfg.code,
          rowLabel: `${v} km/h`,
          colLabel: il,
          vutSpeed: v,
          targetSpeed: cfg.tSpeed,
          impactLocation: il,
          rangeType: isStd ? 'Standard' : 'Extended',
          funcType: 'AEB',
          light: cfg.light,
          isCornerCase: false,
          summaryZh: `${cfg.code} AEB：VUT ${v} vs 行人 ${cfg.tSpeed} km/h，撞击位置 ${il}（${isStd ? 'Standard' : 'Extended'}）`,
        });
      }
    }
  }

  // 25–27. Cyclist Crossing (CBNA, CBNAO, CBFA)
  for (const cfg of [
    { code: 'CBNA', tSpeed: 15, stdCols: ['50%'], zh: 'CBNA 近端横穿骑行者（15 km/h）', fig: 'v12/fig_3_25.png', rob: ['DRV','SPD','POS','HDG','TYP','APP','AWC','NGT','SUN','CLT'], score: { standard: 1.0, extended: 0.125, robustness: 0.125, total: 1.25 }, note: '图中两辆停放车之间间隙为 [0.1 ~ 0.3] m' },
    { code: 'CBNAO', tSpeed: 10, stdCols: ['50%'], zh: 'CBNAO 近端遮挡横穿骑行者（10 km/h）', fig: 'v12/fig_3_26.png', rob: ['DRV','SPD','POS','HDG','TYP','APP','AWC','NGT','SUN','OBS'], score: { standard: 2.0, extended: 0.25, robustness: 0.25, total: 2.5 }, note: '近端双车遮挡（前小后大，两车间隙 [0.1 ~ 0.3] m），骑行者 10 km/h' },
    { code: 'CBFA', tSpeed: 20, stdCols: ['25%', '50%'], zh: 'CBFA 远端横穿骑行者（20 km/h）', fig: 'v12/fig_3_27.png', rob: ['DRV','SPD','POS','HDG','TYP','APP','AWC','NGT','SUN','CLT'], score: { standard: 1.0, extended: 0.125, robustness: 0.125, total: 1.25 }, note: '远端骑行者 20 km/h；注意 25% 与 50% 两列均为 Standard Range' },
  ]) {
    scenarios.push({
      code: cfg.code,
      group: 'Pedestrian & Cyclist - 横穿 (Crossing)',
      titleZh: cfg.zh,
      titleEn: cfg.code,
      targetType: 'EBT',
      kpiType: 'Vrel_impact',
      scoreInfo: cfg.score,
      diagramAsset: cfg.fig,
      t0Rule: 'VUT T0 = TTC 4.0 s；EBT 加速后 0.5 s 进入稳态',
      taebRule: '滤波后加速度首次 < -3 m/s²，回溯至首次越过 -1 m/s² 时刻',
      endConditions: ['V_VUT = 0 km/h', 'VUT 与 EBT 接触', 'EBT 已离开 VUT 路径'],
      sopNotes: [cfg.note, '参考点位于自行车曲柄中轴（crank shaft）'],
      tolerances: TOL_2026_VRU,
      applicableRobustness: cfg.rob,
      colAxisLabel: '撞击位置 (Impact Location)',
      rowAxisLabel: 'VUT 车速',
      colHeaders: il5,
      rowHeaders: vut10to60.map((v) => `${v} km/h`),
    });
    for (const v of vut10to60) {
      for (const il of il5) {
        const isStd = cfg.stdCols.includes(il);
        addCase({
          scenarioCode: cfg.code,
          rowLabel: `${v} km/h`,
          colLabel: il,
          vutSpeed: v,
          targetSpeed: cfg.tSpeed,
          impactLocation: il,
          rangeType: isStd ? 'Standard' : 'Extended',
          funcType: 'AEB',
          light: 'Day',
          isCornerCase: false,
          summaryZh: `${cfg.code} AEB：VUT ${v} vs 骑行者 ${cfg.tSpeed} km/h，撞击位置 ${il}（${isStd ? 'Standard' : 'Extended'}）`,
        });
      }
    }
  }

  return {
    protocolId: '2026FC',
    version: 'v1.2 (July 2026)',
    titleZh: 'Euro NCAP 2026 碰撞规避——前向碰撞协议 v1.2',
    titleEn: 'Euro NCAP Crash Avoidance – Frontal Collisions Protocol v1.2',
    effectiveDate: '2026-01',
    defaultNamingTemplate: '{ProjectTag}_2026FC_{Scenario}_{Func}_V{VUT}_T{Target}_IL{IL}_{Range}_{Light}_R{Run}',
    taebDefinition: '滤波后纵向加速度首次 < -3 m/s² 的点，回溯至首次越过 -1 m/s² 的时刻',
    envLimits: {
      tempMinC: 5,
      tempMaxC: 40,
      windMaxMps: 10,
      dayLuxMin: 2000,
      visibilityMinKm: 1,
      pbcMin: 0.9,
    },
    prepItems: COMMON_PREP_ITEMS,
    robustnessLayers: ROBUSTNESS_LAYERS_2026,
    scenarios,
    cases,
  };
}

function buildV431Protocol() {
  const scenarios = [];
  const cases = [];

  const TOL_431 = [
    { item: '车速', vut: '+1.0 km/h（仅允许偏高）', target: 'GVT ±1.0 km/h（减速段 ±0.5 km/h）' },
    { item: '横向偏差', vut: '0 ± 0.05 m（CCFtap 转弯段 ±0.10 m）', target: 'GVT 0 ± 0.10 m' },
    { item: '相对距离（仅 CCRb）', vut: '12 m 或 40 m ± 0.5 m', target: '1.0 s 内达到 -2 或 -6 m/s²' },
    { item: 'CCFtap 横摆/方向盘角速度', vut: 'Tsteer 前 0 ± 1.0°/s、0 ± 15.0°/s', target: '纵向路径误差 ±0.5 m' },
  ];

  const addCase = (c) => {
    const extra = [
      c.headwayM ? `H${c.headwayM}m` : '',
      c.decelMps2 ? `A${Math.abs(c.decelMps2)}` : '',
    ].filter(Boolean).join('::');
    const caseKey = `C2C431::${c.scenarioCode}::${c.funcType}::V${c.vutSpeed}::T${c.targetSpeed}::IL${c.impactLocation}${extra ? '::' + extra : ''}::STD::D`;
    cases.push({ ...c, protocolId: 'C2C431', rangeType: 'Standard', light: 'Day', caseKey });
  };

  const overlaps = ['-50%', '-75%', '100%', '+75%', '+50%'];

  // 1. CCRs
  const ccrsSpeeds = [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80];
  scenarios.push({
    code: 'CCRs',
    group: '2023–2025 AEB Car-to-Car (v4.3.1)',
    titleZh: 'CCRs 追尾静止前车（v4.3.1）',
    titleEn: 'Car-to-Car Rear Stationary',
    targetType: 'GVT',
    kpiType: 'C2C431_CCR',
    scoreInfo: { total: 1.5 },
    diagramAsset: 'v431/fig_8_1_ccrs.png',
    t0Rule: 'T0 = TTC 4.0 s',
    taebRule: '滤波后加速度最后一次 < -1 m/s² 的点，回溯至首次越过 -0.3 m/s² 时刻',
    endConditions: ['V_VUT = 0 km/h', 'VUT 与 GVT 接触'],
    sopNotes: [
      '每次开测前：30 m 圆周 <10 km/h 顺/逆各绕 1 圈，停稳后将制动踏板踩到底再松开；相邻测试间隔 90 s ~ 10 min',
      '10–50 km/h 为 AEB（满分 1.0），55–80 km/h 为 FCW（机器人延迟 1.2 s 踩出 -4 m/s²，满分 0.5）；100% 重叠率双倍计权',
    ],
    tolerances: TOL_431,
    applicableRobustness: [],
    colAxisLabel: '横向重叠率 (Lateral Overlap)',
    rowAxisLabel: 'VUT 车速 / 功能',
    colHeaders: overlaps,
    rowHeaders: ccrsSpeeds.map((v) => `${v} km/h (${v <= 50 ? 'AEB' : 'FCW'})`),
  });
  for (const v of ccrsSpeeds) {
    const fn = v <= 50 ? 'AEB' : 'FCW';
    for (const ov of overlaps) {
      addCase({
        scenarioCode: 'CCRs',
        rowLabel: `${v} km/h (${fn})`,
        colLabel: ov,
        vutSpeed: v,
        targetSpeed: 0,
        impactLocation: ov,
        funcType: fn,
        isCornerCase: false,
        summaryZh: `v4.3.1 CCRs ${fn}：VUT ${v} km/h，重叠率 ${ov}`,
      });
    }
  }

  // 2. CCRm
  const ccrmSpeeds = [30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80];
  scenarios.push({
    code: 'CCRm',
    group: '2023–2025 AEB Car-to-Car (v4.3.1)',
    titleZh: 'CCRm 追尾慢行前车 20 km/h（v4.3.1）',
    titleEn: 'Car-to-Car Rear Moving',
    targetType: 'GVT',
    kpiType: 'C2C431_CCR',
    scoreInfo: { total: 1.0 },
    diagramAsset: 'v431/fig_8_2_ccrm.png',
    t0Rule: 'T0 = TTC 4.0 s',
    taebRule: '滤波后加速度最后一次 < -1 m/s² 的点，回溯至首次越过 -0.3 m/s² 时刻',
    endConditions: ['V_VUT < V_GVT (20 km/h)', 'VUT 与 GVT 接触'],
    sopNotes: ['GVT 匀速 20 km/h；另需 OEM 提交 130 vs 70 km/h 性能相似证明作为得分前提'],
    tolerances: TOL_431,
    applicableRobustness: [],
    colAxisLabel: '横向重叠率 (Lateral Overlap)',
    rowAxisLabel: 'VUT 车速',
    colHeaders: overlaps,
    rowHeaders: ccrmSpeeds.map((v) => `${v} km/h`),
  });
  for (const v of ccrmSpeeds) {
    for (const ov of overlaps) {
      addCase({
        scenarioCode: 'CCRm',
        rowLabel: `${v} km/h`,
        colLabel: ov,
        vutSpeed: v,
        targetSpeed: 20,
        impactLocation: ov,
        funcType: 'AEB',
        isCornerCase: false,
        summaryZh: `v4.3.1 CCRm AEB：VUT ${v} vs GVT 20 km/h，重叠率 ${ov}`,
      });
    }
  }

  // 3. CCRb
  scenarios.push({
    code: 'CCRb',
    group: '2023–2025 AEB Car-to-Car (v4.3.1)',
    titleZh: 'CCRb 追尾紧急制动前车（v4.3.1）',
    titleEn: 'Car-to-Car Rear Braking',
    targetType: 'GVT',
    kpiType: 'C2C431_CCR',
    scoreInfo: { total: 1.0 },
    diagramAsset: 'v431/fig_8_3_ccrb.png',
    t0Rule: 'T0 = T_GVT_deceleration_start - 1.0 s',
    taebRule: '滤波后加速度最后一次 < -1 m/s² 的点，回溯至首次越过 -0.3 m/s² 时刻',
    endConditions: ['V_VUT = 0 km/h 或 V_VUT < V_GVT', 'VUT 与 GVT 接触'],
    sopNotes: ['固定两车 50/50 km/h，12 m / 40 m × -2 / -6 m/s² 共 4 个必测点'],
    tolerances: TOL_431,
    applicableRobustness: [],
    colAxisLabel: 'GVT 减速度',
    rowAxisLabel: '初始车距',
    colHeaders: ['-2 m/s²', '-6 m/s²'],
    rowHeaders: ['12 m (50/50 km/h)', '40 m (50/50 km/h)'],
  });
  for (const hw of [12, 40]) {
    for (const dec of [-2, -6]) {
      addCase({
        scenarioCode: 'CCRb',
        rowLabel: `${hw} m (50/50 km/h)`,
        colLabel: `${dec} m/s²`,
        vutSpeed: 50,
        targetSpeed: 50,
        impactLocation: '100%',
        headwayM: hw,
        decelMps2: dec,
        funcType: 'AEB',
        isCornerCase: false,
        summaryZh: `v4.3.1 CCRb AEB：50/50 km/h，车距 ${hw} m，减速度 ${dec} m/s²`,
      });
    }
  }

  // 4. CCFtap
  scenarios.push({
    code: 'CCFtap',
    group: '2023–2025 AEB Car-to-Car (v4.3.1)',
    titleZh: 'CCFtap 左转穿越对向车（v4.3.1）',
    titleEn: 'Car-to-Car Front Turn-Across-Path',
    targetType: 'GVT',
    kpiType: 'Vimpact',
    scoreInfo: { total: 1.0 },
    diagramAsset: 'v431/fig_8_4_ccftap.png',
    t0Rule: 'T0 = T_steer - 1.0 s',
    taebRule: '滤波后加速度最后一次 < -1 m/s² 的点，回溯至首次越过 -0.3 m/s² 时刻',
    endConditions: ['V_VUT = 0 km/h（且未驶入 GVT 路径）', '接触', 'GVT 离开路径'],
    sopNotes: ['全部 9 个组合均为必测点；转向灯在 T_steer 前 1.0 ± 0.5 s 开启；纵向路径误差 ±0.5 m'],
    tolerances: TOL_431,
    applicableRobustness: [],
    colAxisLabel: 'GVT 车速',
    rowAxisLabel: 'VUT 转弯车速',
    colHeaders: ['30 km/h', '45 km/h', '60 km/h'],
    rowHeaders: ['10 km/h', '15 km/h', '20 km/h'],
  });
  for (const v of [10, 15, 20]) {
    for (const t of [30, 45, 60]) {
      addCase({
        scenarioCode: 'CCFtap',
        rowLabel: `${v} km/h`,
        colLabel: `${t} km/h`,
        vutSpeed: v,
        targetSpeed: t,
        impactLocation: '50%',
        turnDir: 'Farside',
        funcType: 'AEB',
        isCornerCase: false,
        summaryZh: `v4.3.1 CCFtap AEB：VUT ${v} vs 对向 GVT ${t} km/h`,
      });
    }
  }

  // 5. CCCscp
  const scpGvt = [20, 30, 40, 50, 60];
  const scpRows = [
    { v: 'Stop', fn: 'AEB', label: '起步 Start from Stop (AEB)' },
    { v: 20, fn: 'AEB', label: '20 km/h (AEB)' },
    { v: 30, fn: 'AEB', label: '30 km/h (AEB)' },
    { v: 40, fn: 'AEB', label: '40 km/h (AEB)' },
    { v: 50, fn: 'AEB', label: '50 km/h (AEB)' },
    { v: 60, fn: 'AEB', label: '60 km/h (AEB)' },
    { v: 40, fn: 'FCW', label: '40 km/h (FCW)' },
    { v: 50, fn: 'FCW', label: '50 km/h (FCW)' },
    { v: 60, fn: 'FCW', label: '60 km/h (FCW)' },
  ];
  scenarios.push({
    code: 'CCCscp',
    group: '2023–2025 AEB Car-to-Car (v4.3.1)',
    titleZh: 'CCCscp 路口直行横穿（v4.3.1）',
    titleEn: 'Car-to-Car Crossing Straight Crossing Path',
    targetType: 'GVT',
    kpiType: 'C2C431_SCP',
    scoreInfo: { total: 3.0 },
    diagramAsset: 'v431/fig_8_7_cccscp.png',
    extraDiagrams: ['v431/fig_8_9_scp_stop.png'],
    t0Rule: 'TTC = 3.5 s 起满足周边净空及稳态要求；起步场景距 GVT 侧边 2.9 m 按附录 C 油门曲线触发',
    taebRule: '滤波后加速度最后一次 < -1 m/s² 的点，回溯至首次越过 -0.3 m/s² 时刻',
    endConditions: ['V_VUT = 0 km/h', '接触', 'GVT 离开路径'],
    sopNotes: ['无遮挡物，撞击点在 GVT 侧面 25% 车长处；若 AEB 已避撞，对应 FCW 自动拿分无需重复测'],
    tolerances: TOL_431,
    applicableRobustness: [],
    colAxisLabel: 'GVT 车速',
    rowAxisLabel: 'VUT 车速 / 功能',
    colHeaders: scpGvt.map((t) => `${t} km/h`),
    rowHeaders: scpRows.map((r) => r.label),
  });
  for (const r of scpRows) {
    for (const t of scpGvt) {
      addCase({
        scenarioCode: 'CCCscp',
        rowLabel: r.label,
        colLabel: `${t} km/h`,
        vutSpeed: r.v,
        targetSpeed: t,
        impactLocation: '25%(GVT)',
        funcType: r.fn,
        isCornerCase: false,
        summaryZh: `v4.3.1 CCCscp ${r.fn}：VUT ${r.v} vs 横穿 GVT ${t} km/h`,
      });
    }
  }

  // 6 & 7. CCFhos & CCFhol
  for (const [code, zh, fig, note] of [
    ['CCFhos', 'CCFhos 对向直行偏入（v4.3.1）', 'v431/fig_8_10_ccfhos.png', '双车同路径等速反向直行；提交 OEM Dossier 评审（降速 ≥20 km/h 得 0.25 分），保留抽测权'],
    ['CCFhol', 'CCFhol 对向借道超车（v4.3.1）', 'v431/fig_8_11_ccfhol.png', '含被超车 SOV；换道偏移 3.5 m，结束时 TTC 1.5 s，轨迹坐标见附录 B；Dossier 评审'],
  ]) {
    scenarios.push({
      code,
      group: '2023–2025 AEB Car-to-Car (v4.3.1)',
      titleZh: zh,
      titleEn: code,
      targetType: 'GVT',
      kpiType: 'C2C431_HO',
      scoreInfo: { total: 0.5 },
      diagramAsset: fig,
      t0Rule: 'T0 = TTC 4.0 s',
      taebRule: '滤波后加速度最后一次 < -1 m/s² 的点，回溯至首次越过 -0.3 m/s² 时刻',
      endConditions: ['V_VUT = 0 km/h', '接触'],
      sopNotes: [note],
      tolerances: TOL_431,
      applicableRobustness: [],
      colAxisLabel: '撞击重叠率',
      rowAxisLabel: 'VUT / GVT 车速',
      colHeaders: ['100%'],
      rowHeaders: ['50 / 50 km/h', '70 / 70 km/h'],
    });
    for (const v of [50, 70]) {
      addCase({
        scenarioCode: code,
        rowLabel: `${v} / ${v} km/h`,
        colLabel: '100%',
        vutSpeed: v,
        targetSpeed: v,
        impactLocation: '100%',
        funcType: 'AEB',
        isCornerCase: true,
        summaryZh: `v4.3.1 ${code} AEB：${v}/${v} km/h（Dossier / 抽测）`,
      });
    }
  }

  return {
    protocolId: 'C2C431',
    version: 'v4.3.1 (February 2024)',
    titleZh: 'Euro NCAP 2023–2025 车对车 AEB 测试协议 v4.3.1',
    titleEn: 'Euro NCAP Test Protocol – AEB Car-to-Car systems v4.3.1',
    effectiveDate: '2023-01',
    defaultNamingTemplate: '{ProjectTag}_C2C431_{Scenario}_{Func}_V{VUT}_T{Target}_IL{IL}_STD_D_R{Run}',
    taebDefinition: '滤波后纵向加速度最后一次 < -1 m/s² 的点，回溯至首次越过 -0.3 m/s² 的时刻',
    envLimits: {
      tempMinC: 5,
      tempMaxC: 40,
      windMaxMps: 10,
      dayLuxMin: 2000,
      visibilityMinKm: 1,
      pbcMin: 0.9,
    },
    prepItems: COMMON_PREP_ITEMS,
    robustnessLayers: [],
    scenarios,
    cases,
  };
}

const p2026 = build2026Protocol();
const p431 = buildV431Protocol();

fs.writeFileSync(path.join(PROTO_DIR, 'euroncap_2026_fc_v1_2.json'), JSON.stringify(p2026, null, 2), 'utf8');
fs.writeFileSync(path.join(PROTO_DIR, 'euroncap_2023_c2c_v4_3_1.json'), JSON.stringify(p431, null, 2), 'utf8');

console.log(`Generated 2026FC: ${p2026.scenarios.length} scenarios, ${p2026.cases.length} grid cases`);
console.log(`Generated C2C431: ${p431.scenarios.length} scenarios, ${p431.cases.length} grid cases`);
