import fs from 'node:fs';
import path from 'node:path';
import chokidar, { type FSWatcher } from 'chokidar';
import { CaseFilenameIndex } from '../shared/naming';
import type { UnclaimedFileEntry } from '../shared/types';
import { PROJECT_META_DIR, type ProjectStore } from './projectStore';

const IGNORED_TEMP_SUFFIXES = ['.tmp', '.part', '.crdownload', '.download', '.swp'];

export class ProjectFileWatcher {
  private watcher: FSWatcher | null = null;
  private debounceTimer: NodeJS.Timeout | null = null;
  private onChangedCallback?: () => void;

  constructor(private readonly store: ProjectStore) {}

  onChanged(cb: () => void): void {
    this.onChangedCallback = cb;
  }

  async startWatching(): Promise<void> {
    await this.stopWatching();
    const cfg = this.store.getConfig();
    if (!cfg) return;

    this.scanSync();

    this.watcher = chokidar.watch(cfg.dataRootDir, {
      ignored: (targetPath: string) => {
        const norm = targetPath.replace(/\\/g, '/');
        if (norm.includes(`/${PROJECT_META_DIR}`)) return true;
        const base = path.basename(norm);
        if (base.startsWith('.') && base !== '.') return true;
        return IGNORED_TEMP_SUFFIXES.some((s) => base.toLowerCase().endsWith(s));
      },
      ignoreInitial: true,
      persistent: true,
      awaitWriteFinish: {
        stabilityThreshold: 800,
        pollInterval: 150,
      },
    });

    const triggerScan = () => {
      if (this.debounceTimer) clearTimeout(this.debounceTimer);
      this.debounceTimer = setTimeout(() => {
        this.scanSync();
        this.onChangedCallback?.();
      }, 250);
    };

    this.watcher.on('add', triggerScan);
    this.watcher.on('unlink', triggerScan);
    this.watcher.on('change', triggerScan);
  }

  async stopWatching(): Promise<void> {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.watcher) {
      await this.watcher.close();
      this.watcher = null;
    }
  }

  scanSync(): void {
    const cfg = this.store.getConfig();
    if (!cfg) return;
    const proto = this.store.getProtocol(cfg.protocolId);
    const index = new CaseFilenameIndex(proto.cases);
    const allowedExts = new Set(cfg.watchedExtensions.map((e) => e.toLowerCase()));

    // Track already claimed or archived source files so they aren't listed as unclaimed
    const claimedRels = new Set<string>();
    for (const r of this.store.getRuns()) {
      for (const f of r.files) {
        f.absPath = path.join(cfg.dataRootDir, f.relPath);
        f.missing = !fs.existsSync(f.absPath);
        claimedRels.add(f.relPath.replace(/\\/g, '/').toLowerCase());
      }
    }
    for (const op of this.store.getArchiveOps()) {
      if (!op.reverted) {
        claimedRels.add(op.srcRelPath.replace(/\\/g, '/').toLowerCase());
        claimedRels.add(op.destRelPath.replace(/\\/g, '/').toLowerCase());
      }
    }

    const unclaimed: UnclaimedFileEntry[] = [];
    let runsMutated = false;

    const walk = (dirAbs: string) => {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dirAbs, { withFileTypes: true });
      } catch {
        return;
      }
      for (const ent of entries) {
        if (ent.name === PROJECT_META_DIR || ent.name.startsWith('.')) continue;
        const fullAbs = path.join(dirAbs, ent.name);
        if (ent.isDirectory()) {
          walk(fullAbs);
          continue;
        }
        if (!ent.isFile()) continue;
        const lowerName = ent.name.toLowerCase();
        if (IGNORED_TEMP_SUFFIXES.some((s) => lowerName.endsWith(s))) continue;

        const ext = path.extname(ent.name).toLowerCase();
        if (allowedExts.size > 0 && !allowedExts.has(ext)) continue;

        const relPath = path.relative(cfg.dataRootDir, fullAbs).replace(/\\/g, '/');
        const relKey = relPath.toLowerCase();
        if (claimedRels.has(relKey)) continue;

        let stat: fs.Stats;
        try {
          stat = fs.statSync(fullAbs);
        } catch {
          continue;
        }

        const parsed = index.parse(ent.name);
        if (parsed) {
          this.store.upsertMatchedFile({
            caseKey: parsed.caseKey,
            runNo: parsed.runNo,
            baseName: parsed.baseName,
            robustnessCode: parsed.robustnessCode,
            relPath,
            absPath: fullAbs,
            fileName: ent.name,
            ext,
            sizeBytes: stat.size,
            mtimeMs: stat.mtimeMs,
            source: 'auto_matched',
          });
          claimedRels.add(relKey);
          runsMutated = true;
        } else {
          unclaimed.push({
            relPath,
            absPath: fullAbs,
            fileName: ent.name,
            ext,
            sizeBytes: stat.size,
            mtimeMs: stat.mtimeMs,
          });
        }
      }
    };

    walk(cfg.dataRootDir);
    this.store.setUnclaimedFiles(unclaimed);
    if (runsMutated) {
      this.store.persistRuns();
    }
  }
}
