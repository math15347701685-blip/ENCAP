import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { ClaimFileInput } from '../shared/ipc';
import { buildBaseFilename, normalizeRunNo, suggestNextRunNo } from '../shared/naming';
import type { ProjectStore } from './projectStore';

export class ArchiveManager {
  constructor(private readonly store: ProjectStore) {}

  claimFile(input: ClaimFileInput): void {
    const cfg = this.store.getConfig();
    if (!cfg) throw new Error('尚未打开项目');
    const proto = this.store.getProtocol(cfg.protocolId);
    const tc = proto.cases.find((c) => c.caseKey === input.caseKey);
    if (!tc) throw new Error(`未找到用例: ${input.caseKey}`);

    const srcAbs = path.join(cfg.dataRootDir, input.relPath);
    if (!fs.existsSync(srcAbs)) {
      throw new Error(`找不到待认领文件: ${srcAbs}`);
    }
    const stat = fs.statSync(srcAbs);
    const ext = path.extname(srcAbs).toLowerCase();

    const existingNos = this.store
      .getRuns()
      .filter((r) => r.caseKey === tc.caseKey && (r.robustnessCode || '') === (input.robustnessCode || ''))
      .map((r) => r.runNo);
    const runNo = input.runNo ? normalizeRunNo(input.runNo) : suggestNextRunNo(existingNos);
    const baseName = buildBaseFilename({
      projectTag: cfg.projectTag,
      testCase: tc,
      runNo,
      robustnessCode: input.robustnessCode,
    });

    if (input.copyAndRename) {
      // Copy & rename into _archived/<Scenario>/<baseName>/<baseName><ext> while keeping original file untouched!
      const archDirRel = path.posix.join('_archived', tc.scenarioCode, baseName);
      const archDirAbs = path.join(cfg.dataRootDir, archDirRel);
      fs.mkdirSync(archDirAbs, { recursive: true });

      let candidateName = `${baseName}${ext}`;
      let counter = 1;
      while (fs.existsSync(path.join(archDirAbs, candidateName))) {
        candidateName = `${baseName}_f${counter}${ext}`;
        counter++;
      }
      const destAbs = path.join(archDirAbs, candidateName);
      fs.copyFileSync(srcAbs, destAbs);
      const destStat = fs.statSync(destAbs);
      const destRel = path.posix.join(archDirRel, candidateName);

      const run = this.store.upsertMatchedFile({
        caseKey: tc.caseKey,
        runNo,
        baseName,
        robustnessCode: input.robustnessCode,
        relPath: destRel,
        absPath: destAbs,
        fileName: candidateName,
        ext,
        sizeBytes: destStat.size,
        mtimeMs: destStat.mtimeMs,
        source: 'archived_copy',
      });

      this.store.addArchiveOp({
        opId: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        caseKey: tc.caseKey,
        runId: run.runId,
        srcRelPath: input.relPath.replace(/\\/g, '/'),
        destRelPath: destRel,
        sizeBytes: destStat.size,
        reverted: false,
      });
    } else {
      // Safe index mode: zero modification to original file!
      this.store.upsertMatchedFile({
        caseKey: tc.caseKey,
        runNo,
        baseName,
        robustnessCode: input.robustnessCode,
        relPath: input.relPath.replace(/\\/g, '/'),
        absPath: srcAbs,
        fileName: path.basename(srcAbs),
        ext,
        sizeBytes: stat.size,
        mtimeMs: stat.mtimeMs,
        source: 'claimed',
      });
    }

    this.store.persistRuns();
  }

  revertArchiveOp(opId: string): void {
    const cfg = this.store.getConfig();
    if (!cfg) throw new Error('尚未打开项目');
    const op = this.store.getArchiveOps().find((o) => o.opId === opId);
    if (!op) throw new Error(`未找到归档记录: ${opId}`);
    if (op.reverted) return;

    const destAbs = path.join(cfg.dataRootDir, op.destRelPath);
    if (fs.existsSync(destAbs)) {
      fs.unlinkSync(destAbs);
    }

    // Remove archived copy from its Run; if Run becomes empty, remove Run
    const runs = this.store.getRuns();
    const run = runs.find((r) => r.runId === op.runId);
    if (run) {
      run.files = run.files.filter((f) => f.relPath.replace(/\\/g, '/') !== op.destRelPath.replace(/\\/g, '/'));
      if (run.files.length === 0) {
        const idx = runs.indexOf(run);
        if (idx >= 0) runs.splice(idx, 1);
      }
    }

    op.reverted = true;
    op.revertedAt = new Date().toISOString();
    this.store.persistArchiveOps();
    this.store.persistRuns();
  }
}
