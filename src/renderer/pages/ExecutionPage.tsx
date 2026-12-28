import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Check,
  RefreshCw,
  FolderOpen,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  SkipForward,
  PlusCircle,
  Info,
} from 'lucide-react';
import type { ProjectSnapshot, ProtocolDef, RunRecord, TestCaseDef } from '../../shared/types';
import { buildBaseFilename, suggestNextRunNo } from '../../shared/naming';
import { MatrixGrid } from '../components/MatrixGrid';
import { RunCard } from '../components/RunCard';

type CaseFilterMode = 'scope' | 'all' | 'todo' | 'done' | 'retest';

interface Props {
  protocol: ProtocolDef;
  snapshot: ProjectSnapshot;
  hasWarningBanner: boolean;
  onSnapshotChange: (snap: ProjectSnapshot) => void;
}

export const ExecutionPage: React.FC<Props> = ({
  protocol,
  snapshot,
  hasWarningBanner,
  onSnapshotChange,
}) => {
  const selectedScopeSet = useMemo(
    () => new Set(snapshot.config.selectedCaseKeys),
    [snapshot.config.selectedCaseKeys]
  );

  const runsByCase = useMemo(() => {
    const map = new Map<string, RunRecord[]>();
    for (const r of snapshot.runs) {
      const list = map.get(r.caseKey) || [];
      list.push(r);
      map.set(r.caseKey, list);
    }
    return map;
  }, [snapshot.runs]);

  const [selectedScenarioCode, setSelectedScenarioCode] = useState<string>(() => {
    const firstInScope = protocol.scenarios.find((s) =>
      protocol.cases.some((c) => c.scenarioCode === s.code && selectedScopeSet.has(c.caseKey))
    );
    return firstInScope?.code || protocol.scenarios[0]?.code || '';
  });

  const [filterMode, setFilterMode] = useState<CaseFilterMode>('scope');
  const [searchText, setSearchText] = useState('');
  const [activeCaseKey, setActiveCaseKey] = useState<string | null>(null);
  const [selectedRobustness, setSelectedRobustness] = useState<string>('');
  const [diagramUrls, setDiagramUrls] = useState<string[]>([]);
  const [zoomImgUrl, setZoomImgUrl] = useState<string | null>(null);
  const [copiedFlag, setCopiedFlag] = useState(false);
  const [rescanBusy, setRescanBusy] = useState(false);

  // Ensure selectedScenarioCode stays valid when switching protocol
  useEffect(() => {
    if (!protocol.scenarios.some((s) => s.code === selectedScenarioCode)) {
      setSelectedScenarioCode(protocol.scenarios[0]?.code || '');
    }
  }, [protocol, selectedScenarioCode]);

  const activeScenario = useMemo(
    () => protocol.scenarios.find((s) => s.code === selectedScenarioCode) || protocol.scenarios[0],
    [protocol.scenarios, selectedScenarioCode]
  );

  const scenarioCases = useMemo(
    () => protocol.cases.filter((c) => c.scenarioCode === activeScenario?.code),
    [protocol.cases, activeScenario]
  );

  const getCaseState = (tc: TestCaseDef): 'done' | 'retest' | 'skipped' | 'todo' => {
    const list = runsByCase.get(tc.caseKey) || [];
    if (list.some((r) => r.status === 'valid')) return 'done';
    if (list.some((r) => r.status === 'retest' || r.status === 'invalid')) return 'retest';
    if (list.some((r) => r.status === 'skipped')) return 'skipped';
    return 'todo';
  };

  const filteredCases = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return scenarioCases.filter((tc) => {
      const inScope = selectedScopeSet.has(tc.caseKey);
      const st = getCaseState(tc);
      if (filterMode === 'scope' && !inScope) return false;
      if (filterMode === 'todo' && (!inScope || st !== 'todo')) return false;
      if (filterMode === 'done' && st !== 'done') return false;
      if (filterMode === 'retest' && st !== 'retest') return false;
      if (q) {
        const hay = `${tc.summaryZh} ${tc.vutSpeed} ${tc.targetSpeed} ${tc.impactLocation} ${tc.funcType} ${tc.rangeType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scenarioCases, selectedScopeSet, runsByCase, filterMode, searchText]);

  // Keep activeCaseKey valid within current scenario
  useEffect(() => {
    if (activeCaseKey && scenarioCases.some((c) => c.caseKey === activeCaseKey)) {
      return;
    }
    const next = filteredCases[0] || scenarioCases[0] || null;
    setActiveCaseKey(next ? next.caseKey : null);
  }, [scenarioCases, filteredCases, activeCaseKey]);

  // Reset robustness layer if not applicable to current scenario
  useEffect(() => {
    if (
      selectedRobustness &&
      activeScenario &&
      !activeScenario.applicableRobustness.includes(selectedRobustness)
    ) {
      setSelectedRobustness('');
    }
  }, [activeScenario, selectedRobustness]);

  // Load diagram URLs for active scenario
  useEffect(() => {
    if (!activeScenario) {
      setDiagramUrls([]);
      return;
    }
    const assets = [activeScenario.diagramAsset, ...(activeScenario.extraDiagrams || [])].filter(Boolean);
    let cancelled = false;
    Promise.all(assets.map((rel) => window.encapApi.resolveProtocolAssetUrl(rel))).then((urls) => {
      if (!cancelled) {
        setDiagramUrls(urls.filter(Boolean));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeScenario]);

  const activeCase = useMemo(
    () =>
      protocol.cases.find((c) => c.caseKey === activeCaseKey) ||
      filteredCases[0] ||
      scenarioCases[0] ||
      null,
    [protocol.cases, activeCaseKey, filteredCases, scenarioCases]
  );

  const activeRuns = useMemo(() => {
    if (!activeCase) return [];
    return [...(runsByCase.get(activeCase.caseKey) || [])].sort((a, b) =>
      a.runNo.localeCompare(b.runNo, undefined, { numeric: true })
    );
  }, [activeCase, runsByCase]);

  const nextRunNo = useMemo(() => {
    const matchingRuns = activeRuns.filter(
      (r) => (r.robustnessCode || '') === (selectedRobustness || '')
    );
    return suggestNextRunNo(matchingRuns.map((r) => r.runNo));
  }, [activeRuns, selectedRobustness]);

  const suggestedBaseName = useMemo(() => {
    if (!activeCase) return '';
    return buildBaseFilename({
      projectTag: snapshot.config.projectTag,
      testCase: activeCase,
      runNo: nextRunNo,
      robustnessCode: selectedRobustness || undefined,
    });
  }, [activeCase, snapshot.config.projectTag, nextRunNo, selectedRobustness]);

  // Scenario groups for <optgroup>
  const scenarioGroups = useMemo(() => {
    const groups = new Map<string, typeof protocol.scenarios>();
    for (const s of protocol.scenarios) {
      const list = groups.get(s.group) || [];
      list.push(s);
      groups.set(s.group, list);
    }
    return Array.from(groups.entries());
  }, [protocol.scenarios]);

  const scenarioProgress = useMemo(() => {
    const map = new Map<string, { done: number; total: number }>();
    for (const s of protocol.scenarios) {
      const sCases = protocol.cases.filter(
        (c) => c.scenarioCode === s.code && selectedScopeSet.has(c.caseKey)
      );
      const done = sCases.filter((c) =>
        (runsByCase.get(c.caseKey) || []).some((r) => r.status === 'valid')
      ).length;
      map.set(s.code, { done, total: sCases.length });
    }
    return map;
  }, [protocol, selectedScopeSet, runsByCase]);

  const activeIndexInFiltered = activeCase
    ? filteredCases.findIndex((c) => c.caseKey === activeCase.caseKey)
    : -1;

  const goPrevCase = () => {
    if (activeIndexInFiltered > 0) {
      setActiveCaseKey(filteredCases[activeIndexInFiltered - 1].caseKey);
    }
  };

  const goNextCase = () => {
    if (activeIndexInFiltered >= 0 && activeIndexInFiltered < filteredCases.length - 1) {
      setActiveCaseKey(filteredCases[activeIndexInFiltered + 1].caseKey);
    }
  };

  const handleCopyFilename = async () => {
    if (!suggestedBaseName) return;
    try {
      await navigator.clipboard.writeText(suggestedBaseName);
      setCopiedFlag(true);
      setTimeout(() => setCopiedFlag(false), 1800);
    } catch {
      // Fallback textarea copy
      const el = document.createElement('textarea');
      el.value = suggestedBaseName;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedFlag(true);
      setTimeout(() => setCopiedFlag(false), 1800);
    }
  };

  const handleRescan = async () => {
    setRescanBusy(true);
    try {
      const updated = await window.encapApi.rescanFolder();
      onSnapshotChange(updated);
    } finally {
      setRescanBusy(false);
    }
  };

  if (!activeScenario || !activeCase) {
    return <div className="card">当前协议暂无可用场景或测试用例。</div>;
  }

  const activeState = getCaseState(activeCase);
  const activeInScope = selectedScopeSet.has(activeCase.caseKey);
  const applicableRobDefs = protocol.robustnessLayers.filter((r) =>
    activeScenario.applicableRobustness.includes(r.code)
  );

  return (
    <>
      <div className={`exec-layout ${hasWarningBanner ? 'exec-layout-with-banner' : ''}`}>
        {/* Column 1: Scenario & Matrix Selector */}
        <div className="exec-col">
          <div className="exec-col-hdr">
            <span>1. 场景与测试矩阵</span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                className="btn btn-sm"
                onClick={goPrevCase}
                disabled={activeIndexInFiltered <= 0}
                title="上一条测试点"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                className="btn btn-sm"
                onClick={goNextCase}
                disabled={
                  activeIndexInFiltered < 0 || activeIndexInFiltered >= filteredCases.length - 1
                }
                title="下一条测试点"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>

          <div className="exec-col-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label className="field-label">切换测试场景（显示外包范围内完成度）</label>
              <select
                className="select"
                value={activeScenario.code}
                onChange={(e) => setSelectedScenarioCode(e.target.value)}
              >
                {scenarioGroups.map(([grp, list]) => (
                  <optgroup key={grp} label={grp}>
                    {list.map((s) => {
                      const prog = scenarioProgress.get(s.code) || { done: 0, total: 0 };
                      return (
                        <option key={s.code} value={s.code}>
                          [{prog.done}/{prog.total}] {s.titleZh}
                        </option>
                      );
                    })}
                  </optgroup>
                ))}
              </select>
            </div>

            {/* Matrix Grid */}
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 11.5,
                  color: '#475569',
                  marginBottom: 4,
                }}
              >
                <span>点击网格直接定位用例：</span>
                <span>
                  <span style={{ color: '#16a34a', fontWeight: 700 }}>■已完</span>{' '}
                  <span style={{ color: '#d97706', fontWeight: 700 }}>■复测</span>{' '}
                  <span style={{ color: '#64748b', fontWeight: 700 }}>■Std</span>{' '}
                  <span style={{ color: '#94a3b8' }}>□Ext</span>
                </span>
              </div>
              <MatrixGrid
                scenario={activeScenario}
                cases={scenarioCases}
                runsByCase={runsByCase}
                selectedScopeSet={selectedScopeSet}
                activeCaseKey={activeCase.caseKey}
                onSelectCase={(ck) => setActiveCaseKey(ck)}
              />
            </div>

            {/* Filter pills & search */}
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {(
                [
                  ['scope', '外包范围'],
                  ['todo', '未测'],
                  ['done', '已完成'],
                  ['retest', '待复测'],
                  ['all', '全部网格'],
                ] as Array<[CaseFilterMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className={`btn btn-sm ${filterMode === mode ? 'btn-primary' : ''}`}
                  onClick={() => setFilterMode(mode)}
                >
                  {label}
                </button>
              ))}
            </div>

            <input
              className="input"
              placeholder="筛选车速 / 重叠率 / AEB / FCW..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />

            {/* Flat case list */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {filteredCases.length === 0 ? (
                <div style={{ fontSize: 12, color: '#64748b', padding: '8px 4px' }}>
                  当前筛选条件下无测试点（可切换至“全部网格”查看）
                </div>
              ) : (
                filteredCases.map((tc, idx) => {
                  const st = getCaseState(tc);
                  const runs = runsByCase.get(tc.caseKey) || [];
                  const isSel = tc.caseKey === activeCase.caseKey;
                  return (
                    <div
                      key={tc.caseKey}
                      onClick={() => setActiveCaseKey(tc.caseKey)}
                      style={{
                        padding: '7px 9px',
                        borderRadius: 6,
                        cursor: 'pointer',
                        border: isSel ? '2px solid #0284c7' : '1px solid #e2e8f0',
                        background: isSel
                          ? '#e0f2fe'
                          : st === 'done'
                          ? '#f0fdf4'
                          : st === 'retest'
                          ? '#fffbeb'
                          : '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                      }}
                    >
                      <div style={{ fontSize: 12, lineHeight: 1.35 }}>
                        <div style={{ fontWeight: 700 }}>
                          <span style={{ color: '#64748b', marginRight: 4 }}>#{idx + 1}</span>
                          VUT {tc.vutSpeed === 'Stop' ? '静止' : `${tc.vutSpeed}km/h`} / 目标{' '}
                          {tc.targetSpeed}km/h / {tc.impactLocation}
                        </div>
                        <div style={{ fontSize: 11, color: '#475569' }}>
                          {tc.funcType} ｜ {tc.rangeType}
                          {tc.turnDir ? ` ｜ ${tc.turnDir}` : ''}
                          {tc.headwayM ? ` ｜ 车距${tc.headwayM}m` : ''}
                          {tc.decelMps2 ? ` ｜ ${tc.decelMps2}m/s²` : ''}
                          {tc.isCornerCase ? ' ｜ CornerCase' : ''}
                        </div>
                      </div>
                      <div style={{ flexShrink: 0, textAlign: 'right' }}>
                        {st === 'done' ? (
                          <span className="badge badge-valid">✓ 已测({runs.length})</span>
                        ) : st === 'retest' ? (
                          <span className="badge badge-retest">↻ 复测</span>
                        ) : st === 'skipped' ? (
                          <span className="badge badge-skipped">— 跳过</span>
                        ) : (
                          <span style={{ fontSize: 11.5, color: '#94a3b8' }}>待测</span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Column 2: Zero-Memory SOP & Standardized Filename Card */}
        <div className="exec-col">
          <div className="exec-col-hdr">
            <span>2. 零记忆执行卡片 (SOP) 与标准命名</span>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              <span className={`badge ${activeCase.rangeType === 'Standard' ? 'badge-std' : 'badge-ext'}`}>
                {activeCase.rangeType}
              </span>
              <span className="badge badge-ext">{activeCase.funcType}</span>
              <span className="badge badge-ext">
                {activeCase.light === 'Night' ? '🌙 夜间工况' : '☀️ 日间工况'}
              </span>
              {activeCase.isCornerCase && <span className="badge badge-corner">Corner Case</span>}
              {!activeInScope && <span className="badge badge-retest">非外包范围</span>}
            </div>
          </div>

          <div className="exec-col-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* Scenario Title & Summary */}
            <div>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#0f172a' }}>
                {activeScenario.titleZh}
              </div>
              <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
                {activeScenario.titleEn} ｜ 目标物类型：<strong>{activeScenario.targetType}</strong> ｜{' '}
                {activeCase.summaryZh}
              </div>
            </div>

            {/* Key Driving Parameters */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))',
                gap: 8,
              }}
            >
              <div style={{ background: '#0f172a', color: '#fff', padding: '8px 10px', borderRadius: 6 }}>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>VUT 自车车速</div>
                <div style={{ fontSize: 17, fontWeight: 800, color: '#38bdf8' }}>
                  {activeCase.vutSpeed === 'Stop' ? '静止 (0 km/h)' : `${activeCase.vutSpeed} km/h`}
                </div>
              </div>
              <div style={{ background: '#0f172a', color: '#fff', padding: '8px 10px', borderRadius: 6 }}>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>
                  Target ({activeScenario.targetType}) 车速
                </div>
                <div style={{ fontSize: 17, fontWeight: 800, color: '#facc15' }}>
                  {activeCase.targetSpeed} km/h
                </div>
              </div>
              <div style={{ background: '#0f172a', color: '#fff', padding: '8px 10px', borderRadius: 6 }}>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>撞击位置 / 重叠率</div>
                <div style={{ fontSize: 17, fontWeight: 800, color: '#4ade80' }}>
                  {activeCase.impactLocation}
                </div>
              </div>
              {(activeCase.turnDir ||
                activeCase.headwayM !== undefined ||
                activeCase.decelMps2 !== undefined) && (
                <div style={{ background: '#1e293b', color: '#fff', padding: '8px 10px', borderRadius: 6 }}>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>附加几何 / 制动条件</div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>
                    {[
                      activeCase.turnDir ? `转向:${activeCase.turnDir}` : '',
                      activeCase.headwayM !== undefined ? `车距:${activeCase.headwayM}m` : '',
                      activeCase.decelMps2 !== undefined ? `减速度:${activeCase.decelMps2}m/s²` : '',
                    ]
                      .filter(Boolean)
                      .join(' / ')}
                  </div>
                </div>
              )}
            </div>

            {/* Standardized Filename Generator */}
            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: 8,
                padding: '10px 12px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 13 }}>
                  本条测试标准文件名前缀（自动递增序号：{nextRunNo}）
                </div>
                {applicableRobDefs.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 11.5, color: '#475569' }}>鲁棒性层:</span>
                    <select
                      className="select"
                      style={{ width: 195, padding: '3px 6px', fontSize: 12 }}
                      value={selectedRobustness}
                      onChange={(e) => setSelectedRobustness(e.target.value)}
                    >
                      <option value="">常规基线（无附加鲁棒性层）</option>
                      {applicableRobDefs.map((rob) => (
                        <option key={rob.code} value={rob.code}>
                          [{rob.code}] {rob.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="filename-box">{suggestedBaseName}</div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontSize: 11.5, color: '#475569' }}>
                  保存数采/视频文件至根目录时使用该前缀（支持后缀如{' '}
                  <code>{suggestedBaseName}.mf4</code>、<code>{suggestedBaseName}_cam.mp4</code>），软件将自动识别打勾！
                </span>
                <button className="btn btn-primary btn-sm" onClick={handleCopyFilename}>
                  {copiedFlag ? (
                    <>
                      <Check size={14} /> 已复制文件名
                    </>
                  ) : (
                    <>
                      <Copy size={14} /> 一键复制标准文件名
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Scenario Diagrams */}
            {diagramUrls.length > 0 && (
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: 10,
                  background: '#fff',
                }}
              >
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: '#334155',
                    marginBottom: 6,
                    display: 'flex',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>法规场景几何示意图（点击图片可放大查看细节）</span>
                  <span style={{ color: '#64748b', fontWeight: 400 }}>
                    <ZoomIn size={13} style={{ verticalAlign: 'middle' }} /> 点击放大
                  </span>
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: diagramUrls.length > 1 ? '1fr 1fr' : '1fr',
                    gap: 8,
                  }}
                >
                  {diagramUrls.map((url, i) => (
                    <img
                      key={i}
                      src={url}
                      alt={activeScenario.code}
                      onClick={() => setZoomImgUrl(url)}
                      style={{
                        width: '100%',
                        maxHeight: 230,
                        objectFit: 'contain',
                        border: '1px solid #f1f5f9',
                        borderRadius: 6,
                        cursor: 'zoom-in',
                        background: '#fff',
                      }}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Zero-Memory SOP Rules */}
            <div
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: 8,
                padding: '10px 12px',
                background: '#fff',
                fontSize: 12.5,
                lineHeight: 1.55,
              }}
            >
              <div style={{ fontWeight: 700, color: '#0f4c81', marginBottom: 6 }}>
                <Info size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                法规执行关键条件（无需背诵，按条核对）
              </div>
              <div style={{ marginBottom: 6 }}>
                <strong>• T0 试验起始定义：</strong>
                {activeScenario.t0Rule}
              </div>
              <div style={{ marginBottom: 6 }}>
                <strong>• 方向盘 / 制动介入要求（TAEB）：</strong>
                {activeScenario.taebRule}
                <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
                  注：{protocol.taebDefinition}
                </div>
              </div>
              <div style={{ marginBottom: 6 }}>
                <strong>• 试验结束判定 (End of Test)：</strong>
                <ul style={{ margin: '3px 0 0 18px', padding: 0 }}>
                  {activeScenario.endConditions.map((ec, i) => (
                    <li key={i}>{ec}</li>
                  ))}
                </ul>
              </div>
              <div>
                <strong>• 现场操作要点 (SOP)：</strong>
                <ul style={{ margin: '3px 0 0 18px', padding: 0 }}>
                  {activeScenario.sopNotes.map((note, i) => (
                    <li key={i}>{note}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Tolerances Table */}
            <div>
              <div style={{ fontWeight: 700, fontSize: 12.5, color: '#334155' }}>
                试验过程边界容差要求（T0 → TAEB 期间满足方为有效 Run）
              </div>
              <table className="tol-table">
                <thead>
                  <tr>
                    <th>控制参数</th>
                    <th>VUT 被测自车</th>
                    <th>Target 目标物</th>
                    <th>备注</th>
                  </tr>
                </thead>
                <tbody>
                  {activeScenario.tolerances.map((t, i) => (
                    <tr key={i}>
                      <td style={{ fontWeight: 600 }}>{t.item}</td>
                      <td>{t.vut}</td>
                      <td>{t.target}</td>
                      <td style={{ color: '#475569' }}>{t.remark || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Column 3: Auto-Matched Files & Run Records */}
        <div className="exec-col">
          <div className="exec-col-hdr">
            <span>3. 数据识别与 Run 记录 ({activeRuns.length})</span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                className="btn btn-sm"
                onClick={handleRescan}
                disabled={rescanBusy}
                title="立即重新扫描测试数据根目录"
              >
                <RefreshCw size={13} /> 扫描
              </button>
              <button
                className="btn btn-sm"
                onClick={() => window.encapApi.openPathInExplorer(snapshot.config.dataRootDir)}
                title="在资源管理器打开测试数据根目录"
              >
                <FolderOpen size={13} /> 目录
              </button>
            </div>
          </div>

          <div className="exec-col-body">
            {/* Case Overall Status Banner */}
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 6,
                marginBottom: 10,
                background:
                  activeState === 'done'
                    ? '#dcfce7'
                    : activeState === 'retest'
                    ? '#fef3c7'
                    : '#f1f5f9',
                color:
                  activeState === 'done'
                    ? '#166534'
                    : activeState === 'retest'
                    ? '#92400e'
                    : '#334155',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontWeight: 700,
                fontSize: 12.5,
              }}
            >
              <span>
                当前用例状态：
                {activeState === 'done'
                  ? '✓ 已完成（含有效数据）'
                  : activeState === 'retest'
                  ? '↻ 存在超差/无效，待复测'
                  : activeState === 'skipped'
                  ? '— 已手动标记跳过'
                  : '○ 尚未检测到数据文件'}
              </span>
            </div>

            {activeRuns.length === 0 ? (
              <div
                style={{
                  border: '1px dashed #cbd5e1',
                  borderRadius: 8,
                  padding: '18px 14px',
                  textAlign: 'center',
                  color: '#64748b',
                  fontSize: 12.5,
                  marginBottom: 12,
                }}
              >
                <div style={{ fontWeight: 700, color: '#334155', marginBottom: 6 }}>
                  正在监听目录：{snapshot.config.dataRootDir}
                </div>
                <div>
                  跑完本条用例后，将数采/视频文件以标准名保存在上述目录（或任意子目录）中，此处将<strong>自动打勾并列出文件路径</strong>。
                </div>
                <div style={{ marginTop: 6, fontSize: 11.5 }}>
                  若现场文件采用了自定义乱名，可在顶部<strong>“待认领队列”</strong>一键绑定归入本用例。
                </div>
              </div>
            ) : (
              activeRuns.map((run) => (
                <RunCard
                  key={run.runId}
                  run={run}
                  testCase={activeCase}
                  scenario={activeScenario}
                  onUpdate={async (patch) => {
                    const updated = await window.encapApi.updateRun({
                      runId: run.runId,
                      ...patch,
                    });
                    onSnapshotChange(updated);
                  }}
                  onDelete={async () => {
                    const updated = await window.encapApi.deleteRun(run.runId);
                    onSnapshotChange(updated);
                  }}
                />
              ))
            )}

            {/* Manual Run Registration Buttons */}
            <div
              style={{
                borderTop: '1px solid #e2e8f0',
                paddingTop: 10,
                marginTop: 8,
                display: 'flex',
                gap: 6,
                flexWrap: 'wrap',
              }}
            >
              <button
                className="btn btn-sm"
                onClick={async () => {
                  const updated = await window.encapApi.createManualRun(
                    activeCase.caseKey,
                    'skipped',
                    '现场标记跳过（如低速已碰撞或法规免测）'
                  );
                  onSnapshotChange(updated);
                }}
              >
                <SkipForward size={13} /> 记为“跳过”
              </button>
              <button
                className="btn btn-sm"
                onClick={async () => {
                  const updated = await window.encapApi.createManualRun(
                    activeCase.caseKey,
                    'retest',
                    '现场异常中断，待复测'
                  );
                  onSnapshotChange(updated);
                }}
              >
                <PlusCircle size={13} /> 登记无文件复测记录
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Diagram Zoom Lightbox */}
      {zoomImgUrl && (
        <div className="modal-backdrop" onClick={() => setZoomImgUrl(null)}>
          <div
            style={{
              background: '#fff',
              padding: 16,
              borderRadius: 10,
              maxWidth: '92vw',
              maxHeight: '90vh',
              overflow: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 8,
              }}
            >
              <strong>
                {activeScenario.titleZh} — 场景示意图
              </strong>
              <button className="btn btn-sm" onClick={() => setZoomImgUrl(null)}>
                关闭
              </button>
            </div>
            <img
              src={zoomImgUrl}
              alt="Diagram Zoom"
              style={{ maxWidth: '88vw', maxHeight: '80vh', objectFit: 'contain' }}
            />
          </div>
        </div>
      )}
    </>
  );
};
