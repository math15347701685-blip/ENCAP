import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CaseFilenameIndex,
  buildBaseFilename,
  buildCaseSlug,
  normalizeRunNo,
  suggestNextRunNo,
} from '../src/shared/naming';
import type { ProtocolDef } from '../src/shared/types';

const PROTO_DIR = path.resolve(__dirname, '..', 'protocols');

function loadProto(fileName: string): ProtocolDef {
  return JSON.parse(fs.readFileSync(path.join(PROTO_DIR, fileName), 'utf8')) as ProtocolDef;
}

describe('Standardized Filename Generation & Auto-Matching Parser', () => {
  it('round-trips every single case across 2026FC (912 cases) and C2C431 (192 cases)', () => {
    for (const file of ['euroncap_2026_fc_v1_2.json', 'euroncap_2023_c2c_v4_3_1.json']) {
      const proto = loadProto(file);
      const index = new CaseFilenameIndex(proto.cases);

      for (const tc of proto.cases) {
        // With projectTag
        const base = buildBaseFilename({
          projectTag: 'VehicleA',
          testCase: tc,
          runNo: 1,
        });
        const parsed = index.parse(`${base}.mf4`);
        expect(parsed).not.toBeNull();
        expect(parsed!.caseKey).toBe(tc.caseKey);
        expect(parsed!.runNo).toBe('R01');
        expect(parsed!.baseName).toBe(base);
        expect(parsed!.ext).toBe('.mf4');

        // Without projectTag
        const bareSlug = buildCaseSlug(tc);
        const parsedBare = index.parse(`${bareSlug}_R02.csv`);
        expect(parsedBare).not.toBeNull();
        expect(parsedBare!.caseKey).toBe(tc.caseKey);
        expect(parsedBare!.runNo).toBe('R02');
      }
    }
  });

  it('groups multi-device suffixes (_cam.mp4, _rtk.csv) and robustness codes (_ROB-SPD) cleanly', () => {
    const proto = loadProto('euroncap_2026_fc_v1_2.json');
    const index = new CaseFilenameIndex(proto.cases);
    const tc = proto.cases.find((c) => c.scenarioCode === 'CCRs' && c.vutSpeed === 50)!;

    const base = buildBaseFilename({
      projectTag: 'Demo26',
      testCase: tc,
      runNo: 'R03',
      robustnessCode: 'spd',
    });
    expect(base).toContain('_ROB-SPD_R03');

    const p1 = index.parse(`${base}.mf4`);
    const p2 = index.parse(`${base}_front_cam.mp4`);
    const p3 = index.parse(`${base}_can_bus.asc`);

    expect(p1).not.toBeNull();
    expect(p2).not.toBeNull();
    expect(p3).not.toBeNull();

    expect(p1!.caseKey).toBe(tc.caseKey);
    expect(p2!.caseKey).toBe(tc.caseKey);
    expect(p3!.caseKey).toBe(tc.caseKey);

    expect(p1!.baseName).toBe(p2!.baseName);
    expect(p2!.baseName).toBe(p3!.baseName);
    expect(p2!.robustnessCode).toBe('SPD');
    expect(p2!.extraSuffix).toBe('_front_cam');
  });

  it('returns null for arbitrary non-matching filenames and computes next Run numbers properly', () => {
    const proto = loadProto('euroncap_2026_fc_v1_2.json');
    const index = new CaseFilenameIndex(proto.cases);

    expect(index.parse('001_test_run.mf4')).toBeNull();
    expect(index.parse('random_video_R01.mp4')).toBeNull();
    expect(index.parse('no_extension_file')).toBeNull();

    expect(normalizeRunNo(1)).toBe('R01');
    expect(normalizeRunNo('2')).toBe('R02');
    expect(normalizeRunNo('r12')).toBe('R12');
    expect(suggestNextRunNo([])).toBe('R01');
    expect(suggestNextRunNo(['R01', 'R03'])).toBe('R04');
  });
});
