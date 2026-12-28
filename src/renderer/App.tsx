import React, { useEffect, useMemo, useState } from 'react';
import {
  FolderKanban,
  ClipboardCheck,
  PlaySquare,
  Inbox,
  BarChart3,
  ThermometerSun,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import type { ProjectSnapshot, ProtocolDef } from '../shared/types';
import { ProjectsPage } from './pages/ProjectsPage';
import { PrepPage } from './pages/PrepPage';
import { ExecutionPage } from './pages/ExecutionPage';
import { UnclaimedPage } from './pages/UnclaimedPage';
import { ExportPage } from './pages/ExportPage';
import { EnvReminderModal } from './components/EnvReminderModal';

type NavTab = 'projects' | 'prep' | 'exec' | 'unclaimed' | 'export';

export const App: React.FC = () => {
  const [protocols, setProtocols] = useState<ProtocolDef[]>([]);
  const [snapshot, setSnapshot] = useState<ProjectSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('projects');
  const [envModalOpen, setEnvModalOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([window.encapApi.listProtocols(), window.encapApi.getSnapshot()])
      .then(([protos, snap]) => {
        setProtocols(protos);
        setSnapshot(snap);
        if (snap) setActiveTab('exec');
      })
      .finally(() => setLoading(false));

    const unsub = window.encapApi.onSnapshotUpdated((nextSnap) => {
      setSnapshot(nextSnap);
    });
    return () => unsub();
  }, []);

  // Heartbeat every 30s to evaluate the 30-minute environment log timer
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const activeProtocol = useMemo(() => {
    if (!protocols.length) return null;
    if (snapshot) {
      return protocols.find((p) => p.protocolId === snapshot.config.protocolId) || protocols[0];
    }
    return protocols[0];
  }, [protocols, snapshot]);

  const warningReasons = useMemo(() => {
    if (!snapshot || !activeProtocol) return [];
    const reasons: string[] = [];

    const checkedCount = activeProtocol.prepItems.filter(
      (i) => snapshot.prep.items[i.id]?.checked
    ).length;
    if (checkedCount < activeProtocol.prepItems.length) {
      reasons.push(`测前准备核查已完成 ${checkedCount}/${activeProtocol.prepItems.length} 项`);
    }

    const intervalMin = snapshot.config.envIntervalMinutes || 30;
    if (snapshot.envLogs.length === 0) {
      reasons.push(`尚未录入场地天气与照度记录（协议要求每 ${intervalMin} 分钟记录一次）`);
    } else {
      const latest = snapshot.envLogs[0];
      const elapsedMin = Math.floor((nowMs - Date.parse(latest.recordedAt)) / 60_000);
      if (elapsedMin >= intervalMin) {
        reasons.push(`距上次场地环境记录已过去 ${elapsedMin} 分钟（超过 ${intervalMin} 分钟间隔要求）`);
      } else if (!latest.passed) {
        reasons.push(`最近一次场地环境记录存在超限项（${latest.issues.join('；')}）`);
      }
    }

    return reasons;
  }, [snapshot, activeProtocol, nowMs]);

  const handleProjectLoaded = (nextSnap: ProjectSnapshot) => {
    const wasEmpty = snapshot === null;
    setSnapshot(nextSnap);
    if (wasEmpty) {
      setActiveTab('exec');
    }
  };

  if (loading) {
    return (
      <div style={{ padding: 32, textAlign: 'center', color: '#475569' }}>
        正在加载 Euro NCAP 协议库与工作台...
      </div>
    );
  }

  const hasWarningBanner = Boolean(snapshot && warningReasons.length > 0);

  return (
    <div className="app-shell">
      {/* Top Navigation Bar */}
      <header className="topbar">
        <div className="topbar-brand">
          <span className="brand-badge">Euro NCAP</span>
          <span>ADAS 测试执行与数据梳理工作台</span>
          {snapshot && (
            <span
              style={{
                fontSize: 12,
                fontWeight: 500,
                color: '#94a3b8',
                marginLeft: 8,
                borderLeft: '1px solid #334155',
                paddingLeft: 10,
              }}
            >
              当前项目：<strong style={{ color: '#e2e8f0' }}>{snapshot.config.projectName}</strong> (
              {snapshot.config.protocolId} / 前缀 <code>{snapshot.config.projectTag}</code>)
            </span>
          )}
        </div>

        <nav className="topbar-nav">
          <button
            className={`nav-tab ${activeTab === 'projects' ? 'active' : ''}`}
            onClick={() => setActiveTab('projects')}
          >
            <FolderKanban size={15} /> 项目与范围
          </button>

          <button
            className={`nav-tab ${activeTab === 'prep' ? 'active' : ''}`}
            onClick={() => snapshot && setActiveTab('prep')}
            disabled={!snapshot}
            style={{ opacity: snapshot ? 1 : 0.45 }}
          >
            <ClipboardCheck size={15} /> 测前准备与环境
          </button>

          <button
            className={`nav-tab ${activeTab === 'exec' ? 'active' : ''}`}
            onClick={() => snapshot && setActiveTab('exec')}
            disabled={!snapshot}
            style={{ opacity: snapshot ? 1 : 0.45 }}
          >
            <PlaySquare size={15} /> 用例执行台
          </button>

          <button
            className={`nav-tab ${activeTab === 'unclaimed' ? 'active' : ''}`}
            onClick={() => snapshot && setActiveTab('unclaimed')}
            disabled={!snapshot}
            style={{ opacity: snapshot ? 1 : 0.45 }}
          >
            <Inbox size={15} /> 待认领队列
            {snapshot && snapshot.unclaimed.length > 0 && (
              <span className="nav-pill">{snapshot.unclaimed.length}</span>
            )}
          </button>

          <button
            className={`nav-tab ${activeTab === 'export' ? 'active' : ''}`}
            onClick={() => snapshot && setActiveTab('export')}
            disabled={!snapshot}
            style={{ opacity: snapshot ? 1 : 0.45 }}
          >
            <BarChart3 size={15} /> 总览与导出
          </button>
        </nav>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {snapshot && (
            <>
              <button
                className="btn btn-sm btn-amber"
                onClick={() => setEnvModalOpen(true)}
                title="随时记录一次当前场地气温、风速与照度"
              >
                <ThermometerSun size={14} /> +环境记录
              </button>
              <button
                className="btn btn-sm"
                style={{ background: '#1e293b', color: '#e2e8f0', borderColor: '#334155' }}
                onClick={async () => {
                  const updated = await window.encapApi.rescanFolder();
                  setSnapshot(updated);
                }}
                title="重新扫描数据目录"
              >
                <RefreshCw size={13} />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Non-blocking Amber Compliance Reminder Banner */}
      {hasWarningBanner && (
        <div className="warning-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={15} />
            <span>合规提醒（不阻塞执行）：{warningReasons.join(' ｜ ')}</span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {activeTab !== 'prep' && (
              <button className="btn btn-sm" onClick={() => setActiveTab('prep')}>
                前往测前准备清单
              </button>
            )}
            <button className="btn btn-sm btn-amber" onClick={() => setEnvModalOpen(true)}>
              立即录入环境参数
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main
        className="main-area"
        style={activeTab === 'exec' && snapshot ? { overflow: 'hidden', padding: '12px 14px' } : undefined}
      >
        {activeTab === 'projects' && (
          <ProjectsPage
            protocols={protocols}
            snapshot={snapshot}
            onProjectLoaded={handleProjectLoaded}
          />
        )}

        {activeTab === 'prep' && snapshot && activeProtocol && (
          <PrepPage
            protocol={activeProtocol}
            snapshot={snapshot}
            onSnapshotChange={setSnapshot}
            onOpenEnvModal={() => setEnvModalOpen(true)}
          />
        )}

        {activeTab === 'exec' && snapshot && activeProtocol && (
          <ExecutionPage
            protocol={activeProtocol}
            snapshot={snapshot}
            hasWarningBanner={hasWarningBanner}
            onSnapshotChange={setSnapshot}
          />
        )}

        {activeTab === 'unclaimed' && snapshot && activeProtocol && (
          <UnclaimedPage
            protocol={activeProtocol}
            snapshot={snapshot}
            onSnapshotChange={setSnapshot}
          />
        )}

        {activeTab === 'export' && snapshot && activeProtocol && (
          <ExportPage
            protocol={activeProtocol}
            snapshot={snapshot}
            onSnapshotChange={setSnapshot}
          />
        )}
      </main>

      {/* Environment Log Quick Modal */}
      {snapshot && activeProtocol && (
        <EnvReminderModal
          open={envModalOpen}
          onClose={() => setEnvModalOpen(false)}
          protocol={activeProtocol}
          onSubmit={async (entry) => {
            const updated = await window.encapApi.addEnvLog(entry);
            setSnapshot(updated);
            setNowMs(Date.now());
          }}
        />
      )}
    </div>
  );
};
