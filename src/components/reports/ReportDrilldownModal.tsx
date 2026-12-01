import React from 'react';
import { Download, Printer, X } from 'lucide-react';
import { downloadCsvFile } from './reportExports';

export interface DrilldownDataset {
  title: string;
  subtitle?: string;
  filename: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  summaryMetrics?: Array<{ label: string; value: string }>;
}

export interface ReportDrilldownModalProps {
  dataset: DrilldownDataset | null;
  onClose: () => void;
}

export default function ReportDrilldownModal({
  dataset,
  onClose,
}: ReportDrilldownModalProps) {
  if (!dataset) return null;

  return (
    <div className="modal-bg printable-modal-overlay" style={{ zIndex: 1150 }}>
      <div
        className="record-modal printable-modal-card"
        style={{
          maxWidth: '1040px',
          width: '96vw',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div
          className="no-print"
          style={{
            padding: '14px 20px',
            background: '#0f3661',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>{dataset.title}</h2>
            {dataset.subtitle && (
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#cbd5e1' }}>
                {dataset.subtitle}
              </p>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={() => downloadCsvFile(dataset.filename, dataset.headers, dataset.rows)}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: '1px solid rgba(255,255,255,0.3)',
                background: 'rgba(255,255,255,0.12)',
                color: '#fff',
                fontWeight: 600,
                fontSize: '12px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                cursor: 'pointer',
              }}
            >
              <Download size={14} /> CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: 'none',
                background: '#16a34a',
                color: '#fff',
                fontWeight: 700,
                fontSize: '12px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                cursor: 'pointer',
              }}
            >
              <Printer size={14} /> Print / PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              style={{
                background: 'rgba(255,255,255,0.14)',
                border: 'none',
                color: '#fff',
                borderRadius: '8px',
                width: '32px',
                height: '32px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="printable-content" style={{ padding: '18px 22px', overflowY: 'auto', flex: 1 }}>
          <div style={{ marginBottom: '12px', borderBottom: '1px solid #e2e8f0', paddingBottom: '10px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
              St. John&apos;s English School · Detailed Audit View
            </div>
            <h3 style={{ margin: '2px 0 0', fontSize: '17px', fontWeight: 800, color: '#0f172a' }}>
              {dataset.title}
            </h3>
            {dataset.subtitle && (
              <div style={{ fontSize: '12px', color: '#475569' }}>{dataset.subtitle}</div>
            )}
          </div>

          {dataset.summaryMetrics && dataset.summaryMetrics.length > 0 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: '10px',
                marginBottom: '14px',
              }}
            >
              {dataset.summaryMetrics.map((m) => (
                <div
                  key={m.label}
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '10px 12px',
                  }}
                >
                  <div style={{ fontSize: '11px', fontWeight: 600, color: '#64748b' }}>{m.label}</div>
                  <div style={{ fontSize: '16px', fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
                    {m.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="table-wrap" style={{ border: '1px solid #e2e8f0', borderRadius: '10px' }}>
            <table>
              <thead>
                <tr>
                  {dataset.headers.map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dataset.rows.length === 0 ? (
                  <tr>
                    <td colSpan={dataset.headers.length} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>
                      No underlying records matched this drill-down criteria.
                    </td>
                  </tr>
                ) : (
                  dataset.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {String(cell ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
