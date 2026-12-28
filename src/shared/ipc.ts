import type {
  ArchivePolicy,
  EnvLogEntry,
  PrepState,
  ProjectConfig,
  ProjectSnapshot,
  ProtocolDef,
  RunMetrics,
  RunStatus,
} from './types';

export interface CreateProjectInput {
  projectName: string;
  projectTag: string;
  vehicleModel: string;
  softwareVersion: string;
  testDate: string;
  vendorTeam: string;
  protocolId: string;
  dataRootDir: string;
  selectedCaseKeys?: string[];
  archivePolicy?: ArchivePolicy;
}

export interface ClaimFileInput {
  relPath: string;
  caseKey: string;
  runNo?: string;
  robustnessCode?: string;
  copyAndRename: boolean;
}

export interface UpdateRunInput {
  runId: string;
  status?: RunStatus;
  invalidReason?: string;
  metrics?: RunMetrics;
  robustnessCode?: string;
}

export interface EncapBridgeApi {
  listProtocols(): Promise<ProtocolDef[]>;
  getRecentProjects(): Promise<Array<{ dataRootDir: string; projectName: string; protocolId: string; updatedAt: string }>>;
  pickDirectory(title?: string): Promise<string | null>;
  pickFile(filters?: Array<{ name: string; extensions: string[] }>): Promise<string | null>;
  saveFileDialog(defaultName: string, filters?: Array<{ name: string; extensions: string[] }>): Promise<string | null>;

  createProject(input: CreateProjectInput): Promise<ProjectSnapshot>;
  openProject(dataRootDir: string): Promise<ProjectSnapshot>;
  getSnapshot(): Promise<ProjectSnapshot | null>;
  updateProjectConfig(patch: Partial<ProjectConfig>): Promise<ProjectSnapshot>;
  rescanFolder(): Promise<ProjectSnapshot>;

  updateRun(input: UpdateRunInput): Promise<ProjectSnapshot>;
  createManualRun(caseKey: string, status: RunStatus, note?: string): Promise<ProjectSnapshot>;
  deleteRun(runId: string): Promise<ProjectSnapshot>;

  claimFile(input: ClaimFileInput): Promise<ProjectSnapshot>;
  revertArchiveOp(opId: string): Promise<ProjectSnapshot>;

  updatePrep(prep: PrepState): Promise<ProjectSnapshot>;
  uploadPrepPhoto(itemId: string, sourceFilePath: string): Promise<ProjectSnapshot>;
  addEnvLog(entry: Omit<EnvLogEntry, 'id' | 'passed' | 'issues'>): Promise<ProjectSnapshot>;
  deleteEnvLog(id: string): Promise<ProjectSnapshot>;

  exportTaskPack(destFilePath: string): Promise<{ ok: boolean; path: string }>;
  importTaskPack(taskPackPath: string, dataRootDir: string): Promise<ProjectSnapshot>;
  exportExcelReport(): Promise<{ xlsxPath: string; csvPath: string; missingCount: number }>;

  openPathInExplorer(absPath: string): Promise<void>;
  openFileDefault(absPath: string): Promise<void>;
  resolveProtocolAssetUrl(relAsset: string): Promise<string>;
  resolveProjectPhotoUrl(relPhoto: string): Promise<string>;

  onSnapshotUpdated(cb: (snap: ProjectSnapshot) => void): () => void;
}
