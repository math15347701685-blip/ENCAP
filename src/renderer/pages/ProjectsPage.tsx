import React, { useEffect, useState } from 'react';
import { FolderPlus, FolderOpen, Upload, Download, CheckSquare } from 'lucide-react';
import type { ArchivePolicy, ProjectSnapshot, ProtocolDef } from '../../shared/types';
import { MatrixGrid } from '../components/MatrixGrid';

interface Props {
  protocols: ProtocolDef[];
  snapshot: ProjectSnapshot | null;
  onProjectLoaded: (snap: ProjectSnapshot) => void;
}

export const ProjectsPage: React.FC<Props> = ({ protocols, snapshot, onProjectLoaded }) => {
  const [recent, setRecent] = useState<Array<{ dataRootDir: string; projectName: string; protocolId: string; updatedAt: string }>>([]);
  const [projectName, setProjectName] = useState('某车型_ADAS摸底测试');
  const [projectTag, setProjectTag] = useState('Demo26');
  const [vehicleModel, setVehicleModel] = useState('Model-X');
  const [softwareVersion, setSoftwareVersion] = useState('SW_v1.0.0');
  const [testDate, setTestDate] = useState(new Date().toISOString().slice(0, 10));
  const [vendorTeam, setVendorTeam] = useState('试验场外包测试组');
  const [protocolId, setProtocolId] = useState(protocols[0]?.protocolId || '2026FC');
  const [dataRootDir, setDataRootDir] = useState('');
  const [archivePolicy, setArchivePolicy] = useState<ArchivePolicy>('safe_index');
  const [errorMsg, setErrorMsg] = useState('');
  const [scopeScenario, setScopeScenario] = useState('');

  useEffect(() => {
    window.encapApi.getRecentProjects().then(setRecent).catch(() => {});
  }, [snapshot]);

  const activeProto = protocols.find((p) => p.protocolId === (snapshot?.config.protocolId || protocolId)) || protocols[0];

  useEffect(() => {
    if (activeProto && !scopeScenario) {
      setScopeScenario(activeProto.scenarios[0]?.code || '');
    }
  }, [activeProto, scopeScenario]);

  const handlePickRoot = async () => {
    const dir = await window.encapApi.pickDirectory('选择测试数据保存根目录（项目记录将存于其下 .encap_project/）');
    if (dir) setDataRootDir(dir);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!dataRootDir.trim()) {
      setErrorMsg('请先点击选择“测试数据保存根目录”');
      return;
    }
    try {
      const snap = await window.encapApi.createProject({
        projectName,
        projectTag,
        vehicleModel,
        softwareVersion,
        testDate,
        vendorTeam,
        protocolId,
        dataRootDir,
        archivePolicy,
      });
      onProjectLoaded(snap);
    } catch (err: any) {
      setErrorMsg(err?.message || String(err));
    }
  };

  const handleOpenExisting = async (dir?: string) => {
    setErrorMsg('');
    const target = dir || (await window.encapApi.pickDirectory('打开包含 .encap_project 的测试数据根目录'));
    if (!target) return;
    try {
      const snap = await window.encapApi.openProject(target);
      onProjectLoaded(snap);
    } catch (err: any) {
      setErrorMsg(err?.message || String(err));
    }
  };

  const handleImportTaskPack = async () => {
    setErrorMsg('');
    const packPath = await window.encapApi.pickFile([{ name: 'ENCAP 外包任务包', extensions: ['json'] }]);
    if (!packPath) return;
    const targetDir = await window.encapApi.pickDirectory('选择本机用于存放本次外包测试数据的根目录');
    if (!targetDir) return;
    try {
      const snap = await window.encapApi.importTaskPack(packPath, targetDir);
      onProjectLoaded(snap);
    } catch (err: any) {
      setErrorMsg(err?.message || String(err));
    }
  };

  const handleExportTaskPack = async () => {
    if (!snapshot) return;
    const saveTo = await window.encapApi.saveFileDialog(`${snapshot.config.projectTag}.encap-task.json`, [
      { name: 'ENCAP 外包任务包', extensions: ['json'] },
    ]);
    if (!saveTo) return;
    await window.encapApi.exportTaskPack(saveTo);
    alert(`外包任务包已导出至：\n${saveTo}`);
  };

  // Scope customization on active project
  const toggleScenarioScope = async (scenCode: string, mode: 'all' | 'std_only' | 'none') => {
    if (!snapshot || !activeProto) return;
    const cur = new Set(snapshot.config.selectedCaseKeys);
    for (const c of activeProto.cases.filter((x) => x.scenarioCode === scenCode)) {
      if (mode === 'all' && !c.isCornerCase) cur.add(c.caseKey);
      else if (mode === 'std_only' && c.rangeType === 'Standard' && !c.isCornerCase) cur.add(c.caseKey);
      else cur.delete(c.caseKey);
    }
    const updated = await window.encapApi.updateProjectConfig({ selectedCaseKeys: Array.from(cur) });
    onProjectLoaded(updated);
  };

  const toggleSingleCaseScope = async (caseKey: string) => {
    if (!snapshot) return;
    const cur = new Set(snapshot.config.selectedCaseKeys);
    if (cur.has(caseKey)) cur.delete(caseKey);
    else cur.add(caseKey);
    const updated = await window.encapApi.updateProjectConfig({ selectedCaseKeys: Array.from(cur) });
    onProjectLoaded(updated);
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, maxWidth: 1380, margin: '0 auto' }}>
      {errorMsg && (
        <div style={{ gridColumn: '1 / -1', background: '#fee2e2', border: '1px solid #ef4444', color: '#991b1b', padding: '10px 14px', borderRadius: 8 }}>
          {errorMsg}
        </div>
      )}

      {/* Left: Create new project */}
      <div className="card">
        <h2 className="card-title">
          <span>新建测试项目</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-sm" onClick={() => handleOpenExisting()}>
              <FolderOpen size={14} /> 打开已有项目目录
            </button>
            <button type="button" className="btn btn-sm" onClick={handleImportTaskPack}>
              <Upload size={14} /> 导入外包任务包
            </button>
          </div>
        </h2>

        <form onSubmit={handleCreate}>
          <div className="form-grid">
            <div style={{ gridColumn: '1 / -1' }}>
              <label className="field-label">选用 Euro NCAP 协议版本</label>
              <select className="select" value={protocolId} onChange={(e) => setProtocolId(e.target.value)}>
                {protocols.map((p) => (
                  <option key={p.protocolId} value={p.protocolId}>
                    {p.titleZh} — 共 {p.scenarios.length} 个场景 / {p.cases.length} 个网格用例
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="field-label">项目名称</label>
              <input className="input" value={projectName} onChange={(e) => setProjectName(e.target.value)} required />
            </div>
            <div>
              <label className="field-label">文件名前缀标签 (英文/数字)</label>
              <input className="input" value={projectTag} onChange={(e) => setProjectTag(e.target.value)} placeholder="如 Demo26" required />
            </div>
            <div>
              <label className="field-label">被测车型</label>
              <input className="input" value={vehicleModel} onChange={(e) => setVehicleModel(e.target.value)} />
            </div>
            <div>
              <label className="field-label">ADAS 软件版本</label>
              <input className="input" value={softwareVersion} onChange={(e) => setSoftwareVersion(e.target.value)} />
            </div>
            <div>
              <label className="field-label">测试日期</label>
              <input className="input" type="date" value={testDate} onChange={(e) => setTestDate(e.target.value)} />
            </div>
            <div>
              <label className="field-label">测试执行团队 / 外包商</label>
              <input className="input" value={vendorTeam} onChange={(e) => setVendorTeam(e.target.value)} />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label className="field-label">测试数据保存根目录（所有打勾记录、环境日志与照片均随此目录走）</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input className="input" value={dataRootDir} onChange={(e) => setDataRootDir(e.target.value)} placeholder="点击右侧按钮选择数据盘目录..." />
                <button type="button" className="btn" onClick={handlePickRoot} style={{ flexShrink: 0 }}>
                  <FolderPlus size={15} /> 选择目录
                </button>
              </div>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label className="field-label">默认文件安全策略</label>
              <select className="select" value={archivePolicy} onChange={(e) => setArchivePolicy(e.target.value as ArchivePolicy)}>
                <option value="safe_index">安全索引模式（推荐：只读监听并记录原路径，绝不擅自改动原始数据文件）</option>
                <option value="copy_rename">待认领绑定时默认开启“复制并重命名归档”（保留源文件备份，可撤回）</option>
              </select>
            </div>
          </div>

          <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary">
              创建并进入项目工作台
            </button>
          </div>
        </form>
      </div>

      {/* Right: Recent projects & Active Project Scope Manager */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="card">
          <h2 className="card-title">最近打开的便携项目（整盘拷贝过来直接“打开已有项目目录”即可）</h2>
          {recent.length === 0 ? (
            <div style={{ color: '#64748b', fontSize: 12.5 }}>暂无历史项目记录</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {recent.map((r) => (
                <div
                  key={r.dataRootDir}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 6,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700 }}>
                      {r.projectName} <span className="badge badge-ext">{r.protocolId}</span>
                    </div>
                    <div style={{ fontSize: 11.5, color: '#64748b' }}>{r.dataRootDir}</div>
                  </div>
                  <button className="btn btn-sm btn-primary" onClick={() => handleOpenExisting(r.dataRootDir)}>
                    打开
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {snapshot && activeProto && (
          <div className="card">
            <h2 className="card-title">
              <span>
                <CheckSquare size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                当前项目外包范围裁剪（已勾选 {snapshot.config.selectedCaseKeys.length} / {activeProto.cases.length} 用例）
              </span>
              <button className="btn btn-sm btn-primary" onClick={handleExportTaskPack}>
                <Download size={14} /> 导出外包任务包 (.json)
              </button>
            </h2>
            <p style={{ fontSize: 12, color: '#475569', marginTop: 0 }}>
              甲方可在此勾选本次委托外包测试的场景与网格点，导出任务包发给外包团队；点击下方单元格可单独增删测试点：
            </p>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
              <select className="select" style={{ width: 250 }} value={scopeScenario} onChange={(e) => setScopeScenario(e.target.value)}>
                {activeProto.scenarios.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.titleZh}
                  </option>
                ))}
              </select>
              <button className="btn btn-sm" onClick={() => toggleScenarioScope(scopeScenario, 'all')}>
                本场景全选(不含CornerCase)
              </button>
              <button className="btn btn-sm" onClick={() => toggleScenarioScope(scopeScenario, 'std_only')}>
                仅选 Standard
              </button>
              <button className="btn btn-sm" onClick={() => toggleScenarioScope(scopeScenario, 'none')}>
                清空本场景
              </button>
            </div>
            {(() => {
              const scen = activeProto.scenarios.find((s) => s.code === scopeScenario) || activeProto.scenarios[0];
              if (!scen) return null;
              return (
                <MatrixGrid
                  scenario={scen}
                  cases={activeProto.cases.filter((c) => c.scenarioCode === scen.code)}
                  runsByCase={new Map()}
                  selectedScopeSet={new Set(snapshot.config.selectedCaseKeys)}
                  activeCaseKey={null}
                  onSelectCase={() => {}}
                  scopeEditMode={true}
                  onToggleScopeCase={toggleSingleCaseScope}
                />
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
};
