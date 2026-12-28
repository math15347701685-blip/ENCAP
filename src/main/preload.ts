import { contextBridge, ipcRenderer } from 'electron';
import type { EncapBridgeApi } from '../shared/ipc';
import type { ProjectSnapshot } from '../shared/types';

const api: EncapBridgeApi = {
  listProtocols: () => ipcRenderer.invoke('encap:listProtocols'),
  getRecentProjects: () => ipcRenderer.invoke('encap:getRecentProjects'),
  pickDirectory: (title) => ipcRenderer.invoke('encap:pickDirectory', title),
  pickFile: (filters) => ipcRenderer.invoke('encap:pickFile', filters),
  saveFileDialog: (defaultName, filters) => ipcRenderer.invoke('encap:saveFileDialog', defaultName, filters),

  createProject: (input) => ipcRenderer.invoke('encap:createProject', input),
  openProject: (dataRootDir) => ipcRenderer.invoke('encap:openProject', dataRootDir),
  getSnapshot: () => ipcRenderer.invoke('encap:getSnapshot'),
  updateProjectConfig: (patch) => ipcRenderer.invoke('encap:updateProjectConfig', patch),
  rescanFolder: () => ipcRenderer.invoke('encap:rescanFolder'),

  updateRun: (input) => ipcRenderer.invoke('encap:updateRun', input),
  createManualRun: (caseKey, status, note) => ipcRenderer.invoke('encap:createManualRun', caseKey, status, note),
  deleteRun: (runId) => ipcRenderer.invoke('encap:deleteRun', runId),

  claimFile: (input) => ipcRenderer.invoke('encap:claimFile', input),
  revertArchiveOp: (opId) => ipcRenderer.invoke('encap:revertArchiveOp', opId),

  updatePrep: (prep) => ipcRenderer.invoke('encap:updatePrep', prep),
  uploadPrepPhoto: (itemId, sourceFilePath) => ipcRenderer.invoke('encap:uploadPrepPhoto', itemId, sourceFilePath),
  addEnvLog: (entry) => ipcRenderer.invoke('encap:addEnvLog', entry),
  deleteEnvLog: (id) => ipcRenderer.invoke('encap:deleteEnvLog', id),

  exportTaskPack: (destFilePath) => ipcRenderer.invoke('encap:exportTaskPack', destFilePath),
  importTaskPack: (taskPackPath, dataRootDir) => ipcRenderer.invoke('encap:importTaskPack', taskPackPath, dataRootDir),
  exportExcelReport: () => ipcRenderer.invoke('encap:exportExcelReport'),

  openPathInExplorer: (absPath) => ipcRenderer.invoke('encap:openPathInExplorer', absPath),
  openFileDefault: (absPath) => ipcRenderer.invoke('encap:openFileDefault', absPath),
  resolveProtocolAssetUrl: (relAsset) => ipcRenderer.invoke('encap:resolveProtocolAssetUrl', relAsset),
  resolveProjectPhotoUrl: (relPhoto) => ipcRenderer.invoke('encap:resolveProjectPhotoUrl', relPhoto),

  onSnapshotUpdated: (cb) => {
    const listener = (_evt: unknown, snap: ProjectSnapshot) => cb(snap);
    ipcRenderer.on('encap:snapshotUpdated', listener);
    return () => {
      ipcRenderer.removeListener('encap:snapshotUpdated', listener);
    };
  },
};

contextBridge.exposeInMainWorld('encapApi', api);
