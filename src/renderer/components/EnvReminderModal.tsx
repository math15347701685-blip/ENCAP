import React, { useState } from 'react';
import type { ProtocolDef } from '../../shared/types';

interface Props {
  open: boolean;
  onClose: () => void;
  protocol: ProtocolDef;
  onSubmit: (entry: {
    recordedAt: string;
    ambientTempC: number;
    trackTempC: number;
    windSpeedMps: number;
    windDirection: string;
    illuminationLux: number;
    isNightMode: boolean;
    noPrecipitation: boolean;
    visibilityOk: boolean;
    note?: string;
  }) => Promise<void>;
}

export const EnvReminderModal: React.FC<Props> = ({ open, onClose, protocol, onSubmit }) => {
  const [ambientTempC, setAmbientTempC] = useState('22');
  const [trackTempC, setTrackTempC] = useState('28');
  const [windSpeedMps, setWindSpeedMps] = useState('2.5');
  const [windDirection, setWindDirection] = useState('NE');
  const [illuminationLux, setIlluminationLux] = useState('15000');
  const [isNightMode, setIsNightMode] = useState(false);
  const [noPrecipitation, setNoPrecipitation] = useState(true);
  const [visibilityOk, setVisibilityOk] = useState(true);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const lim = protocol.envLimits;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSubmit({
        recordedAt: new Date().toISOString(),
        ambientTempC: parseFloat(ambientTempC) || 0,
        trackTempC: parseFloat(trackTempC) || 0,
        windSpeedMps: parseFloat(windSpeedMps) || 0,
        windDirection: windDirection.trim() || '—',
        illuminationLux: parseFloat(illuminationLux) || 0,
        isNightMode,
        noPrecipitation,
        visibilityOk,
        note: note.trim() || undefined,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <h3 style={{ margin: '0 0 6px 0' }}>记录场地环境参数（Euro NCAP 每 30 分钟要求）</h3>
        <p style={{ margin: '0 0 12px 0', fontSize: 12, color: '#475569' }}>
          限值：气温 ({lim.tempMinC}, {lim.tempMaxC}) °C ｜ 风速 &lt; {lim.windMaxMps} m/s ｜ 日间照度 &gt;{' '}
          {lim.dayLuxMin} lux ｜ 无降水 &amp; 能见度 &gt; {lim.visibilityMinKm} km
        </p>
        <form onSubmit={handleSave}>
          <div className="form-grid">
            <div>
              <label className="field-label">环境气温 (°C)</label>
              <input className="input" type="number" step="0.1" value={ambientTempC} onChange={(e) => setAmbientTempC(e.target.value)} required />
            </div>
            <div>
              <label className="field-label">路面温度 (°C)</label>
              <input className="input" type="number" step="0.1" value={trackTempC} onChange={(e) => setTrackTempC(e.target.value)} required />
            </div>
            <div>
              <label className="field-label">风速 (m/s)</label>
              <input className="input" type="number" step="0.1" value={windSpeedMps} onChange={(e) => setWindSpeedMps(e.target.value)} required />
            </div>
            <div>
              <label className="field-label">风向</label>
              <input className="input" value={windDirection} onChange={(e) => setWindDirection(e.target.value)} placeholder="如 NE / 45°" />
            </div>
            <div>
              <label className="field-label">环境照度 (Lux)</label>
              <input className="input" type="number" step="1" value={illuminationLux} onChange={(e) => setIlluminationLux(e.target.value)} required />
            </div>
            <div>
              <label className="field-label">照明工况</label>
              <select className="select" value={isNightMode ? 'night' : 'day'} onChange={(e) => setIsNightMode(e.target.value === 'night')}>
                <option value="day">白天测试 (&gt;2000 lux)</option>
                <option value="night">夜间测试 (CA 101)</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 18, margin: '12px 0' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="checkbox" checked={noPrecipitation} onChange={(e) => setNoPrecipitation(e.target.checked)} />
              路面干燥无降水
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="checkbox" checked={visibilityOk} onChange={(e) => setVisibilityOk(e.target.checked)} />
              能见度 &gt; 1 km 且无直射顺/逆光
            </label>
          </div>

          <div>
            <label className="field-label">备注（选填）</label>
            <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="如：多云均匀光照" />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
            <button type="button" className="btn" onClick={onClose}>
              稍后记录
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              保存环境记录
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
