import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { ProjectStore } from './projectStore';
import { ProjectFileWatcher } from './fileWatcher';
import { ArchiveManager } from './archiveManager';
import { ReportExporter } from './reportExporter';

let mainWindow: BrowserWindow | null = null;
let store: ProjectStore;
let watcher: ProjectFileWatcher;
let archiver: ArchiveManager;
let exporter: ReportExporter;

function resolveProtocolsDir(): string {
  const candidates = [
    path.join(process.resourcesPath || '', 'protocols'),
    path.resolve(__dirname, '../../protocols'),
    path.resolve(process.cwd(), 'protocols'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'euroncap_2026_fc_v1_2.json'))) return c;
  }
  return candidates[1];
}

function broadcastSnapshot(): void {
  const snap = store.getSnapshot();
  if (snap && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('encap:snapshotUpdated', snap);
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('encap:listProtocols', () => store.listProtocols());
  ipcMain.handle('encap:getRecentProjects', () => store.getRecentProjects());

  ipcMain.handle('encap:pickDirectory', async (_e, title?: string) => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: title || '选择文件夹',
      properties: ['openDirectory', 'createDirectory'],
    });
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
  });

  ipcMain.handle('encap:pickFile', async (_e, filters?: Array<{ name: string; extensions: string[] }>) => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openFile'],
      filters,
    });
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
  });

  ipcMain.handle(
    'encap:saveFileDialog',
    async (_e, defaultName: string, filters?: Array<{ name: string; extensions: string[] }>) => {
      const res = await dialog.showSaveDialog(mainWindow!, {
        defaultPath: defaultName,
        filters,
      });
      return res.canceled || !res.filePath ? null : res.filePath;
    }
  );

  ipcMain.handle('encap:createProject', async (_e, input) => {
    store.createProject(input);
    await watcher.startWatching();
    return store.getSnapshot()!;
  });

  ipcMain.handle('encap:openProject', async (_e, dataRootDir: string) => {
    store.openProject(dataRootDir);
    await watcher.startWatching();
    return store.getSnapshot()!;
  });

  ipcMain.handle('encap:getSnapshot', () => store.getSnapshot());

  ipcMain.handle('encap:updateProjectConfig', (_e, patch) => {
    const snap = store.updateProjectConfig(patch);
    watcher.scanSync();
    return store.getSnapshot() ?? snap;
  });

  ipcMain.handle('encap:rescanFolder', () => {
    watcher.scanSync();
    return store.getSnapshot()!;
  });

  ipcMain.handle('encap:updateRun', (_e, input) => store.updateRun(input));
  ipcMain.handle('encap:createManualRun', (_e, caseKey, status, note) => store.createManualRun(caseKey, status, note));
  ipcMain.handle('encap:deleteRun', (_e, runId) => {
    store.deleteRun(runId);
    watcher.scanSync();
    return store.getSnapshot()!;
  });

  ipcMain.handle('encap:claimFile', (_e, input) => {
    archiver.claimFile(input);
    watcher.scanSync();
    return store.getSnapshot()!;
  });

  ipcMain.handle('encap:revertArchiveOp', (_e, opId: string) => {
    archiver.revertArchiveOp(opId);
    watcher.scanSync();
    return store.getSnapshot()!;
  });

  ipcMain.handle('encap:updatePrep', (_e, prep) => store.updatePrep(prep));
  ipcMain.handle('encap:uploadPrepPhoto', (_e, itemId: string, sourceFilePath: string) =>
    store.uploadPrepPhoto(itemId, sourceFilePath)
  );
  ipcMain.handle('encap:addEnvLog', (_e, entry) => store.addEnvLog(entry));
  ipcMain.handle('encap:deleteEnvLog', (_e, id: string) => store.deleteEnvLog(id));

  ipcMain.handle('encap:exportTaskPack', (_e, destFilePath: string) => store.exportTaskPack(destFilePath));
  ipcMain.handle('encap:importTaskPack', async (_e, taskPackPath: string, dataRootDir: string) => {
    store.importTaskPack(taskPackPath, dataRootDir);
    await watcher.startWatching();
    return store.getSnapshot()!;
  });

  ipcMain.handle('encap:exportExcelReport', () => exporter.exportAll());

  ipcMain.handle('encap:openPathInExplorer', (_e, absPath: string) => {
    if (fs.existsSync(absPath)) {
      const st = fs.statSync(absPath);
      if (st.isDirectory()) {
        shell.openPath(absPath);
      } else {
        shell.showItemInFolder(absPath);
      }
    }
  });

  ipcMain.handle('encap:openFileDefault', async (_e, absPath: string) => {
    if (fs.existsSync(absPath)) {
      await shell.openPath(absPath);
    }
  });

  ipcMain.handle('encap:resolveProtocolAssetUrl', (_e, relAsset: string) => {
    const abs = path.join(store.getProtocolsDir(), 'assets', relAsset);
    return fs.existsSync(abs) ? pathToFileURL(abs).toString() : '';
  });

  ipcMain.handle('encap:resolveProjectPhotoUrl', (_e, relPhoto: string) => {
    const abs = path.join(store.getMetaDir(), relPhoto);
    return fs.existsSync(abs) ? pathToFileURL(abs).toString() : '';
  });
}

async function createWindow(): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1180,
    minHeight: 720,
    title: 'Euro NCAP 测试执行与数据梳理工作台',
    backgroundColor: '#f1f5f9',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false, // allow local file:// diagram assets in packaged offline app
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    await mainWindow.loadURL(devUrl);
  } else {
    const indexHtml = path.resolve(__dirname, '../../dist-renderer/index.html');
    await mainWindow.loadFile(indexHtml);
  }
}

const isSmokeTest = process.argv.includes('--smoke-test');
const smokeLogPath = process.env.ENCAP_SMOKE_LOG || '';

function logSmoke(msg: string): void {
  if (smokeLogPath) {
    fs.appendFileSync(smokeLogPath, `[${new Date().toISOString()}] ${msg}\n`, 'utf8');
  }
}

if (isSmokeTest) {
  app.disableHardwareAcceleration();
}

app.whenReady().then(async () => {
  try {
    logSmoke(`ready argv=${JSON.stringify(process.argv)}`);
    store = new ProjectStore(resolveProtocolsDir(), app.getPath('userData'));
    logSmoke(`protocols_loaded=${store.listProtocols().length}`);
    watcher = new ProjectFileWatcher(store);
    watcher.onChanged(() => broadcastSnapshot());
    archiver = new ArchiveManager(store);
    exporter = new ReportExporter(store);

    registerIpcHandlers();
    await createWindow();
    logSmoke('window_loaded_ok');

    if (isSmokeTest) {
      setTimeout(async () => {
        logSmoke('smoke_exit_0');
        await watcher.stopWatching();
        app.exit(0);
      }, 1200);
    }
  } catch (err: any) {
    logSmoke(`FATAL: ${err?.stack || err}`);
    if (isSmokeTest) {
      app.exit(1);
    }
  }
});

app.on('window-all-closed', async () => {
  if (watcher) await watcher.stopWatching();
  if (process.platform !== 'darwin') app.quit();
});
