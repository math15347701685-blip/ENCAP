import React, { useEffect, useState } from 'react';
import { Camera, Plus, Trash2, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { ProjectSnapshot, ProtocolDef, VehicleMassMeasurement } from '../../shared/types';
import { evaluateVehicleMass } from '../../shared/kpi';

interface Props {
  protocol: ProtocolDef;
  snapshot: ProjectSnapshot;
  onSnapshotChange: (snap: ProjectSnapshot) => void;
  onOpenEnvModal: () => void;
}

export const PrepPage: React.FC<Props> = ({ protocol, snapshot, onSnapshotChange, onOpenEnvModal }) => {
  const [mass, setMass] = useState<VehicleMassMeasurement>(snapshot.prep.mass || {});
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    setMass(snapshot.prep.mass || {});
    // Resolve photo thumbnails
    const allPhotos: string[] = [];
    for (const st of Object.values(snapshot.prep.items)) {
      for (const p of st.photoRelPaths || []) allPhotos.push(p);
    }
    Promise.all(
      allPhotos.map(async (rel) => [rel, await window.encapApi.resolveProjectPhotoUrl(rel)] as const)
    ).then((pairs) => {
      const next: Record<string, string> = {};
      for (const [k, v] of pairs) next[k] = v;
      setPhotoUrls(next);
    });
  }, [snapshot]);

  const massEval = evaluateVehicleMass(mass);

  const toggleItem = async (itemId: string, checked: boolean) => {
    const cur = snapshot.prep.items[itemId] || { checked: false, photoRelPaths: [] };
    const nextPrep = {
      ...snapshot.prep,
      items: {
        ...snapshot.prep.items,
        [itemId]: { ...cur, checked, updatedAt: new Date().toISOString() },
      },
    };
    const updated = await window.encapApi.updatePrep(nextPrep);
    onSnapshotChange(updated);
  };

  const updateItemField = async (itemId: string, patch: { numericValue?: string; note?: string }) => {
    const cur = snapshot.prep.items[itemId] || { checked: false, photoRelPaths: [] };
    const nextPrep = {
      ...snapshot.prep,
      items: {
        ...snapshot.prep.items,
        [itemId]: { ...cur, ...patch, updatedAt: new Date().toISOString() },
      },
    };
    const updated = await window.encapApi.updatePrep(nextPrep);
    onSnapshotChange(updated);
  };

  const saveMass = async () => {
    const updated = await window.encapApi.updatePrep({
      ...snapshot.prep,
      mass,
    });
    onSnapshotChange(updated);
  };

  const handleUploadPhoto = async (itemId: string) => {
    const file = await window.encapApi.pickFile([
      { name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] },
    ]);
    if (!file) return;
    const updated = await window.encapApi.uploadPrepPhoto(itemId, file);
    onSnapshotChange(updated);
  };

  const numField = (key: keyof VehicleMassMeasurement, label: string, unit: string) => (
    <div>
      <label className="field-label">
        {label} ({unit})
      </label>
      <input
        className="input"
        type="number"
        step="0.1"
        value={mass[key] ?? ''}
        onChange={(e) =>
          setMass({
            ...mass,
            [key]: e.target.value.trim() === '' ? undefined : parseFloat(e.target.value),
          })
        }
        onBlur={saveMass}
      />
    </div>
  );

  const categories = Array.from(new Set(protocol.prepItems.map((i) => i.category)));

  return (
    <div style={{ maxWidth: 1360, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top: Vehicle Mass & Ballast Calculator */}
      <div className="card">
        <h2 className="card-title">
          <span>整车配重与前后轴荷自动核验器（Euro NCAP ±1% 总质量 / ±5% 轴荷分配要求）</span>
          <span className={`badge ${massEval.allPassed ? 'badge-valid' : 'badge-retest'}`}>
            {massEval.allPassed ? '✓ 配重与油量合格' : '待完善 / 需调整'}
          </span>
        </h2>
        <div className="form-grid">
          {numField('fuelPct', '当前燃油/油箱液位', '%，要求≥90%')}
          {numField('unladenFrontKg', '空载整备前轴荷', 'kg')}
          {numField('unladenRearKg', '空载整备后轴荷', 'kg')}
          {numField('driverPlusEquipKg', '驾驶员 + 车内测试设备总重', 'kg')}
          {numField('testedFrontKg', '测试状态前轴荷(含人+设备+配重)', 'kg')}
          {numField('testedRearKg', '测试状态后轴荷(含人+设备+配重)', 'kg')}
          {numField('coldTyrePressureFrontBar', '前轮冷态胎压', 'bar')}
          {numField('coldTyrePressureRearBar', '后轮冷态胎压', 'bar')}
        </div>
        <div
          style={{
            marginTop: 10,
            padding: '8px 12px',
            borderRadius: 6,
            background: massEval.allPassed ? '#dcfce7' : '#fef3c7',
            color: massEval.allPassed ? '#166534' : '#92400e',
            fontSize: 12.5,
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div>
            {massEval.unladenTotalKg !== undefined && (
              <span style={{ marginRight: 16 }}>
                空载整备总质量: <strong>{massEval.unladenTotalKg.toFixed(1)} kg</strong>
              </span>
            )}
            {massEval.requiredBallastKg !== undefined && (
              <span style={{ marginRight: 16 }}>
                需加配重砝码: <strong>{massEval.requiredBallastKg.toFixed(1)} kg</strong>（补足 200 kg 车内载荷）
              </span>
            )}
            {massEval.targetTestedTotalKg !== undefined && (
              <span style={{ marginRight: 16 }}>
                目标测试总质量: <strong>{massEval.targetTestedTotalKg.toFixed(1)} kg</strong>
              </span>
            )}
            {massEval.actualTestedTotalKg !== undefined && (
              <span>
                实测总质量: <strong>{massEval.actualTestedTotalKg.toFixed(1)} kg</strong>（偏差{' '}
                {massEval.totalMassDiffPct?.toFixed(2)}%，前轴占比差 {massEval.frontDistDiffPct?.toFixed(2)}%）
              </span>
            )}
          </div>
          <div>{massEval.messages.join(' ｜ ')}</div>
        </div>
      </div>

      {/* Middle: Pre-test Checklist with Photo Evidence */}
      <div className="card">
        <h2 className="card-title">
          <span>
            测前准备工作与场地条件核查清单（已勾选{' '}
            {protocol.prepItems.filter((i) => snapshot.prep.items[i.id]?.checked).length} / {protocol.prepItems.length}）
          </span>
        </h2>

        {categories.map((cat) => (
          <div key={cat} style={{ marginBottom: 14 }}>
            <h3 style={{ margin: '6px 0 8px 0', fontSize: 13.5, color: '#0f4c81', borderBottom: '1px solid #e2e8f0', paddingBottom: 4 }}>
              {cat}
            </h3>
            {protocol.prepItems
              .filter((i) => i.category === cat)
              .map((item) => {
                const st = snapshot.prep.items[item.id] || { checked: false, photoRelPaths: [] };
                return (
                  <div
                    key={item.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(280px, 1.4fr) 140px minmax(180px, 1fr) auto',
                      gap: 10,
                      alignItems: 'center',
                      padding: '8px 10px',
                      borderBottom: '1px solid #f1f5f9',
                      background: st.checked ? '#f8fafc' : '#fff',
                    }}
                  >
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={st.checked}
                        onChange={(e) => toggleItem(item.id, e.target.checked)}
                        style={{ marginTop: 3 }}
                      />
                      <div>
                        <div style={{ fontWeight: 700 }}>{item.title}</div>
                        <div style={{ fontSize: 12, color: '#475569' }}>{item.requirement}</div>
                      </div>
                    </label>

                    <div>
                      {item.hasNumeric && (
                        <input
                          className="input"
                          placeholder={`实测值 (${item.unit})`}
                          defaultValue={st.numericValue || ''}
                          onBlur={(e) => updateItemField(item.id, { numericValue: e.target.value })}
                        />
                      )}
                    </div>

                    <div>
                      <input
                        className="input"
                        placeholder="检查备注（选填）"
                        defaultValue={st.note || ''}
                        onBlur={(e) => updateItemField(item.id, { note: e.target.value })}
                      />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button className="btn btn-sm" onClick={() => handleUploadPhoto(item.id)}>
                        <Camera size={13} /> 留存照片 ({(st.photoRelPaths || []).length})
                      </button>
                      {(st.photoRelPaths || []).map((rel) =>
                        photoUrls[rel] ? (
                          <img
                            key={rel}
                            src={photoUrls[rel]}
                            alt="evidence"
                            style={{ width: 32, height: 32, objectFit: 'cover', borderRadius: 4, border: '1px solid #cbd5e1', cursor: 'pointer' }}
                            onClick={() => window.open(photoUrls[rel], '_blank')}
                          />
                        ) : null
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        ))}
      </div>

      {/* Bottom: 30-Minute Environment Log Table */}
      <div className="card">
        <h2 className="card-title">
          <span>场地天气与照度记录台账（协议要求：每次测试开始或至少每 30 分钟记录一次）</span>
          <button className="btn btn-primary btn-sm" onClick={onOpenEnvModal}>
            <Plus size={14} /> 新增环境记录
          </button>
        </h2>

        {snapshot.envLogs.length === 0 ? (
          <div style={{ color: '#64748b', fontSize: 12.5 }}>尚未录入环境记录，点击右上角“新增环境记录”录入第一条数据。</div>
        ) : (
          <table className="tol-table">
            <thead>
              <tr>
                <th>记录时间</th>
                <th>气温 (°C)</th>
                <th>路温 (°C)</th>
                <th>风速 / 风向</th>
                <th>照度 (Lux)</th>
                <th>模式</th>
                <th>判定</th>
                <th>备注 / 超限项</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.envLogs.map((env) => (
                <tr key={env.id}>
                  <td>{env.recordedAt.replace('T', ' ').slice(0, 19)}</td>
                  <td>{env.ambientTempC}</td>
                  <td>{env.trackTempC}</td>
                  <td>
                    {env.windSpeedMps} m/s ({env.windDirection})
                  </td>
                  <td>{env.illuminationLux}</td>
                  <td>{env.isNightMode ? '夜间' : '白天'}</td>
                  <td>
                    {env.passed ? (
                      <span className="badge badge-valid">
                        <CheckCircle2 size={12} /> 合格
                      </span>
                    ) : (
                      <span className="badge badge-invalid">
                        <AlertTriangle size={12} /> 超限
                      </span>
                    )}
                  </td>
                  <td>{[...env.issues, env.note || ''].filter(Boolean).join('；') || '—'}</td>
                  <td>
                    <button
                      className="btn btn-sm"
                      onClick={async () => {
                        const updated = await window.encapApi.deleteEnvLog(env.id);
                        onSnapshotChange(updated);
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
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
