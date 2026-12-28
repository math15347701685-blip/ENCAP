export type ProtocolId = '2026FC' | 'C2C431' | string;

export type RangeType = 'Standard' | 'Extended';
export type FunctionType = 'AEB' | 'FCW' | 'AEB/FCW';
export type LightCondition = 'Day' | 'Night';
export type RunStatus = 'valid' | 'invalid' | 'retest' | 'skipped';
export type ColourBand = 'Green' | 'Yellow' | 'Orange' | 'Brown' | 'Red';
export type ArchivePolicy = 'safe_index' | 'copy_rename';
export type KpiType = 'Vrel_impact' | 'Vreduction' | 'Vimpact' | 'FCW_TTC' | 'C2C431_CCR' | 'C2C431_SCP' | 'C2C431_HO';

export interface ToleranceRow {
  item: string;
  vut: string;
  target: string;
  remark?: string;
}

export interface PrepCheckItemDef {
  id: string;
  category: string;
  title: string;
  requirement: string;
  hasNumeric?: boolean;
  unit?: string;
}

export interface RobustnessLayerDef {
  code: string;
  category: 'VUT' | 'Target' | 'Perception';
  name: string;
  description: string;
  method: 'Verification' | 'FieldData';
}

export interface ScenarioDef {
  code: string;
  group: string;
  titleZh: string;
  titleEn: string;
  targetType: 'GVT' | 'EPTa' | 'EPTc' | 'EBT' | 'EMT';
  kpiType: KpiType;
  scoreInfo?: {
    standard?: number;
    extended?: number;
    robustness?: number;
    total: number;
  };
  diagramAsset: string;
  extraDiagrams?: string[];
  t0Rule: string;
  taebRule: string;
  endConditions: string[];
  sopNotes: string[];
  tolerances: ToleranceRow[];
  applicableRobustness: string[]; // robustness layer codes
  colAxisLabel: string;
  rowAxisLabel: string;
  colHeaders: string[];
  rowHeaders: string[];
}

export interface TestCaseDef {
  caseKey: string; // e.g. 2026FC::CCRs::V50::T0::IL50::STD::D
  protocolId: ProtocolId;
  scenarioCode: string;
  rowLabel: string;
  colLabel: string;
  vutSpeed: number | string; // number or 'Stop'
  targetSpeed: number;
  impactLocation: string; // e.g. '50%', '-50%', '100%', '75%(side)'
  rangeType: RangeType;
  funcType: FunctionType;
  light: LightCondition;
  isCornerCase: boolean;
  turnDir?: 'Farside' | 'Nearside';
  targetDir?: 'Same' | 'Opposite' | 'Nearside' | 'Farside' | 'Forward' | 'Stationary';
  headwayM?: number;
  headwaySec?: number;
  decelMps2?: number;
  summaryZh: string;
}

export interface ProtocolDef {
  protocolId: ProtocolId;
  version: string;
  titleZh: string;
  titleEn: string;
  effectiveDate: string;
  defaultNamingTemplate: string;
  taebDefinition: string;
  envLimits: {
    tempMinC: number;
    tempMaxC: number;
    windMaxMps: number;
    dayLuxMin: number;
    visibilityMinKm: number;
    pbcMin: number;
  };
  prepItems: PrepCheckItemDef[];
  robustnessLayers: RobustnessLayerDef[];
  scenarios: ScenarioDef[];
  cases: TestCaseDef[];
}

export interface ProjectConfig {
  projectId: string;
  projectName: string;
  projectTag: string; // short ASCII slug used in filenames, e.g. Demo26
  vehicleModel: string;
  softwareVersion: string;
  testDate: string;
  vendorTeam: string;
  protocolId: ProtocolId;
  dataRootDir: string;
  selectedCaseKeys: string[]; // outsourced scope
  watchedExtensions: string[];
  archivePolicy: ArchivePolicy;
  envIntervalMinutes: number;
  createdAt: string;
  updatedAt: string;
}

export interface RunFileEntry {
  relPath: string;
  absPath: string;
  fileName: string;
  ext: string;
  sizeBytes: number;
  mtimeMs: number;
  source: 'auto_matched' | 'claimed' | 'archived_copy';
  missing?: boolean;
}

export interface RunMetrics {
  vImpact?: number;
  vRelImpact?: number;
  vReduction?: number;
  fcwTtc?: number;
  taebSec?: number;
  notes?: string;
}

export interface RunRecord {
  runId: string;
  caseKey: string;
  runNo: string; // R01, R02...
  baseName: string;
  robustnessCode?: string;
  status: RunStatus;
  invalidReason?: string;
  files: RunFileEntry[];
  metrics: RunMetrics;
  computedColour?: ColourBand;
  createdAt: string;
  updatedAt: string;
}

export interface UnclaimedFileEntry {
  relPath: string;
  absPath: string;
  fileName: string;
  ext: string;
  sizeBytes: number;
  mtimeMs: number;
}

export interface PrepItemState {
  checked: boolean;
  numericValue?: string;
  note?: string;
  photoRelPaths: string[];
  updatedAt?: string;
}

export interface VehicleMassMeasurement {
  unladenFrontKg?: number;
  unladenRearKg?: number;
  testedFrontKg?: number;
  testedRearKg?: number;
  driverPlusEquipKg?: number;
  fuelPct?: number;
  coldTyrePressureFrontBar?: number;
  coldTyrePressureRearBar?: number;
}

export interface PrepState {
  items: Record<string, PrepItemState>;
  mass: VehicleMassMeasurement;
}

export interface EnvLogEntry {
  id: string;
  recordedAt: string;
  ambientTempC: number;
  trackTempC: number;
  windSpeedMps: number;
  windDirection: string;
  illuminationLux: number;
  isNightMode: boolean;
  noPrecipitation: boolean;
  visibilityOk: boolean;
  passed: boolean;
  issues: string[];
  note?: string;
}

export interface ArchiveOpRecord {
  opId: string;
  createdAt: string;
  caseKey: string;
  runId: string;
  srcRelPath: string;
  destRelPath: string;
  sizeBytes: number;
  reverted: boolean;
  revertedAt?: string;
}

export interface TaskPackPayload {
  format: 'encap-task-pack-v1';
  exportedAt: string;
  projectTag: string;
  projectName: string;
  vehicleModel: string;
  softwareVersion: string;
  testDate: string;
  vendorTeam: string;
  protocolId: ProtocolId;
  selectedCaseKeys: string[];
  watchedExtensions: string[];
}

export interface ProjectSnapshot {
  config: ProjectConfig;
  runs: RunRecord[];
  unclaimed: UnclaimedFileEntry[];
  prep: PrepState;
  envLogs: EnvLogEntry[];
  archiveOps: ArchiveOpRecord[];
}
