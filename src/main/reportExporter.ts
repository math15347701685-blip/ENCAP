import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { evaluateVehicleMass } from '../shared/kpi';
import type { ProjectStore } from './projectStore';

export class ReportExporter {
  constructor(private readonly store: ProjectStore) {}

  async exportAll(): Promise<{ xlsxPath: string; csvPath: string; missingCount: number }> {
    const snap = this.store.getSnapshot();
    if (!snap) throw new Error('尚未打开项目');
    const proto = this.store.getProtocol(snap.config.protocolId);
    const reportsDir = path.join(this.store.getMetaDir(), 'reports');
    fs.mkdirSync(reportsDir, { recursive: true });

    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const xlsxPath = path.join(reportsDir, `${snap.config.projectTag}_测试汇总_${ts}.xlsx`);
    const csvPath = path.join(reportsDir, `${snap.config.projectTag}_文件索引_${ts}.csv`);

    const selectedSet = new Set(snap.config.selectedCaseKeys);
    const scopedCases = proto.cases.filter((c) => selectedSet.has(c.caseKey));
    const runsByCase = new Map<string, typeof snap.runs>();
    for (const r of snap.runs) {
      const list = runsByCase.get(r.caseKey) || [];
      list.push(r);
      runsByCase.set(r.caseKey, list);
    }

    let completedCount = 0;
    let retestCount = 0;
    let skippedCount = 0;
    let missingCount = 0;
    const missingLines: string[] = [];

    for (const r of snap.runs) {
      for (const f of r.files) {
        if (!fs.existsSync(path.join(snap.config.dataRootDir, f.relPath))) {
          missingCount++;
          missingLines.push(`${r.caseKey}\t${r.runNo}\t${f.relPath}`);
        }
      }
    }

    for (const c of scopedCases) {
      const list = runsByCase.get(c.caseKey) || [];
      if (list.some((r) => r.status === 'valid')) completedCount++;
      else if (list.some((r) => r.status === 'retest' || r.status === 'invalid')) retestCount++;
      else if (list.some((r) => r.status === 'skipped')) skippedCount++;
    }

    const wb = new ExcelJS.Workbook();
    wb.creator = 'ENCAP Test Runner';
    wb.created = new Date();

    // Sheet 1: 总览统计
    const ws1 = wb.addWorksheet('1_总览统计');
    ws1.columns = [
      { header: '项目指标', key: 'k', width: 32 },
      { header: '数值 / 内容', key: 'v', width: 58 },
    ];
    const massRes = evaluateVehicleMass(snap.prep.mass);
    const summaryRows = [
      ['项目名称', snap.config.projectName],
      ['项目标签 (ProjectTag)', snap.config.projectTag],
      ['被测车型', snap.config.vehicleModel || '—'],
      ['软件版本', snap.config.softwareVersion || '—'],
      ['测试日期', snap.config.testDate],
      ['执行团队 / 外包方', snap.config.vendorTeam || '—'],
      ['适用协议', `${proto.titleZh} (${proto.version})`],
      ['数据根目录', snap.config.dataRootDir],
      ['外包范围内总用例数', scopedCases.length],
      ['已完成（有效 Run）用例数', completedCount],
      ['待复测 / 仅无效 Run 用例数', retestCount],
      ['已跳过用例数', skippedCount],
      ['未执行用例数', Math.max(0, scopedCases.length - completedCount - retestCount - skippedCount)],
      ['完成覆盖率', scopedCases.length ? `${((completedCount / scopedCases.length) * 100).toFixed(1)}%` : '0%'],
      ['总记录 Run 次数', snap.runs.length],
      ['待认领队列未绑定文件数', snap.unclaimed.length],
      ['缺失/断链文件数', missingCount],
      ['车辆配重与轴荷核验', massRes.messages.join('；')],
      ['环境记录条数（合格/总计）', `${snap.envLogs.filter((e) => e.passed).length} / ${snap.envLogs.length}`],
    ];
    for (const [k, v] of summaryRows) ws1.addRow({ k, v });
    this.styleHeader(ws1);

    // Sheet 2: 用例执行汇总
    const ws2 = wb.addWorksheet('2_用例执行汇总');
    ws2.columns = [
      { header: '场景', key: 'scen', width: 14 },
      { header: '范围', key: 'range', width: 12 },
      { header: '功能', key: 'fn', width: 9 },
      { header: 'VUT 车速', key: 'vut', width: 12 },
      { header: '目标车速', key: 'tgt', width: 12 },
      { header: '撞击位置/重叠率', key: 'il', width: 16 },
      { header: '昼/夜', key: 'light', width: 8 },
      { header: 'CornerCase', key: 'cc', width: 11 },
      { header: '当前状态', key: 'status', width: 14 },
      { header: '最新有效 Run', key: 'runNo', width: 13 },
      { header: '关联文件数', key: 'fCount', width: 11 },
      { header: '主文件相对路径', key: 'mainFile', width: 48 },
      { header: '实测 Vimpact', key: 'vImp', width: 13 },
      { header: '实测 Vrel/Vred', key: 'vRel', width: 14 },
      { header: '实测 FCW TTC', key: 'ttc', width: 13 },
      { header: '自动色档', key: 'colour', width: 12 },
      { header: '备注', key: 'note', width: 28 },
    ];
    for (const c of scopedCases) {
      const list = runsByCase.get(c.caseKey) || [];
      const best =
        [...list].reverse().find((r) => r.status === 'valid') ??
        [...list].reverse()[0];
      const statusZh = !best
        ? '未执行'
        : best.status === 'valid'
        ? '已完成(有效)'
        : best.status === 'retest'
        ? '待复测'
        : best.status === 'invalid'
        ? '无效'
        : '跳过';
      ws2.addRow({
        scen: c.scenarioCode,
        range: c.rangeType,
        fn: c.funcType,
        vut: `${c.vutSpeed} km/h`,
        tgt: `${c.targetSpeed} km/h`,
        il: c.impactLocation,
        light: c.light,
        cc: c.isCornerCase ? 'Yes' : 'No',
        status: statusZh,
        runNo: best?.runNo ?? '—',
        fCount: best?.files.length ?? 0,
        mainFile: best?.files[0]?.relPath ?? '—',
        vImp: best?.metrics.vImpact ?? '',
        vRel: best?.metrics.vRelImpact ?? best?.metrics.vReduction ?? '',
        ttc: best?.metrics.fcwTtc ?? '',
        colour: best?.computedColour ?? '',
        note: best?.metrics.notes ?? best?.invalidReason ?? '',
      });
    }
    this.styleHeader(ws2);

    // Sheet 3: 全部 Run 与文件明细
    const ws3 = wb.addWorksheet('3_全部Run与文件明细');
    ws3.columns = [
      { header: '用例 Key', key: 'caseKey', width: 42 },
      { header: 'Run 序号', key: 'runNo', width: 10 },
      { header: '鲁棒性层', key: 'rob', width: 12 },
      { header: 'Run 状态', key: 'status', width: 12 },
      { header: '无效原因', key: 'reason', width: 20 },
      { header: '文件名', key: 'fileName', width: 42 },
      { header: '相对路径', key: 'relPath', width: 52 },
      { header: '文件大小(KB)', key: 'kb', width: 14 },
      { header: '来源', key: 'src', width: 14 },
      { header: '文件存在', key: 'exists', width: 10 },
    ];

    const csvLines: string[] = [
      'CaseKey,RunNo,Robustness,Status,InvalidReason,FileName,RelativePath,SizeBytes,Source,Exists',
    ];
    for (const r of snap.runs) {
      if (r.files.length === 0) {
        ws3.addRow({
          caseKey: r.caseKey,
          runNo: r.runNo,
          rob: r.robustnessCode ?? '',
          status: r.status,
          reason: r.invalidReason ?? '',
          fileName: '(无文件手动记录)',
          relPath: '',
          kb: 0,
          src: 'manual',
          exists: '—',
        });
      }
      for (const f of r.files) {
        const exists = fs.existsSync(path.join(snap.config.dataRootDir, f.relPath));
        ws3.addRow({
          caseKey: r.caseKey,
          runNo: r.runNo,
          rob: r.robustnessCode ?? '',
          status: r.status,
          reason: r.invalidReason ?? '',
          fileName: f.fileName,
          relPath: f.relPath,
          kb: +(f.sizeBytes / 1024).toFixed(1),
          src: f.source,
          exists: exists ? 'OK' : 'MISSING',
        });
        csvLines.push(
          [
            r.caseKey,
            r.runNo,
            r.robustnessCode ?? '',
            r.status,
            `"${(r.invalidReason ?? '').replace(/"/g, '""')}"`,
            `"${f.fileName.replace(/"/g, '""')}"`,
            `"${f.relPath.replace(/"/g, '""')}"`,
            f.sizeBytes,
            f.source,
            exists ? 'OK' : 'MISSING',
          ].join(',')
        );
      }
    }
    this.styleHeader(ws3);

    // Sheet 4: 测前准备与环境日志
    const ws4 = wb.addWorksheet('4_测前准备与环境日志');
    ws4.columns = [
      { header: '类别 / 时间', key: 'c1', width: 24 },
      { header: '检查项 / 指标', key: 'c2', width: 34 },
      { header: '状态 / 数值', key: 'c3', width: 26 },
      { header: '照片 / 问题备注', key: 'c4', width: 46 },
    ];
    for (const item of proto.prepItems) {
      const st = snap.prep.items[item.id];
      ws4.addRow({
        c1: `[准备] ${item.category}`,
        c2: item.title,
        c3: st?.checked ? `已勾选 ${st.numericValue ? '(' + st.numericValue + (item.unit || '') + ')' : ''}` : '未勾选',
        c4: [...(st?.photoRelPaths || []), st?.note || ''].filter(Boolean).join(' | '),
      });
    }
    for (const env of snap.envLogs) {
      ws4.addRow({
        c1: `[环境] ${env.recordedAt.replace('T', ' ').slice(0, 19)}`,
        c2: `气温 ${env.ambientTempC}°C / 路温 ${env.trackTempC}°C / 风 ${env.windSpeedMps}m/s (${env.windDirection}) / ${env.illuminationLux} lux`,
        c3: env.passed ? '合格 (PASS)' : '超限 (WARN)',
        c4: [...env.issues, env.note || ''].filter(Boolean).join('；'),
      });
    }
    this.styleHeader(ws4);

    await wb.xlsx.writeFile(xlsxPath);
    fs.writeFileSync(csvPath, '\uFEFF' + csvLines.join('\r\n'), 'utf8');

    if (missingLines.length > 0) {
      fs.writeFileSync(path.join(reportsDir, `missing_files_${ts}.txt`), missingLines.join('\r\n'), 'utf8');
    }

    return { xlsxPath, csvPath, missingCount };
  }

  private styleHeader(ws: ExcelJS.Worksheet): void {
    const hdr = ws.getRow(1);
    hdr.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    hdr.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
    hdr.alignment = { vertical: 'middle', horizontal: 'center' };
    hdr.height = 22;
  }
}
