import React, { useEffect, useMemo, useState } from 'react';
import {
  Link2,
  CopyCheck,
  RotateCcw,
  FolderOpen,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { ProjectSnapshot, ProtocolDef } from '../../shared/types';
import { buildBaseFilename, normalizeRunNo, suggestNextRunNo } from '../../shared/naming';

interface Props {
  protocol: ProtocolDef;
  snapshot: ProjectSnapshot;
  onSnapshotChange: (snap: ProjectSnapshot) => void;
}

export const UnclaimedPage: React.FC<Props> = ({ protocol, snapshot, onSnapshotChange }) => {
  const [selectedRels, setSelectedRels] = useState<string[]>([]);
  const [scenarioCode, setScenarioCode] = useState<string>(protocol.scenarios[0]?.code || '');
  const [caseSearch, setCaseSearch] = useState('');
  const [targetCaseKey, setTargetCaseKey] = useState<string>('');
  const [customRunNo, setCustomRunNo] = useState<string>('');
  const [robustnessCode, setRobustnessCode] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  // Keep selectedRels clean when unclaimed list changes
  useEffect(() => {
    const validSet = new Set(snapshot.unclaimed.map((u) => u.relPath));
    const filtered = selectedRels.filter((r) => validSet.has(r));
    if (filtered.length === 0 && snapshot.unclaimed.length > 0) {
      setSelectedRels([snapshot.unclaimed[0].relPath]);
    } else if (filtered.length !== selectedRels.length) {
      setSelectedRels(filtered);
    }
  }, [snapshot.unclaimed]);

  const activeScenario = useMemo(
    () => protocol.scenarios.find((s) => s.code === scenarioCode) || protocol.scenarios[0],
    [protocol.scenarios, scenarioCode]
  );

  const candidateCases = useMemo(() => {
    const q = caseSearch.trim().toLowerCase();
    return protocol.cases.filter((c) => {
      if (activeScenario && c.scenarioCode !== activeScenario.code) return false;
      if (q) {
        const hay = `${c.summaryZh} ${c.vutSpeed} ${c.targetSpeed} ${c.impactLocation} ${c.funcType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [protocol.cases, activeScenario, caseSearch]);

  useEffect(() => {
    if (!candidateCases.some((c) => c.caseKey === targetCaseKey)) {
      setTargetCaseKey(candidateCases[0]?.caseKey || '');
    }
  }, [candidateCases, targetCaseKey]);

  const targetCase = useMemo(
    () => protocol.cases.find((c) => c.caseKey === targetCaseKey) || candidateCases[0] || null,
    [protocol.cases, targetCaseKey, candidateCases]
  );

  const autoNextRunNo = useMemo(() => {
    if (!targetCase) return 'R01';
    const existing = snapshot.runs
      .filter(
        (r) =>
          r.caseKey === targetCase.caseKey &&
          (r.robustnessCode || '') === (robustnessCode || '')
      )
      .map((r) => r.runNo);
    return suggestNextRunNo(existing);
  }, [targetCase, snapshot.runs, robustnessCode]);

  const effectiveRunNo = customRunNo.trim() ? normalizeRunNo(customRunNo) : autoNextRunNo;

  const previewBaseName = useMemo(() => {
    if (!targetCase) return '';
    return buildBaseFilename({
      projectTag: snapshot.config.projectTag,
      testCase: targetCase,
      runNo: effectiveRunNo,
      robustnessCode: robustnessCode || undefined,
    });
  }, [targetCase, snapshot.config.projectTag, effectiveRunNo, robustnessCode]);

  const toggleSelectFile = (relPath: string) => {
    setSelectedRels((prev) =>
      prev.includes(relPath) ? prev.filter((x) => x !== relPath) : [...prev, relPath]
    );
  };

  const handleBind = async (copyAndRename: boolean) => {
    if (!targetCase || selectedRels.length === 0) return;
    setBusy(true);
    setMsg('');
    try {
      const pinnedRunNo = effectiveRunNo;
      let latestSnap = snapshot;
      for (const relPath of selectedRels) {
        latestSnap = await window.encapApi.claimFile({
          relPath,
          caseKey: targetCase.caseKey,
          runNo: pinnedRunNo,
          robustnessCode: robustnessCode || undefined,
          copyAndRename,
        });
      }
      onSnapshotChange(latestSnap);
      setCustomRunNo('');
      setMsg(
        copyAndRename
          ? `已将 ${selectedRels.length} 个文件复制并按标准名归档至 _archived/${targetCase.scenarioCode}/${previewBaseName}/（原文件保留未动）`
          : `已将 ${selectedRels.length} 个文件以安全索引方式绑定至 ${targetCase.summaryZh} (${pinnedRunNo})`
      );
    } catch (err: any) {
      setMsg(`操作失败：${err?.message || String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRevert = async (opId: string) => {
    setBusy(true);
    setMsg('');
    try {
      const updated = await window.encapApi.revertArchiveOp(opId);
      onSnapshotChange(updated);
      setMsg('已撤回复制归档副本，原文件已重新回到待认领队列');
    } catch (err: any) {
      setMsg(`撤回失败：${err?.message || String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const applicableRobDefs = activeScenario
    ? protocol.robustnessLayers.filter((r) => activeScenario.applicableRobustness.includes(r.code))
    : [];

  return (
    <div style={{ maxWidth: 1380, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Info Banner */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <h2 className="card-title" style={{ marginBottom: 4 }}>
              <span>
                <ShieldCheck size={17} style={{ verticalAlign: 'middle', marginRight: 6, color: '#0f4c81' }} />
                待认领数据队列（共 {snapshot.unclaimed.length} 个未匹配标准命名的文件）
              </span>
            </h2>
            <div style={{ fontSize: 12.5, color: '#475569' }}>
              当外包工程师未按标准名保存文件（如 <code>001.mf4</code>、<code>test_video.mp4</code>）时，文件会自动进入此队列。
              可勾选同一次试验的多个文件（如数采 + 视频），一键绑定到对应测试点。<strong>两种绑定方式均绝不删除或覆盖原始文件。</strong>
            </div>
          </div>
          <button
            className="btn"
            onClick={async () => {
              const updated = await window.encapApi.rescanFolder();
              onSnapshotChange(updated);
            }}
          >
            <RefreshCw size={14} /> 重新扫描目录
          </button>
        </div>
        {msg && (
          <div
            style={{
              marginTop: 10,
              padding: '8px 12px',
              borderRadius: 6,
              background: msg.includes('失败') ? '#fee2e2' : '#dcfce7',
              color: msg.includes('失败') ? '#991b1b' : '#166534',
              fontWeight: 600,
              fontSize: 12.5,
            }}
          >
            {msg}
          </div>
        )}
      </div>

      {/* Main Two-Column Binding Workspace */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr', gap: 14 }}>
        {/* Left: Unclaimed Files List */}
        <div className="card">
          <h3 className="card-title">
            <span>1. 勾选待认领文件（已选 {selectedRels.length} 个，可多选同一轮次文件）</span>
            {snapshot.unclaimed.length > 0 && (
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  className="btn btn-sm"
                  onClick={() => setSelectedRels(snapshot.unclaimed.map((u) => u.relPath))}
                >
                  全选
                </button>
                <button className="btn btn-sm" onClick={() => setSelectedRels([])}>
                  清空选择
                </button>
              </div>
            )}
          </h3>

          {snapshot.unclaimed.length === 0 ? (
            <div style={{ padding: '28px 12px', textAlign: 'center', color: '#64748b' }}>
              当前数据目录下没有未认领文件，所有受监听的数据文件均已成功归档或打勾！
            </div>
          ) : (
            <div style={{ maxHeight: 430, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {snapshot.unclaimed.map((f) => {
                const checked = selectedRels.includes(f.relPath);
                return (
                  <div
                    key={f.relPath}
                    onClick={() => toggleSelectFile(f.relPath)}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 6,
                      border: checked ? '2px solid #0284c7' : '1px solid #e2e8f0',
                      background: checked ? '#e0f2fe' : '#f8fafc',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {}}
                        style={{ marginTop: 3 }}
                      />
                      <div>
                        <div style={{ fontWeight: 700, wordBreak: 'break-all' }}>{f.fileName}</div>
                        <div style={{ fontSize: 11.5, color: '#475569', wordBreak: 'break-all' }}>
                          相对路径: {f.relPath} ｜ {(f.sizeBytes / 1024).toFixed(1)} KB ｜{' '}
                          {new Date(f.mtimeMs).toLocaleString()}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 4, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                      <button
                        className="btn btn-sm"
                        title="在资源管理器定位"
                        onClick={() => window.encapApi.openPathInExplorer(f.absPath)}
                      >
                        <FolderOpen size={13} />
                      </button>
                      <button
                        className="btn btn-sm"
                        title="打开预览"
                        onClick={() => window.encapApi.openFileDefault(f.absPath)}
                      >
                        <ExternalLink size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Target Test Case Picker & Action Buttons */}
        <div className="card">
          <h3 className="card-title">2. 选择归属测试点与绑定模式</h3>

          <div className="form-grid" style={{ marginBottom: 10 }}>
            <div>
              <label className="field-label">目标测试场景</label>
              <select
                className="select"
                value={scenarioCode}
                onChange={(e) => {
                  setScenarioCode(e.target.value);
                  setRobustnessCode('');
                }}
              >
                {protocol.scenarios.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.titleZh}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="field-label">关键字快速过滤</label>
              <input
                className="input"
                placeholder="如 50 / -25% / FCW..."
                value={caseSearch}
                onChange={(e) => setCaseSearch(e.target.value)}
              />
            </div>
          </div>

          <div style={{ marginBottom: 10 }}>
            <label className="field-label">选择具体网格用例（共 {candidateCases.length} 条）</label>
            <select
              className="select"
              size={6}
              style={{ height: 145 }}
              value={targetCase?.caseKey || ''}
              onChange={(e) => setTargetCaseKey(e.target.value)}
            >
              {candidateCases.map((c) => (
                <option key={c.caseKey} value={c.caseKey}>
                  [{c.rangeType}] {c.summaryZh}
                </option>
              ))}
            </select>
          </div>

          <div className="form-grid" style={{ marginBottom: 10 }}>
            <div>
              <label className="field-label">
                归入 Run 序号（留空自动取下一轮 {autoNextRunNo}，填已有序号可追加文件）
              </label>
              <input
                className="input"
                placeholder={`默认自动：${autoNextRunNo}`}
                value={customRunNo}
                onChange={(e) => setCustomRunNo(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label">鲁棒性附加层（选填）</label>
              <select
                className="select"
                value={robustnessCode}
                onChange={(e) => setRobustnessCode(e.target.value)}
              >
                <option value="">常规基线（无附加层）</option>
                {applicableRobDefs.map((r) => (
                  <option key={r.code} value={r.code}>
                    [{r.code}] {r.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {previewBaseName && (
            <div style={{ marginBottom: 12 }}>
              <div className="field-label">对应标准归档前缀预览：</div>
              <div className="filename-box" style={{ margin: '4px 0' }}>
                {previewBaseName}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              className={`btn ${snapshot.config.archivePolicy === 'safe_index' ? 'btn-primary' : ''}`}
              disabled={busy || selectedRels.length === 0 || !targetCase}
              onClick={() => handleBind(false)}
            >
              <Link2 size={15} /> 仅安全索引绑定（原文件原地不动）
            </button>

            <button
              className={`btn ${snapshot.config.archivePolicy === 'copy_rename' ? 'btn-primary' : 'btn-success'}`}
              disabled={busy || selectedRels.length === 0 || !targetCase}
              onClick={() => handleBind(true)}
            >
              <CopyCheck size={15} /> 绑定并复制重命名归档至 _archived/
            </button>
          </div>
        </div>
      </div>

      {/* Bottom: Copy-Archive History & 1-Click Revert */}
      <div className="card">
        <h3 className="card-title">
          <span>复制重命名归档历史记录（共 {snapshot.archiveOps.length} 条，支持一键无损撤回）</span>
        </h3>
        {snapshot.archiveOps.length === 0 ? (
          <div style={{ fontSize: 12.5, color: '#64748b' }}>暂无复制重命名归档记录。</div>
        ) : (
          <table className="tol-table">
            <thead>
              <tr>
                <th>归档时间</th>
                <th>源文件（始终保留）</th>
                <th>标准命名归档副本</th>
                <th>绑定用例</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.archiveOps.map((op) => (
                <tr key={op.opId}>
                  <td>{op.createdAt.replace('T', ' ').slice(0, 19)}</td>
                  <td style={{ wordBreak: 'break-all' }}>{op.srcRelPath}</td>
                  <td style={{ wordBreak: 'break-all' }}>{op.destRelPath}</td>
                  <td style={{ wordBreak: 'break-all', fontSize: 11 }}>{op.caseKey}</td>
                  <td>
                    {op.reverted ? (
                      <span className="badge badge-skipped">已撤回</span>
                    ) : (
                      <span className="badge badge-valid">生效中</span>
                    )}
                  </td>
                  <td>
                    {!op.reverted && (
                      <button
                        className="btn btn-sm"
                        disabled={busy}
                        onClick={() => handleRevert(op.opId)}
                      >
                        <RotateCcw size={12} /> 撤回副本
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
