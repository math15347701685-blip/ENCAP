import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildCaseSlug } from '../src/shared/naming';
import type { ProtocolDef } from '../src/shared/types';

const PROTO_DIR = path.resolve(__dirname, '..', 'protocols');
const ASSETS_DIR = path.join(PROTO_DIR, 'assets');

const ProtocolSchema = z.object({
  protocolId: z.string().min(1),
  version: z.string().min(1),
  titleZh: z.string().min(1),
  titleEn: z.string().min(1),
  effectiveDate: z.string().min(1),
  defaultNamingTemplate: z.string().min(1),
  taebDefinition: z.string().min(1),
  envLimits: z.object({
    tempMinC: z.number(),
    tempMaxC: z.number(),
    windMaxMps: z.number(),
    dayLuxMin: z.number(),
    visibilityMinKm: z.number(),
    pbcMin: z.number(),
  }),
  prepItems: z.array(
    z.object({
      id: z.string().min(1),
      category: z.string().min(1),
      title: z.string().min(1),
      requirement: z.string().min(1),
    })
  ).min(5),
  robustnessLayers: z.array(
    z.object({
      code: z.string().min(1),
      category: z.enum(['VUT', 'Target', 'Perception']),
      name: z.string().min(1),
      description: z.string().min(1),
      method: z.enum(['Verification', 'FieldData']),
    })
  ),
  scenarios: z.array(
    z.object({
      code: z.string().min(1),
      group: z.string().min(1),
      titleZh: z.string().min(1),
      titleEn: z.string().min(1),
      targetType: z.enum(['GVT', 'EPTa', 'EPTc', 'EBT', 'EMT']),
      kpiType: z.string().min(1),
      diagramAsset: z.string().min(1),
      extraDiagrams: z.array(z.string()).optional(),
      t0Rule: z.string().min(1),
      taebRule: z.string().min(1),
      endConditions: z.array(z.string()).min(1),
      sopNotes: z.array(z.string()).min(1),
      tolerances: z.array(
        z.object({
          item: z.string(),
          vut: z.string(),
          target: z.string(),
        })
      ).min(1),
      applicableRobustness: z.array(z.string()),
      colHeaders: z.array(z.string()).min(1),
      rowHeaders: z.array(z.string()).min(1),
    })
  ).min(1),
  cases: z.array(
    z.object({
      caseKey: z.string().min(1),
      protocolId: z.string().min(1),
      scenarioCode: z.string().min(1),
      rowLabel: z.string().min(1),
      colLabel: z.string().min(1),
      vutSpeed: z.union([z.number(), z.string()]),
      targetSpeed: z.number(),
      impactLocation: z.string().min(1),
      rangeType: z.enum(['Standard', 'Extended']),
      funcType: z.enum(['AEB', 'FCW', 'AEB/FCW']),
      light: z.enum(['Day', 'Night']),
      isCornerCase: z.boolean(),
      summaryZh: z.string().min(1),
    })
  ).min(1),
});

describe('Euro NCAP Dual Protocol JSON Definitions & Diagram Assets', () => {
  it('validates 2026 Frontal Collisions v1.2 (27 scenarios, 912 unique cases, all diagrams exist)', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.join(PROTO_DIR, 'euroncap_2026_fc_v1_2.json'), 'utf8')
    ) as ProtocolDef;

    const parsed = ProtocolSchema.parse(raw);
    expect(parsed.protocolId).toBe('2026FC');
    expect(parsed.scenarios.length).toBe(27);
    expect(parsed.cases.length).toBe(912);

    const caseKeys = new Set<string>();
    const slugs = new Set<string>();
    for (const tc of raw.cases) {
      expect(caseKeys.has(tc.caseKey)).toBe(false);
      caseKeys.add(tc.caseKey);

      const slug = buildCaseSlug(tc).toLowerCase();
      expect(slugs.has(slug)).toBe(false);
      slugs.add(slug);
    }

    if (fs.existsSync(ASSETS_DIR)) {
      for (const s of raw.scenarios) {
        for (const rel of [s.diagramAsset, ...(s.extraDiagrams || [])]) {
          expect(fs.existsSync(path.join(ASSETS_DIR, rel))).toBe(true);
        }
      }
    }
  });

  it('validates 2023-2025 AEB C2C v4.3.1 (7 scenarios, 192 unique cases, all diagrams exist)', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.join(PROTO_DIR, 'euroncap_2023_c2c_v4_3_1.json'), 'utf8')
    ) as ProtocolDef;

    const parsed = ProtocolSchema.parse(raw);
    expect(parsed.protocolId).toBe('C2C431');
    expect(parsed.scenarios.length).toBe(7);
    expect(parsed.cases.length).toBe(192);

    const caseKeys = new Set<string>();
    const slugs = new Set<string>();
    for (const tc of raw.cases) {
      expect(caseKeys.has(tc.caseKey)).toBe(false);
      caseKeys.add(tc.caseKey);

      const slug = buildCaseSlug(tc).toLowerCase();
      expect(slugs.has(slug)).toBe(false);
      slugs.add(slug);
    }

    if (fs.existsSync(ASSETS_DIR)) {
      for (const s of raw.scenarios) {
        for (const rel of [s.diagramAsset, ...(s.extraDiagrams || [])]) {
          expect(fs.existsSync(path.join(ASSETS_DIR, rel))).toBe(true);
        }
      }
    }
  });
});
