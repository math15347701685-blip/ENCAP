import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it } from 'vitest';
import { buildBaseFilename } from '../src/shared/naming';
import { ProjectStore, PROJECT_META_DIR } from '../src/main/projectStore';
import { ProjectFileWatcher } from '../src/main/fileWatcher';
import { ArchiveManager } from '../src/main/archiveManager';
import { ReportExporter } from '../src/main/reportExporter';

const PROTO_DIR = path.resolve(__dirname, '..', 'protocols');
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore cleanup race on Windows
    }
  }
});

describe('End-to-End ProjectStore, FileWatcher, Safe/Copy Archive, Portability & Excel Export', () => {
  it('auto-matches standard multi-files, handles unclaimed safe_index & copy_rename + revert, relocates portably, and exports 4-sheet Excel + CSV', async () => {
    const userDataDir = makeTempDir('encap-userdata-');
    const dataRootDir = makeTempDir('encap-dataroot-');

    const store = new ProjectStore(PROTO_DIR, userDataDir);
    const watcher = new ProjectFileWatcher(store);
    const archiver = new ArchiveManager(store);
    const exporter = new ReportExporter(store);

    const snap0 = store.createProject({
      projectName: 'ModelY_外包摸底',
      projectTag: 'MY26',
      vehicleModel: 'Model-Y',
      softwareVersion: 'ADAS_v2.3',
      testDate: '2026-12-24',
      vendorTeam: '盐城试验场A组',
      protocolId: '2026FC',
      dataRootDir,
      archivePolicy: 'safe_index',
    });

    const proto = store.getProtocol('2026FC');
    expect(fs.existsSync(path.join(dataRootDir, PROJECT_META_DIR, 'project.json'))).toBe(true);
    expect(snap0.config.selectedCaseKeys.length).toBe(proto.cases.filter((c) => !c.isCornerCase).length);
    const tc1 = proto.cases.find((c) => c.scenarioCode === 'CCRs' && c.vutSpeed === 50 && c.impactLocation === '50%')!;
    const tc2 = proto.cases.find((c) => c.scenarioCode === 'CCRs' && c.vutSpeed === 40 && c.impactLocation === '50%')!;

    // 1. Drop 3 standard-named files for tc1 (R01) in a nested subfolder + 2 messy unclaimed files
    const subDir = path.join(dataRootDir, 'Day1_CCRs');
    fs.mkdirSync(subDir, { recursive: true });
    const base1 = buildBaseFilename({ projectTag: 'MY26', testCase: tc1, runNo: 'R01' });

    fs.writeFileSync(path.join(subDir, `${base1}.mf4`), 'CAN_RAW_DATA');
    fs.writeFileSync(path.join(subDir, `${base1}.csv`), 'TIME,SPEED\n0,50');
    fs.writeFileSync(path.join(subDir, `${base1}_front_cam.mp4`), 'VIDEO_STREAM');

    const messy1 = path.join(subDir, 'driver_run_01.mf4');
    const messy2 = path.join(subDir, 'driver_run_02_unlabeled.mp4');
    fs.writeFileSync(messy1, 'MESSY_DATA_1');
    fs.writeFileSync(messy2, 'MESSY_VIDEO_2');

    watcher.scanSync();
    let snap = store.getSnapshot()!;

    // Verify 3 standard files grouped into a single valid R01 Run for tc1
    expect(snap.runs.length).toBe(1);
    expect(snap.runs[0].caseKey).toBe(tc1.caseKey);
    expect(snap.runs[0].runNo).toBe('R01');
    expect(snap.runs[0].status).toBe('valid');
    expect(snap.runs[0].files.length).toBe(3);

    // Verify 2 messy files are placed in unclaimed queue
    expect(snap.unclaimed.length).toBe(2);

    // 2. Claim messy1 via safe_index (read-only path binding)
    archiver.claimFile({
      relPath: 'Day1_CCRs/driver_run_01.mf4',
      caseKey: tc2.caseKey,
      copyAndRename: false,
    });
    watcher.scanSync();
    snap = store.getSnapshot()!;
    expect(snap.unclaimed.length).toBe(1);
    expect(fs.existsSync(messy1)).toBe(true);

    // 3. Claim messy2 via copy_rename archive -> verify copy created & original untouched -> then revert!
    archiver.claimFile({
      relPath: 'Day1_CCRs/driver_run_02_unlabeled.mp4',
      caseKey: tc2.caseKey,
      runNo: 'R02',
      copyAndRename: true,
    });
    watcher.scanSync();
    snap = store.getSnapshot()!;
    expect(snap.unclaimed.length).toBe(0);
    expect(snap.archiveOps.length).toBe(1);
    const op = snap.archiveOps[0];
    expect(op.reverted).toBe(false);
    expect(fs.existsSync(messy2)).toBe(true);
    expect(fs.existsSync(path.join(dataRootDir, op.destRelPath))).toBe(true);

    // Revert the archive operation
    archiver.revertArchiveOp(op.opId);
    watcher.scanSync();
    snap = store.getSnapshot()!;
    expect(snap.archiveOps[0].reverted).toBe(true);
    expect(fs.existsSync(path.join(dataRootDir, op.destRelPath))).toBe(false);
    expect(fs.existsSync(messy2)).toBe(true);
    expect(snap.unclaimed.length).toBe(1);
    expect(snap.unclaimed[0].fileName).toBe('driver_run_02_unlabeled.mp4');

    // 4. Add KPI metrics, prep state, and environment log
    store.updateRun({
      runId: snap.runs[0].runId,
      metrics: { vImpact: 0, vRelImpact: 0, notes: '稳态刹停避撞' },
    });
    store.updatePrep({
      items: { [proto.prepItems[0].id]: { checked: true, photoRelPaths: [] } },
      mass: {
        fuelPct: 96,
        unladenFrontKg: 1050,
        unladenRearKg: 950,
        driverPlusEquipKg: 140,
        testedFrontKg: 1160,
        testedRearKg: 1040,
      },
    });
    store.addEnvLog({
      recordedAt: new Date().toISOString(),
      ambientTempC: 24,
      trackTempC: 31,
      windSpeedMps: 2.1,
      windDirection: 'E',
      illuminationLux: 22000,
      isNightMode: false,
      noPrecipitation: true,
      visibilityOk: true,
      note: '晴朗微风',
    });

    // 5. Export Excel & CSV report and verify contents
    const rep = await exporter.exportAll();
    expect(rep.missingCount).toBe(0);
    expect(fs.existsSync(rep.xlsxPath)).toBe(true);
    expect(fs.existsSync(rep.csvPath)).toBe(true);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(rep.xlsxPath);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      '1_总览统计',
      '2_用例执行汇总',
      '3_全部Run与文件明细',
      '4_测前准备与环境日志',
    ]);

    const csvText = fs.readFileSync(rep.csvPath, 'utf8');
    expect(csvText.startsWith('\uFEFFCaseKey,RunNo')).toBe(true);
    expect(csvText).toContain(`${base1}.mf4`);

    // 6. Test Portable Relocation (copy entire dataRootDir to a new disk folder & openProject)
    const relocatedDir = makeTempDir('encap-relocated-usb-');
    fs.cpSync(dataRootDir, relocatedDir, { recursive: true });

    const store2 = new ProjectStore(PROTO_DIR, userDataDir);
    const relocatedSnap = store2.openProject(relocatedDir);
    expect(relocatedSnap.config.dataRootDir).toBe(relocatedDir);
    expect(relocatedSnap.runs.length).toBe(2);
    expect(relocatedSnap.runs[0].files.every((f) => !f.missing && f.absPath.startsWith(relocatedDir))).toBe(true);

    // 7. Test Task Pack export & import
    const packFile = path.join(userDataDir, 'outsourced.encap-task.json');
    store2.exportTaskPack(packFile);
    const vendorDir = makeTempDir('encap-vendor-');
    const vendorSnap = store2.importTaskPack(packFile, vendorDir);
    expect(vendorSnap.config.projectTag).toBe('MY26');
    expect(vendorSnap.config.selectedCaseKeys.length).toBe(relocatedSnap.config.selectedCaseKeys.length);
  });
});
