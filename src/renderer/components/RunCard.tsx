import React, { useState } from 'react';
import { FolderOpen, ExternalLink, Trash2, Check } from 'lucide-react';
import type { RunRecord, RunStatus, ScenarioDef, TestCaseDef } from '../../shared/types';
import { evaluateCaseKpi } from '../../shared/kpi';

const INVALID_REASONS = [
  'VUT 车速超出 +1.0 km/h 容差',
  '横向路径偏差超出 ±0.05 m',
  '目标车速/时距/同步时间误差超差',
  '风速 / 照度 / 阴影不满足环境要求',
  '数采 / 惯导 RTK 丢星或未同步',
  '机器人提前避让触发 / 人工误踩踏板',
  '其他原因（见备注）',
];

interface Props {
  run: RunRecord;
  testCase: TestCaseDef;
  scenario: ScenarioDef;
  onUpdate: (patch: { status?: RunStatus; invalidReason?: string; metrics?: RunRecord['metrics'] }) => Promise<void>;
  onDelete: () => Promise<void>;
}

export const RunCard: React.FC<Props> = ({ run, testCase, scenario, onUpdate, onDelete }) => {
  const [vImpact, setVImpact] = useState(run.metrics.vImpact?.toString() ?? '');
  const [vRelImpact, setVRelImpact] = useState(run.metrics.vRelImpact?.toString() ?? '');
  const [vReduction, setVReduction] = useState(run.metrics.vReduction?.toString() ?? '');
  const [fcwTtc, setFcwTtc] = useState(run.metrics.fcwTtc?.toString() ?? '');
  const [notes, setNotes] = useState(run.metrics.notes ?? '');
  const [savedFlag, setSavedFlag] = useState(false);

  const kpiEval = evaluateCaseKpi(testCase, scenario.kpiType, run.metrics);

  const saveMetrics = async () => {
    const parseNum = (s: string) => (s.trim() === '' ? undefined : Number(s));
    await onUpdate({
      metrics: {
        vImpact: parseNum(vImpact),
        vRelImpact: parseNum(vRelImpact),
        vReduction: parseNum(vReduction),
        fcwTtc: parseNum(fcwTtc),
        notes: notes.trim() || undefined,
      },
    });
    setSavedFlag(true);
    setTimeout(() => setSavedFlag(false), 1500);
  };

  return (
    <div
      style={{
        border: '1px solid #cbd5e1',
        borderRadius: 8,
        padding: 10,
        marginBottom: 10,
        background: run.status === 'valid' ? '#f8fafc' : '#fff',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 14 }}>{run.runNo}</strong>
          {run.robustnessCode && <span className="badge badge-ext">ROB-{run.robustnessCode}</span>}
          <span className={`badge badge-${run.status}`}>
            {run.status === 'valid'
              ? '✓ 有效'
              : run.status === 'invalid'
              ? '✕ 无效'
              : run.status === 'retest'
              ? '↻ 待复测'
              : '— 跳过'}
          </span>
          {kpiEval.colour && <span className={`colour-pill colour-${kpiEval.colour}`}>{kpiEval.colour}</span>}
        </div>

        <div style={{ display: 'flex', gap: 4 }}>
          <select
            className="select"
            style={{ width: 104, padding: '3px 6px', fontSize: 12 }}
            value={run.status}
            onChange={(e) => onUpdate({ status: e.target.value as RunStatus })}
          >
            <option value="valid">标记: 有效</option>
            <option value="invalid">标记: 无效</option>
            <option value="retest">标记: 待复测</option>
            <option value="skipped">标记: 跳过</option>
          </select>
          <button
            className="btn btn-sm"
            title="移除此条 Run 记录（不会删除磁盘上的原始数据文件）"
            onClick={() => {
              if (confirm(`确定移除 ${run.runNo} 记录？（磁盘上的数据文件不会被删除）`)) {
                onDelete();
              }
            }}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {(run.status === 'invalid' || run.status === 'retest') && (
        <div style={{ marginBottom: 8 }}>
          <select
            className="select"
            style={{ fontSize: 12, padding: '4px 8px', borderColor: '#f59e0b', background: '#fffbeb' }}
            value={run.invalidReason || ''}
            onChange={(e) => onUpdate({ invalidReason: e.target.value })}
          >
            <option value="">-- 选择超差 / 复测原因 --</option>
            {INVALID_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Linked Files */}
      <div style={{ marginBottom: 8 }}>
        <div style={{ fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
          关联数据文件 ({run.files.length})：
        </div>
        {run.files.length === 0 ? (
          <div style={{ fontSize: 12, color: '#94a3b8', fontStyle: 'italic' }}>暂无关联文件（手动登记状态）</div>
        ) : (
          run.files.map((f) => (
            <div
              key={f.relPath}
              style={{
                background: f.missing ? '#fee2e2' : '#f1f5f9',
                borderRadius: 5,
                padding: '5px 8px',
                marginBottom: 4,
                fontSize: 11.5,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <strong style={{ wordBreak: 'break-all', color: f.missing ? '#b91c1c' : '#0f172a' }}>
                  {f.fileName} {f.missing ? '(文件缺失!)' : ''}
                </strong>
                <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                  <button
                    className="btn btn-sm"
                    title="在资源管理器中定位"
                    onClick={() => window.encapApi.openPathInExplorer(f.absPath)}
                  >
                    <FolderOpen size={12} />
                  </button>
                  <button
                    className="btn btn-sm"
                    title="使用系统默认程序打开"
                    onClick={() => window.encapApi.openFileDefault(f.absPath)}
                  >
                    <ExternalLink size={12} />
                  </button>
                </div>
              </div>
              <div style={{ color: '#64748b', fontSize: 11, wordBreak: 'break-all', marginTop: 2 }}>
                路径: {f.relPath} ({(f.sizeBytes / 1024).toFixed(1)} KB)
              </div>
            </div>
          ))
        )}
      </div>

      {/* Optional KPI inputs */}
      <details>
        <summary style={{ cursor: 'pointer', fontSize: 12, fontWeight: 600, color: '#0f4c81' }}>
          实测结果与色档计算（选填） {kpiEval.colour ? `— ${kpiEval.reasonZh}` : ''}
        </summary>
        <div style={{ marginTop: 8, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <div>
            <label className="field-label">Vimpact (km/h)</label>
            <input className="input" type="number" step="0.1" value={vImpact} onChange={(e) => setVImpact(e.target.value)} />
          </div>
          <div>
            <label className="field-label">Vrel_impact (km/h)</label>
            <input className="input" type="number" step="0.1" value={vRelImpact} onChange={(e) => setVRelImpact(e.target.value)} />
          </div>
          <div>
            <label className="field-label">降速量 Vreduction (km/h)</label>
            <input className="input" type="number" step="0.1" value={vReduction} onChange={(e) => setVReduction(e.target.value)} />
          </div>
          <div>
            <label className="field-label">FCW TTC (s)</label>
            <input className="input" type="number" step="0.01" value={fcwTtc} onChange={(e) => setFcwTtc(e.target.value)} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label className="field-label">工程师备注</label>
            <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="如：轻微制动点头、无误报" />
          </div>
        </div>
        {kpiEval.warningZh && (
          <div style={{ marginTop: 6, fontSize: 11.5, color: '#b45309', background: '#fef3c7', padding: '4px 8px', borderRadius: 4 }}>
            {kpiEval.warningZh}
          </div>
        )}
        <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
          <button className="btn btn-sm btn-primary" onClick={saveMetrics}>
            {savedFlag ? (
              <>
                <Check size={12} /> 已保存
              </>
            ) : (
              '保存实测指标并算色档'
            )}
          </button>
        </div>
      </details>
    </div>
  );
};
