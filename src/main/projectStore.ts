import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  ArchiveOpRecord,
  EnvLogEntry,
  PrepState,
  ProjectConfig,
  ProjectSnapshot,
  ProtocolDef,
  RunMetrics,
  RunRecord,
  RunStatus,
  TaskPackPayload,
  UnclaimedFileEntry,
} from '../shared/types';
import type { CreateProjectInput, UpdateRunInput } from '../shared/ipc';
import { DEFAULT_WATCHED_EXTENSIONS, buildBaseFilename, normalizeRunNo, suggestNextRunNo } from '../shared/naming';
import { evaluateCaseKpi, evaluateEnvLog } from '../shared/kpi';

export const PROJECT_META_DIR = '.encap_project';

function atomicWriteJson(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonOrDefault<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

export class ProjectStore {
  private protocols = new Map<string, ProtocolDef>();
  private protocolsDir: string;
  private recentListPath: string;

  private config: ProjectConfig | null = null;
  private runs: RunRecord[] = [];
  private unclaimed: UnclaimedFileEntry[] = [];
  private prep: PrepState = { items: {}, mass: {} };
  private envLogs: EnvLogEntry[] = [];
  private archiveOps: ArchiveOpRecord[] = [];

  constructor(protocolsDir: string, userDataDir: string) {
    this.protocolsDir = protocolsDir;
    this.recentListPath = path.join(userDataDir, 'recent_projects.json');
    this.loadProtocols();
  }

  private loadProtocols(): void {
    if (!fs.existsSync(this.protocolsDir)) return;
    const files = fs.readdirSync(this.protocolsDir).filter((f) => f.endsWith('.json') && f !== 'schema.json');
    for (const f of files) {
      try {
        const p = JSON.parse(fs.readFileSync(path.join(this.protocolsDir, f), 'utf8')) as ProtocolDef;
        if (p && p.protocolId && Array.isArray(p.cases)) {
          this.protocols.set(p.protocolId, p);
        }
      } catch (err) {
        console.error(`Failed loading protocol ${f}:`, err);
      }
    }
  }

  listProtocols(): ProtocolDef[] {
    return Array.from(this.protocols.values());
  }

  getProtocol(protocolId: string): ProtocolDef {
    const p = this.protocols.get(protocolId);
    if (!p) throw new Error(`未找到协议定义: ${protocolId}`);
    return p;
  }

  getProtocolsDir(): string {
    return this.protocolsDir;
  }

  getMetaDir(rootDir?: string): string {
    const base = rootDir ?? this.config?.dataRootDir;
    if (!base) throw new Error('尚未打开测试项目');
    return path.join(base, PROJECT_META_DIR);
  }

  getRecentProjects(): Array<{ dataRootDir: string; projectName: string; protocolId: string; updatedAt: string }> {
    const list = readJsonOrDefault<Array<{ dataRootDir: string; projectName: string; protocolId: string; updatedAt: string }>>(
      this.recentListPath,
      []
    );
    return list.filter((item) => fs.existsSync(path.join(item.dataRootDir, PROJECT_META_DIR, 'project.json')));
  }

  private recordRecent(cfg: ProjectConfig): void {
    const existing = this.getRecentProjects().filter(
      (x) => path.resolve(x.dataRootDir).toLowerCase() !== path.resolve(cfg.dataRootDir).toLowerCase()
    );
    existing.unshift({
      dataRootDir: cfg.dataRootDir,
      projectName: cfg.projectName,
      protocolId: cfg.protocolId,
      updatedAt: cfg.updatedAt,
    });
    atomicWriteJson(this.recentListPath, existing.slice(0, 15));
  }

  createProject(input: CreateProjectInput): ProjectSnapshot {
    const proto = this.getProtocol(input.protocolId);
    fs.mkdirSync(input.dataRootDir, { recursive: true });
    const metaDir = this.getMetaDir(input.dataRootDir);
    fs.mkdirSync(path.join(metaDir, 'photos'), { recursive: true });
    fs.mkdirSync(path.join(metaDir, 'reports'), { recursive: true });

    const now = new Date().toISOString();
    const defaultCases =
      input.selectedCaseKeys && input.selectedCaseKeys.length > 0
        ? input.selectedCaseKeys
        : proto.cases.filter((c) => !c.isCornerCase).map((c) => c.caseKey);

    this.config = {
      projectId: crypto.randomUUID(),
      projectName: input.projectName.trim() || `${input.vehicleModel || 'ADAS'}_${input.protocolId}`,
      projectTag: input.projectTag.trim() || 'PROJ',
      vehicleModel: input.vehicleModel.trim(),
      softwareVersion: input.softwareVersion.trim(),
      testDate: input.testDate || now.slice(0, 10),
      vendorTeam: input.vendorTeam.trim(),
      protocolId: proto.protocolId,
      dataRootDir: input.dataRootDir,
      selectedCaseKeys: defaultCases,
      watchedExtensions: [...DEFAULT_WATCHED_EXTENSIONS],
      archivePolicy: input.archivePolicy ?? 'safe_index',
      envIntervalMinutes: 30,
      createdAt: now,
      updatedAt: now,
    };
    this.runs = [];
    this.unclaimed = [];
    this.prep = { items: {}, mass: {} };
    this.envLogs = [];
    this.archiveOps = [];

    this.persistAll();
    this.recordRecent(this.config);
    return this.getSnapshot()!;
  }

  openProject(dataRootDir: string): ProjectSnapshot {
    const metaDir = this.getMetaDir(dataRootDir);
    const projFile = path.join(metaDir, 'project.json');
    if (!fs.existsSync(projFile)) {
      throw new Error(`该目录下未找到 ${PROJECT_META_DIR}/project.json，请先新建项目或选择正确的数据根目录`);
    }
    const loadedCfg = JSON.parse(fs.readFileSync(projFile, 'utf8')) as ProjectConfig;
    // Update dataRootDir dynamically so portable USB/copied folder works immediately!
    loadedCfg.dataRootDir = dataRootDir;
    loadedCfg.updatedAt = new Date().toISOString();
    this.getProtocol(loadedCfg.protocolId); // validate protocol exists

    this.config = loadedCfg;
    this.runs = readJsonOrDefault<RunRecord[]>(path.join(metaDir, 'runs.json'), []);
    // Refresh absPath on every file entry so portable moved folders stay valid
    for (const r of this.runs) {
      for (const f of r.files) {
        f.absPath = path.join(dataRootDir, f.relPath);
        f.missing = !fs.existsSync(f.absPath);
      }
    }
    this.unclaimed = [];
    this.prep = readJsonOrDefault<PrepState>(path.join(metaDir, 'prep.json'), { items: {}, mass: {} });
    this.envLogs = readJsonOrDefault<EnvLogEntry[]>(path.join(metaDir, 'env_logs.json'), []);
    this.archiveOps = readJsonOrDefault<ArchiveOpRecord[]>(path.join(metaDir, 'archive_ops.json'), []);

    this.persistConfig();
    this.persistRuns();
    this.recordRecent(this.config);
    return this.getSnapshot()!;
  }

  getConfig(): ProjectConfig | null {
    return this.config;
  }

  getSnapshot(): ProjectSnapshot | null {
    if (!this.config) return null;
    return {
      config: this.config,
      runs: this.runs,
      unclaimed: this.unclaimed,
      prep: this.prep,
      envLogs: this.envLogs,
      archiveOps: this.archiveOps,
    };
  }

  private persistConfig(): void {
    if (!this.config) return;
    this.config.updatedAt = new Date().toISOString();
    atomicWriteJson(path.join(this.getMetaDir(), 'project.json'), this.config);
  }

  persistRuns(): void {
    if (!this.config) return;
    atomicWriteJson(path.join(this.getMetaDir(), 'runs.json'), this.runs);
    this.persistConfig();
  }

  private persistPrep(): void {
    if (!this.config) return;
    atomicWriteJson(path.join(this.getMetaDir(), 'prep.json'), this.prep);
    this.persistConfig();
  }

  private persistEnvLogs(): void {
    if (!this.config) return;
    atomicWriteJson(path.join(this.getMetaDir(), 'env_logs.json'), this.envLogs);
    this.persistConfig();
  }

  persistArchiveOps(): void {
    if (!this.config) return;
    atomicWriteJson(path.join(this.getMetaDir(), 'archive_ops.json'), this.archiveOps);
    this.persistConfig();
  }

  private persistAll(): void {
    this.persistConfig();
    this.persistRuns();
    this.persistPrep();
    this.persistEnvLogs();
    this.persistArchiveOps();
  }

  updateProjectConfig(patch: Partial<ProjectConfig>): ProjectSnapshot {
    if (!this.config) throw new Error('尚未打开项目');
    this.config = {
      ...this.config,
      ...patch,
      projectId: this.config.projectId,
      dataRootDir: this.config.dataRootDir,
      protocolId: this.config.protocolId,
      updatedAt: new Date().toISOString(),
    };
    this.persistConfig();
    this.recordRecent(this.config);
    return this.getSnapshot()!;
  }

  setUnclaimedFiles(entries: UnclaimedFileEntry[]): void {
    this.unclaimed = entries.sort((a, b) => b.mtimeMs - a.mtimeMs);
  }

  getRuns(): RunRecord[] {
    return this.runs;
  }

  getArchiveOps(): ArchiveOpRecord[] {
    return this.archiveOps;
  }

  upsertMatchedFile(params: {
    caseKey: string;
    runNo: string;
    baseName: string;
    robustnessCode?: string;
    relPath: string;
    absPath: string;
    fileName: string;
    ext: string;
    sizeBytes: number;
    mtimeMs: number;
    source: 'auto_matched' | 'claimed' | 'archived_copy';
  }): RunRecord {
    if (!this.config) throw new Error('尚未打开项目');
    const runNo = normalizeRunNo(params.runNo);
    let run = this.runs.find(
      (r) =>
        r.caseKey === params.caseKey &&
        r.runNo.toUpperCase() === runNo.toUpperCase() &&
        (r.robustnessCode || '') === (params.robustnessCode || '')
    );

    const now = new Date().toISOString();
    if (!run) {
      run = {
        runId: crypto.randomUUID(),
        caseKey: params.caseKey,
        runNo,
        baseName: params.baseName,
        robustnessCode: params.robustnessCode,
        status: 'valid',
        files: [],
        metrics: {},
        createdAt: now,
        updatedAt: now,
      };
      this.runs.push(run);
    }

    const existingIdx = run.files.findIndex((f) => f.relPath.replace(/\\/g, '/') === params.relPath.replace(/\\/g, '/'));
    const entry = {
      relPath: params.relPath.replace(/\\/g, '/'),
      absPath: params.absPath,
      fileName: params.fileName,
      ext: params.ext,
      sizeBytes: params.sizeBytes,
      mtimeMs: params.mtimeMs,
      source: params.source,
      missing: false,
    };
    if (existingIdx >= 0) {
      run.files[existingIdx] = entry;
    } else {
      run.files.push(entry);
    }
    run.updatedAt = now;
    return run;
  }

  createManualRun(caseKey: string, status: RunStatus, note?: string): ProjectSnapshot {
    if (!this.config) throw new Error('尚未打开项目');
    const proto = this.getProtocol(this.config.protocolId);
    const tc = proto.cases.find((c) => c.caseKey === caseKey);
    if (!tc) throw new Error(`未找到用例: ${caseKey}`);
    const existingNos = this.runs.filter((r) => r.caseKey === caseKey).map((r) => r.runNo);
    const runNo = suggestNextRunNo(existingNos);
    const now = new Date().toISOString();
    this.runs.push({
      runId: crypto.randomUUID(),
      caseKey,
      runNo,
      baseName: buildBaseFilename({ projectTag: this.config.projectTag, testCase: tc, runNo }),
      status,
      files: [],
      metrics: note ? { notes: note } : {},
      createdAt: now,
      updatedAt: now,
    });
    this.persistRuns();
    return this.getSnapshot()!;
  }

  updateRun(input: UpdateRunInput): ProjectSnapshot {
    if (!this.config) throw new Error('尚未打开项目');
    const run = this.runs.find((r) => r.runId === input.runId);
    if (!run) throw new Error(`未找到 Run: ${input.runId}`);

    if (input.status) run.status = input.status;
    if (input.invalidReason !== undefined) run.invalidReason = input.invalidReason;
    if (input.robustnessCode !== undefined) run.robustnessCode = input.robustnessCode || undefined;
    if (input.metrics) {
      run.metrics = { ...run.metrics, ...input.metrics };
      run.computedColour = this.computeColourForRun(run.caseKey, run.metrics);
    }
    run.updatedAt = new Date().toISOString();
    this.persistRuns();
    return this.getSnapshot()!;
  }

  private computeColourForRun(caseKey: string, metrics: RunMetrics) {
    if (!this.config) return undefined;
    const proto = this.getProtocol(this.config.protocolId);
    const tc = proto.cases.find((c) => c.caseKey === caseKey);
    if (!tc) return undefined;
    const scen = proto.scenarios.find((s) => s.code === tc.scenarioCode);
    if (!scen) return undefined;
    return evaluateCaseKpi(tc, scen.kpiType, metrics).colour;
  }

  deleteRun(runId: string): ProjectSnapshot {
    this.runs = this.runs.filter((r) => r.runId !== runId);
    this.persistRuns();
    return this.getSnapshot()!;
  }

  addArchiveOp(op: ArchiveOpRecord): void {
    this.archiveOps.unshift(op);
    this.persistArchiveOps();
  }

  updatePrep(prep: PrepState): ProjectSnapshot {
    this.prep = prep;
    this.persistPrep();
    return this.getSnapshot()!;
  }

  uploadPrepPhoto(itemId: string, sourceFilePath: string): ProjectSnapshot {
    if (!this.config) throw new Error('尚未打开项目');
    const photosDir = path.join(this.getMetaDir(), 'photos');
    fs.mkdirSync(photosDir, { recursive: true });
    const ext = path.extname(sourceFilePath) || '.jpg';
    const destName = `${itemId}_${Date.now()}${ext}`;
    const destAbs = path.join(photosDir, destName);
    fs.copyFileSync(sourceFilePath, destAbs);
    const relPhoto = `photos/${destName}`;

    const cur = this.prep.items[itemId] ?? { checked: false, photoRelPaths: [] };
    cur.photoRelPaths = [...(cur.photoRelPaths || []), relPhoto];
    cur.updatedAt = new Date().toISOString();
    this.prep.items[itemId] = cur;
    this.persistPrep();
    return this.getSnapshot()!;
  }

  addEnvLog(entry: Omit<EnvLogEntry, 'id' | 'passed' | 'issues'>): ProjectSnapshot {
    if (!this.config) throw new Error('尚未打开项目');
    const proto = this.getProtocol(this.config.protocolId);
    const evalRes = evaluateEnvLog(entry, proto.envLimits);
    const full: EnvLogEntry = {
      ...entry,
      id: crypto.randomUUID(),
      passed: evalRes.passed,
      issues: evalRes.issues,
    };
    this.envLogs.unshift(full);
    this.persistEnvLogs();
    return this.getSnapshot()!;
  }

  deleteEnvLog(id: string): ProjectSnapshot {
    this.envLogs = this.envLogs.filter((e) => e.id !== id);
    this.persistEnvLogs();
    return this.getSnapshot()!;
  }

  exportTaskPack(destFilePath: string): { ok: boolean; path: string } {
    if (!this.config) throw new Error('尚未打开项目');
    const payload: TaskPackPayload = {
      format: 'encap-task-pack-v1',
      exportedAt: new Date().toISOString(),
      projectTag: this.config.projectTag,
      projectName: this.config.projectName,
      vehicleModel: this.config.vehicleModel,
      softwareVersion: this.config.softwareVersion,
      testDate: this.config.testDate,
      vendorTeam: this.config.vendorTeam,
      protocolId: this.config.protocolId,
      selectedCaseKeys: this.config.selectedCaseKeys,
      watchedExtensions: this.config.watchedExtensions,
    };
    atomicWriteJson(destFilePath, payload);
    return { ok: true, path: destFilePath };
  }

  importTaskPack(taskPackPath: string, dataRootDir: string): ProjectSnapshot {
    const raw = JSON.parse(fs.readFileSync(taskPackPath, 'utf8')) as TaskPackPayload;
    if (raw.format !== 'encap-task-pack-v1') {
      throw new Error('无效的任务包文件格式（需为 encap-task-pack-v1）');
    }
    return this.createProject({
      projectName: raw.projectName,
      projectTag: raw.projectTag,
      vehicleModel: raw.vehicleModel,
      softwareVersion: raw.softwareVersion,
      testDate: raw.testDate,
      vendorTeam: raw.vendorTeam,
      protocolId: raw.protocolId,
      dataRootDir,
      selectedCaseKeys: raw.selectedCaseKeys,
    });
  }
}
