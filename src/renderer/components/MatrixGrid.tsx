import React from 'react';
import type { RunRecord, ScenarioDef, TestCaseDef } from '../../shared/types';

interface Props {
  scenario: ScenarioDef;
  cases: TestCaseDef[];
  runsByCase: Map<string, RunRecord[]>;
  selectedScopeSet: Set<string>;
  activeCaseKey: string | null;
  onSelectCase: (caseKey: string) => void;
  scopeEditMode?: boolean;
  onToggleScopeCase?: (caseKey: string) => void;
}

export const MatrixGrid: React.FC<Props> = ({
  scenario,
  cases,
  runsByCase,
  selectedScopeSet,
  activeCaseKey,
  onSelectCase,
  scopeEditMode = false,
  onToggleScopeCase,
}) => {
  const cellMap = new Map<string, TestCaseDef>();
  for (const c of cases) {
    cellMap.set(`${c.rowLabel}__${c.colLabel}`, c);
  }

  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="matrix-table">
        <thead>
          <tr>
            <th>{scenario.rowAxisLabel}</th>
            {scenario.colHeaders.map((col) => (
              <th key={col}>{col}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {scenario.rowHeaders.map((row) => (
            <tr key={row}>
              <td style={{ fontWeight: 600, background: '#f8fafc', whiteSpace: 'nowrap', textAlign: 'left' }}>{row}</td>
              {scenario.colHeaders.map((col) => {
                const tc = cellMap.get(`${row}__${col}`);
                if (!tc) {
                  return (
                    <td key={col} className="m-na">
                      N/A
                    </td>
                  );
                }
                const inScope = selectedScopeSet.has(tc.caseKey);
                const runs = runsByCase.get(tc.caseKey) || [];
                const hasValid = runs.some((r) => r.status === 'valid');
                const hasRetestOrInvalid = !hasValid && runs.some((r) => r.status === 'retest' || r.status === 'invalid');
                const hasSkipped = !hasValid && !hasRetestOrInvalid && runs.some((r) => r.status === 'skipped');

                const classes = [
                  'm-cell',
                  tc.rangeType === 'Standard' ? 'std' : 'ext',
                  !inScope ? 'out-scope' : '',
                  hasValid ? 'done' : hasRetestOrInvalid ? 'retest' : hasSkipped ? 'skipped' : '',
                  activeCaseKey === tc.caseKey ? 'selected' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                const label = scopeEditMode
                  ? inScope
                    ? '✓'
                    : ''
                  : hasValid
                  ? `✓${runs.length > 1 ? runs.length : ''}`
                  : hasRetestOrInvalid
                  ? '!'
                  : hasSkipped
                  ? '—'
                  : tc.isCornerCase
                  ? 'CC'
                  : '';

                return (
                  <td
                    key={col}
                    className={classes}
                    title={`${tc.summaryZh}${inScope ? '' : '（未纳入当前外包范围）'}`}
                    onClick={() => {
                      if (scopeEditMode && onToggleScopeCase) {
                        onToggleScopeCase(tc.caseKey);
                      } else {
                        onSelectCase(tc.caseKey);
                      }
                    }}
                  >
                    {label}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
