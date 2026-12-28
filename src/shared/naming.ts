import type { ProtocolId, TestCaseDef } from './types';

export const DEFAULT_WATCHED_EXTENSIONS = [
  '.mf4',
  '.mdf',
  '.dat',
  '.csv',
  '.asc',
  '.blf',
  '.mat',
  '.mp4',
  '.avi',
  '.mkv',
  '.nmea',
  '.bin',
  '.drec',
  '.rd',
  '.txt',
  '.json',
  '.xlsx',
];

export function sanitizeSlug(raw: string): string {
  return raw
    .trim()
    .replace(/%/g, '')
    .replace(/\(side\)/gi, 'S')
    .replace(/[^a-zA-Z0-9-]+/g, '')
    .replace(/^-+|-+$/g, '');
}

export function formatImpactLocToken(il: string): string {
  const trimmed = il.trim();
  if (trimmed.startsWith('-')) {
    return 'N' + sanitizeSlug(trimmed.slice(1)); // e.g. -25% -> N25, -50% -> N50
  }
  if (trimmed.startsWith('+')) {
    return 'P' + sanitizeSlug(trimmed.slice(1)); // +75% -> P75
  }
  return sanitizeSlug(trimmed); // 50% -> 50, 75%(side) -> 75S
}

export function buildCaseSlug(tc: TestCaseDef): string {
  const scen = sanitizeSlug(tc.scenarioCode);
  const fn = tc.funcType === 'AEB/FCW' ? 'AEBFCW' : tc.funcType;
  const vToken = typeof tc.vutSpeed === 'number' ? `V${tc.vutSpeed}` : `V${sanitizeSlug(String(tc.vutSpeed))}`;
  const tToken = `T${tc.targetSpeed}`;
  const ilToken = `IL${formatImpactLocToken(tc.impactLocation)}`;
  const extras: string[] = [];
  if (tc.turnDir) {
    extras.push(tc.turnDir === 'Farside' ? 'FS' : 'NS');
  }
  if (typeof tc.headwayM === 'number') {
    extras.push(`H${tc.headwayM}m`);
  }
  if (typeof tc.decelMps2 === 'number') {
    extras.push(`A${Math.abs(tc.decelMps2)}`);
  }
  const rangeShort = tc.rangeType === 'Standard' ? 'STD' : 'EXT';
  const lightShort = tc.light === 'Night' ? 'N' : 'D';

  return [tc.protocolId, scen, fn, vToken, tToken, ilToken, ...extras, rangeShort, lightShort].join('_');
}

export function normalizeRunNo(runNo: string | number): string {
  if (typeof runNo === 'number') {
    return `R${String(Math.max(1, Math.floor(runNo))).padStart(2, '0')}`;
  }
  const m = String(runNo).trim().match(/^R?(\d+)$/i);
  if (!m) return 'R01';
  return `R${m[1].padStart(2, '0')}`;
}

export function suggestNextRunNo(existingRunNos: string[]): string {
  let max = 0;
  for (const r of existingRunNos) {
    const m = r.match(/^R(\d+)$/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > max) max = n;
    }
  }
  return normalizeRunNo(max + 1);
}

export interface BuildFilenameOptions {
  projectTag: string;
  testCase: TestCaseDef;
  runNo: string | number;
  robustnessCode?: string;
}

export function buildBaseFilename(opts: BuildFilenameOptions): string {
  const tag = sanitizeSlug(opts.projectTag) || 'PROJ';
  const slug = buildCaseSlug(opts.testCase);
  const run = normalizeRunNo(opts.runNo);
  const rob = opts.robustnessCode ? `_ROB-${sanitizeSlug(opts.robustnessCode).toUpperCase()}` : '';
  return `${tag}_${slug}${rob}_${run}`;
}

export interface ParsedFilenameResult {
  caseKey: string;
  protocolId: ProtocolId;
  runNo: string;
  robustnessCode?: string;
  baseName: string; // canonical run grouping prefix up through _Rxx
  extraSuffix: string; // e.g. "_front_cam" in "..._R01_front_cam.mp4"
  ext: string;
}

export class CaseFilenameIndex {
  private readonly bySlugLower = new Map<string, TestCaseDef>();

  constructor(cases: TestCaseDef[]) {
    for (const tc of cases) {
      const slug = buildCaseSlug(tc).toLowerCase();
      this.bySlugLower.set(slug, tc);
    }
  }

  getSlug(tc: TestCaseDef): string {
    return buildCaseSlug(tc);
  }

  parse(fileName: string): ParsedFilenameResult | null {
    const lastDot = fileName.lastIndexOf('.');
    if (lastDot <= 0) return null;
    const ext = fileName.slice(lastDot).toLowerCase();
    const stem = fileName.slice(0, lastDot);

    // Locate _R<digits> token (optionally preceded by _ROB-<CODE> and followed by _<deviceSuffix>)
    const re = /^(.*?)(?:_ROB-([A-Za-z0-9-]+))?_(R\d{1,3})(?:_(.+))?$/i;
    const m = stem.match(re);
    if (!m) return null;

    const prefixPart = m[1]; // e.g. "Demo26_2026FC_CCRs_AEB_V50_T0_IL50_STD_D" or without projectTag
    const robCode = m[2] ? m[2].toUpperCase() : undefined;
    const runNo = normalizeRunNo(m[3]);
    const extraSuffix = m[4] ? `_${m[4]}` : '';

    // Try exact match without projectTag or after stripping leading <projectTag>_
    const candidates: string[] = [prefixPart.toLowerCase()];
    const firstUnderscore = prefixPart.indexOf('_');
    if (firstUnderscore > 0) {
      candidates.push(prefixPart.slice(firstUnderscore + 1).toLowerCase());
    }

    for (const cand of candidates) {
      const tc = this.bySlugLower.get(cand);
      if (tc) {
        const robPart = robCode ? `_ROB-${robCode}` : '';
        const baseName = `${prefixPart}${robPart}_${runNo}`;
        return {
          caseKey: tc.caseKey,
          protocolId: tc.protocolId,
          runNo,
          robustnessCode: robCode,
          baseName,
          extraSuffix,
          ext,
        };
      }
    }
    return null;
  }
}
