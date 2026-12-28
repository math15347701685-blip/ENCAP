import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FolderOpen, ExternalLink, Save, AlertTriangle } from 'lucide-react';
import type { ArchivePolicy, ColourBand, ProjectSnapshot, ProtocolDef, RunRecord } from '../../shared/types';

interface Props {
  protocol: ProtocolDef;
  snapshot: ProjectSnapshot;
  onSnapshotChange: (snap: ProjectSnapshot) => void;
}

export const ExportPage: React.FC<Props> = ({ protocol, snapshot, onSnapshotChange }) => {
  const [exportBusy, setExportBusy] = useState(false);
  const [exportRes, setExportRes] = useState<{
    xlsxPath: string;
    csvPath: string;
    missingCount: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const [archivePolicy, setArchivePolicy] = useState<ArchivePolicy>(snapshot.config.archivePolicy);
  const [envInterval, setEnvInterval] = useState(String(snapshot.config.envIntervalMinutes || 30));
  const [extsText, setExtsText] = useState(snapshot.config.watchedExtensions.join(', '));
  const [settingsSaved, setSettingsSaved] = useState(false);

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

  const stats = useMemo(() => {
    const scopedCases = protocol.cases.filter((c) => selectedScopeSet.has(c.caseKey));
    let completed = 0;
    let retest = 0;
    let skipped = 0;
    let missingFiles = 0;

    for (const r of snapshot.runs) {
      for (const f of r.files) {
        if (f.missing) missingFiles++;
      }
    }

    const byScenario = protocol.scenarios.map((s) => {
      const sCases = scopedCases.filter((c) => c.scenarioCode === s.code);
      let sDone = 0;
      let sRetest = 0;
      let sSkipped = 0;
      const colours: Record<ColourBand, number> = {
        Green: 0,
        Yellow: 0,
        Orange: 0,
        Brown: 0,
        Red: 0,
      };

      for (const c of sCases) {
        const list = runsByCase.get(c.caseKey) || [];
        const validRuns = list.filter((r) => r.status === 'valid');
        if (validRuns.length > 0) {
          sDone++;
          completed++;
          const latestValid = validRuns[validRuns.length - 1];
          if (latestValid.computedColour) {
            colours[latestValid.computedColour]++;
          }
        } else if (list.some((r) => r.status === 'retest' || r.status === 'invalid')) {
          sRetest++;
          retest++;
        } else if (list.some((r) => r.status === 'skipped')) {
          sSkipped++;
          skipped++;
        }
      }

      return {
        scenario: s,
        total: sCases.length,
        done: sDone,
        retest: sRetest,
        skipped: sSkipped,
        todo: Math.max(0, sCases.length - sDone - sRetest - sSkipped),
        colours,
      };
    });

    const pct = scopedCases.length > 0 ? ((completed / scopedCases.length) * 100).toFixed(1) : '0.0';

    return {
      scopedTotal: scopedCases.length,
      completed,
      retest,
      skipped,
      todo: Math.max(0, scopedCases.length - completed - retest - skipped),
      pct,
      validRunsCount: snapshot.runs.filter((r) => r.status === 'valid').length,
      missingFiles,
      byScenario,
    };
  }, [protocol, selectedScopeSet, runsByCase, snapshot.runs]);

  const handleExport = async () => {
    setExportBusy(true);
    setErrorMsg('');
    try {
      const res = await window.encapApi.exportExcelReport();
      setExportRes(res);
    } catch (err: any) {
      setErrorMsg(err?.message || String(err));
    } finally {
      setExportBusy(false);
    }
  };

  const handleSaveSettings = async () => {
    const parsedExts = extsText
      .split(/[,;\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .map((s) => (s.startsWith('.') ? s : `.${s}`));

    const updated = await window.encapApi.updateProjectConfig({
      archivePolicy,
      envIntervalMinutes: Math.max(5, parseInt(envInterval, 10) || 30),
      watchedExtensions: parsedExts.length > 0 ? parsedExts : snapshot.config.watchedExtensions,
    });
    onSnapshotChange(updated);
    setSettingsSaved(true);
    setTimeout(() => setSettingsSaved(false), 1600);
  };

  return (
    <div style={{ maxWidth: 1380, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top KPI Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
        <div className="card">
          <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>外包范围用例完成进度</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#0f4c81', margin: '6px 0' }}>
            {stats.completed} / {stats.scopedTotal} ({stats.pct}%)
          </div>
          <div style={{ height: 8, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden' }}>
            <div
              style={{
                height: '100%',
                width: `${Math.min(100, parseFloat(stats.pct))}%`,
                background: '#16a34a',
              }}
            />
          </div>
        </div>

        <div className="card">
          <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>累计登记试验趟次 (Runs)</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#15803d', margin: '6px 0' }}>
            {stats.validRunsCount} 有效 / {snapshot.runs.length} 总计
          </div>
          <div style={{ fontSize: 12, color: '#475569' }}>
            剩余未执行用例：{stats.todo} 条 ｜ 跳过：{stats.skipped} 条
          </div>
        </div>

        <div className="card">
          <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>待复测 / 仅无效 Run 用例</div>
          <div
            style={{
              fontSize: 24,
              fontWeight: 800,
              color: stats.retest > 0 ? '#d97706' : '#0f172a',
              margin: '6px 0',
            }}
          >
            {stats.retest} 条
          </div>
          <div style={{ fontSize: 12, color: '#475569' }}>
            环境日志：{snapshot.envLogs.filter((e) => e.passed).length} 合格 / {snapshot.envLogs.length} 条
          </div>
        </div>

        <div className="card">
          <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>数据完整性健康度</div>
          <div
            style={{
              fontSize: 24,
              fontWeight: 800,
              color: stats.missingFiles > 0 || snapshot.unclaimed.length > 0 ? '#b91c1c' : '#15803d',
              margin: '6px 0',
            }}
          >
            {snapshot.unclaimed.length} 待认领 / {stats.missingFiles} 缺失
          </div>
          <div style={{ fontSize: 12, color: '#475569' }}>
            整盘便携目录：<code>.encap_project/</code>
          </div>
        </div>
      </div>

      {/* Export Action Card */}
      <div className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 14,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h2 className="card-title" style={{ marginBottom: 4 }}>
              <span>导出交付报告（多工作表 Excel 汇总 + UTF-8 CSV 文件索引清单）</span>
            </h2>
            <div style={{ fontSize: 12.5, color: '#475569' }}>
              自动生成 4 张工作表：<code>1_总览统计</code>、<code>2_用例执行汇总</code>、
              <code>3_全部Run与文件明细</code>、<code>4_测前准备与环境日志</code>，并保存在{' '}
              <code>{snapshot.config.dataRootDir}\.encap_project\reports\</code> 下随盘交付。
            </div>
          </div>

          <button className="btn btn-primary" onClick={handleExport} disabled={exportBusy}>
            <FileSpreadsheet size={16} />{' '}
            {exportBusy ? '正在生成报告...' : '一键导出 Excel 报告与 CSV 索引'}
          </button>
        </div>

        {errorMsg && (
          <div
            style={{
              marginTop: 10,
              padding: '8px 12px',
              borderRadius: 6,
              background: '#fee2e2',
              color: '#991b1b',
            }}
          >
            导出出错：{errorMsg}
          </div>
        )}

        {exportRes && (
          <div
            style={{
              marginTop: 12,
              padding: '10px 14px',
              borderRadius: 8,
              background: '#f0fdf4',
              border: '1px solid #86efac',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ fontWeight: 700, color: '#166534' }}>
              ✓ 报告导出成功！
              {exportRes.missingCount > 0 && (
                <span style={{ color: '#b45309', marginLeft: 10 }}>
                  <AlertTriangle size={14} style={{ verticalAlign: 'middle' }} /> 检测到{' '}
                  {exportRes.missingCount} 个关联文件缺失，已同时生成 missing_files 清单。
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontSize: 12, wordBreak: 'break-all' }}>
                Excel 报告：<strong>{exportRes.xlsxPath}</strong>
              </span>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                <button
                  className="btn btn-sm btn-success"
                  onClick={() => window.encapApi.openFileDefault(exportRes.xlsxPath)}
                >
                  <ExternalLink size={13} /> 打开 Excel
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => window.encapApi.openPathInExplorer(exportRes.xlsxPath)}
                >
                  <FolderOpen size={13} /> 打开所在文件夹
                </button>
              </div>
            </div>
            <div style={{ fontSize: 12, color: '#475569', wordBreak: 'break-all' }}>
              CSV 文件索引：{exportRes.csvPath}
            </div>
          </div>
        )}
      </div>

      {/* Scenario Progress Breakdown Table */}
      <div className="card">
        <h2 className="card-title">分场景完成度与色档分布明细</h2>
        <table className="tol-table">
          <thead>
            <tr>
              <th>场景代码</th>
              <th>场景名称</th>
              <th>目标物</th>
              <th>外包点数</th>
              <th>已完成</th>
              <th>待复测</th>
              <th>已跳过</th>
              <th>未执行</th>
              <th>覆盖率</th>
              <th>色档统计 (绿/黄/橙/棕/红)</th>
            </tr>
          </thead>
          <tbody>
            {stats.byScenario.map((row) => {
              const cov = row.total > 0 ? `${((row.done / row.total) * 100).toFixed(0)}%` : '—';
              const c = row.colours;
              const hasCol = c.Green + c.Yellow + c.Orange + c.Brown + c.Red > 0;
              return (
                <tr key={row.scenario.code}>
                  <td style={{ fontWeight: 700 }}>{row.scenario.code}</td>
                  <td>{row.scenario.titleZh}</td>
                  <td>{row.scenario.targetType}</td>
                  <td>{row.total}</td>
                  <td style={{ color: '#15803d', fontWeight: 700 }}>{row.done}</td>
                  <td style={{ color: row.retest > 0 ? '#d97706' : '#64748b', fontWeight: 700 }}>
                    {row.retest}
                  </td>
                  <td>{row.skipped}</td>
                  <td>{row.todo}</td>
                  <td style={{ fontWeight: 700 }}>{cov}</td>
                  <td>
                    {hasCol ? (
                      <div style={{ display: 'flex', gap: 4 }}>
                        {c.Green > 0 && <span className="colour-pill colour-Green">G:{c.Green}</span>}
                        {c.Yellow > 0 && <span className="colour-pill colour-Yellow">Y:{c.Yellow}</span>}
                        {c.Orange > 0 && <span className="colour-pill colour-Orange">O:{c.Orange}</span>}
                        {c.Brown > 0 && <span className="colour-pill colour-Brown">B:{c.Brown}</span>}
                        {c.Red > 0 && <span className="colour-pill colour-Red">R:{c.Red}</span>}
                      </div>
                    ) : (
                      <span style={{ color: '#94a3b8' }}>—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Project Watch & Policy Settings */}
      <div className="card">
        <h2 className="card-title">项目监听后缀与文件安全策略设置</h2>
        <div className="form-grid">
          <div>
            <label className="field-label">待认领文件默认绑定策略</label>
            <select
              className="select"
              value={archivePolicy}
              onChange={(e) => setArchivePolicy(e.target.value as ArchivePolicy)}
            >
              <option value="safe_index">安全索引模式（只读记录路径，不复制不改名）</option>
              <option value="copy_rename">默认高亮“复制并重命名归档至 _archived/”</option>
            </select>
          </div>
          <div>
            <label className="field-label">环境记录提醒间隔（分钟，Euro NCAP 标准为 30）</label>
            <input
              className="input"
              type="number"
              min={5}
              max={180}
              value={envInterval}
              onChange={(e) => setEnvInterval(e.target.value)}
            />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label className="field-label">自动监听的数据文件扩展名（逗号分隔）</label>
            <input
              className="input"
              value={extsText}
              onChange={(e) => setExtsText(e.target.value)}
            />
          </div>
        </div>
        <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
          <button className="btn btn-primary btn-sm" onClick={handleSaveSettings}>
            <Save size={13} /> {settingsSaved ? '✓ 已保存并重新扫描' : '保存项目设置'}
          </button>
        </div>
      </div>
    </div>
  );
};
