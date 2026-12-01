import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  RefreshCw,
  AlertTriangle,
  X,
} from 'lucide-react';
import { ACADEMIC_YEAR_OPTIONS, getCurrentAcademicYear } from '../../lib/academicYear';
import { saveBatchDocuments, logActivity } from '../../lib/supabase';
import { STANDARD_CLASSES } from '../fee-collection/constants';

export interface ClassPromotionModalProps {
  isOpen: boolean;
  onClose: () => void;
  students: Array<Record<string, any>>;
  feeReceipts: Array<Record<string, any>>;
  classesList: string[];
  onPromoted: (updatedStudents: Array<Record<string, any>>) => void;
  setToast: (msg: string) => void;
}

const PROGRESSION_ORDER = [...STANDARD_CLASSES, 'Alumni'];

function suggestNextClass(currentClass: string): string {
  const norm = currentClass.trim().toUpperCase();
  const idx = PROGRESSION_ORDER.findIndex((c) => c.toUpperCase() === norm);
  if (idx >= 0 && idx < PROGRESSION_ORDER.length - 1) {
    return PROGRESSION_ORDER[idx + 1];
  }
  return 'Alumni';
}

function suggestNextAcademicYear(currentYear: string): string {
  const start = parseInt(String(currentYear || '').split('-')[0], 10);
  if (!isNaN(start)) {
    const nextStart = start + 1;
    return `${nextStart}-${String(nextStart + 1).slice(-2)}`;
  }
  return getCurrentAcademicYear();
}

export default function ClassPromotionModal({
  isOpen,
  onClose,
  students,
  feeReceipts,
  classesList,
  onPromoted,
  setToast,
}: ClassPromotionModalProps) {
  const allClasses = useMemo(() => {
    const merged = Array.from(new Set([...STANDARD_CLASSES, ...classesList]));
    return merged;
  }, [classesList]);

  const [sourceClass, setSourceClass] = useState<string>(allClasses[0] || 'PG');
  const [sourceYear, setSourceYear] = useState<string>(getCurrentAcademicYear());
  const [targetClass, setTargetClass] = useState<string>(suggestNextClass(allClasses[0] || 'PG'));
  const [targetYear, setTargetYear] = useState<string>(suggestNextAcademicYear(getCurrentAcademicYear()));
  const [targetSection, setTargetSection] = useState<string>('');
  const [keepInactiveExcluded, setKeepInactiveExcluded] = useState<boolean>(true);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);

  const eligibleStudents = useMemo(() => {
    return students.filter((s) => {
      const clsMatch = String(s.class_name || '').trim().toUpperCase() === sourceClass.trim().toUpperCase();
      const yrMatch = !sourceYear || String(s.academic_year || getCurrentAcademicYear()) === sourceYear;
      const activeOk = keepInactiveExcluded
        ? s.is_active !== false && s.student_status !== 'Left' && s.student_status !== 'Inactive' && s.student_status !== 'Alumni'
        : true;
      return clsMatch && yrMatch && activeOk;
    });
  }, [students, sourceClass, sourceYear, keepInactiveExcluded]);

  // Compute unpaid balance from existing fee receipts
  const dueByStudent = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of feeReceipts) {
      if (String(r.receipt_scope || '') === 'general') continue;
      const key = String(r.admission_no || r.student_id || '').trim().toUpperCase();
      if (!key) continue;
      const total = Number(r.total_payable ?? r.amount_due ?? 0);
      const paid = Number(r.amount_paid || 0);
      const due = Math.max(0, total - paid);
      map[key] = (map[key] || 0) + due;
    }
    return map;
  }, [feeReceipts]);

  const handleSourceClassChange = (val: string) => {
    setSourceClass(val);
    setTargetClass(suggestNextClass(val));
    setSelectedIds({});
  };

  const handleSourceYearChange = (val: string) => {
    setSourceYear(val);
    if (val) setTargetYear(suggestNextAcademicYear(val));
    setSelectedIds({});
  };

  const getKey = (s: Record<string, any>) => String(s.admission_no || s.student_id || '');

  const isSelected = (s: Record<string, any>) => {
    const k = getKey(s);
    return selectedIds[k] !== undefined ? selectedIds[k] : true;
  };

  const selectedList = useMemo(
    () => eligibleStudents.filter((s) => isSelected(s)),
    [eligibleStudents, selectedIds]
  );

  const toggleAll = (checked: boolean) => {
    const next: Record<string, boolean> = {};
    eligibleStudents.forEach((s) => {
      next[getKey(s)] = checked;
    });
    setSelectedIds(next);
  };

  const handlePromote = async () => {
    if (selectedList.length === 0) {
      setToast('Select at least one student to promote.');
      return;
    }
    setSubmitting(true);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const isAlumni = targetClass.toLowerCase() === 'alumni';

      const payloads = selectedList.map((s) => {
        let docParsed: Record<string, any> = {};
        if (typeof s.document_url === 'string' && s.document_url.trim().startsWith('{')) {
          try {
            docParsed = JSON.parse(s.document_url);
          } catch {}
        }
        const prevHistory = Array.isArray(docParsed.promotion_history)
          ? docParsed.promotion_history
          : [];
        const historyEntry = {
          date: todayIso,
          from_class: s.class_name || sourceClass,
          to_class: targetClass,
          from_year: s.academic_year || sourceYear,
          to_year: targetYear,
        };
        const updatedDoc = JSON.stringify({
          ...docParsed,
          father_photo_url: docParsed.father_photo_url || s.father_photo_url || '',
          mother_photo_url: docParsed.mother_photo_url || s.mother_photo_url || '',
          promotion_history: [historyEntry, ...prevHistory],
          updated_at: new Date().toISOString(),
        });

        return {
          ...s,
          previous_class: s.class_name || sourceClass,
          class_name: targetClass,
          section: targetSection.trim() || s.section || 'A',
          academic_year: targetYear,
          student_status: isAlumni ? 'Alumni' : 'Promoted',
          is_active: isAlumni ? false : true,
          document_url: updatedDoc,
          updated_at: new Date().toISOString(),
        };
      });

      const res = await saveBatchDocuments('student_master', 'admission_no', payloads);
      if (!res.success && res.error) {
        throw new Error(res.error);
      }

      await logActivity({
        action: `Promoted ${payloads.length} student(s) from ${sourceClass} (${sourceYear}) to ${targetClass} (${targetYear})`,
        module: 'student_master',
      });

      const byAdm = new Map(payloads.map((p) => [getKey(p), p]));
      const mergedAll = students.map((s) => byAdm.get(getKey(s)) || s);
      onPromoted(mergedAll);
      setToast(`Promoted ${payloads.length} student(s) to ${targetClass} (${targetYear})`);
      onClose();
    } catch (err: any) {
      setToast(err?.message || 'Promotion failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="modal-bg" style={{ zIndex: 1100 }}>
      <div
        className="record-modal"
        style={{
          maxWidth: '940px',
          width: '95vw',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            padding: '16px 22px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#0f3661',
            color: '#fff',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <GraduationCap size={22} />
            <div>
              <h2 style={{ margin: 0, fontSize: '17px', fontWeight: 700 }}>
                Student Class Promotion
              </h2>
              <p style={{ margin: 0, fontSize: '12px', color: '#cbd5e1' }}>
                Promote selected students to the next class and academic session
              </p>
            </div>
          </div>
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

        <div style={{ padding: '18px 22px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: '12px',
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '10px',
              padding: '14px',
            }}
          >
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600, color: '#334155' }}>
              <span>From Class</span>
              <select
                value={sourceClass}
                onChange={(e) => handleSourceClassChange(e.target.value)}
                style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff' }}
              >
                {allClasses.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600, color: '#334155' }}>
              <span>From Academic Session</span>
              <select
                value={sourceYear}
                onChange={(e) => handleSourceYearChange(e.target.value)}
                style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff' }}
              >
                <option value="">All Sessions</option>
                {ACADEMIC_YEAR_OPTIONS.map((yr) => (
                  <option key={yr} value={yr}>{yr}</option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600, color: '#1d4ed8' }}>
              <span>Promote To Class</span>
              <select
                value={targetClass}
                onChange={(e) => setTargetClass(e.target.value)}
                style={{ padding: '8px 10px', borderRadius: '8px', border: '1.5px solid #93c5fd', background: '#eff6ff', fontWeight: 700, color: '#1e40af' }}
              >
                {PROGRESSION_ORDER.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600, color: '#1d4ed8' }}>
              <span>New Academic Session</span>
              <select
                value={targetYear}
                onChange={(e) => setTargetYear(e.target.value)}
                style={{ padding: '8px 10px', borderRadius: '8px', border: '1.5px solid #93c5fd', background: '#eff6ff', fontWeight: 700, color: '#1e40af' }}
              >
                {ACADEMIC_YEAR_OPTIONS.map((yr) => (
                  <option key={yr} value={yr}>{yr}</option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600, color: '#334155' }}>
              <span>Section Override (Optional)</span>
              <input
                type="text"
                placeholder="Keep existing"
                value={targetSection}
                onChange={(e) => setTargetSection(e.target.value)}
                style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff' }}
              />
            </label>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#475569', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={keepInactiveExcluded}
                  onChange={(e) => setKeepInactiveExcluded(e.target.checked)}
                />
                Exclude Left / Inactive / Alumni students
              </label>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '12px' }}>
              <button
                type="button"
                onClick={() => toggleAll(true)}
                style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer' }}
              >
                Select All ({eligibleStudents.length})
              </button>
              <button
                type="button"
                onClick={() => toggleAll(false)}
                style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer' }}
              >
                Clear Selection
              </button>
            </div>
          </div>

          <div className="table-wrap" style={{ border: '1px solid #e2e8f0', borderRadius: '10px', maxHeight: '360px', overflowY: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>Pick</th>
                  <th>Admission No</th>
                  <th>Student Name</th>
                  <th>Current Class</th>
                  <th>Roll</th>
                  <th>Receipt Dues Warning</th>
                  <th>Resulting Assignment</th>
                </tr>
              </thead>
              <tbody>
                {eligibleStudents.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '28px', color: '#64748b' }}>
                      No matching students in {sourceClass} ({sourceYear || 'All Sessions'}).
                    </td>
                  </tr>
                ) : (
                  eligibleStudents.map((s) => {
                    const key = getKey(s);
                    const checked = isSelected(s);
                    const pending = dueByStudent[key.toUpperCase()] || 0;
                    return (
                      <tr key={key} style={{ background: checked ? '#fff' : '#f8fafc' }}>
                        <td>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedIds((prev) => ({ ...prev, [key]: e.target.checked }))
                            }
                          />
                        </td>
                        <td style={{ fontWeight: 600, color: '#1e40af' }}>{s.admission_no}</td>
                        <td style={{ fontWeight: 600 }}>{s.full_name}</td>
                        <td>{s.class_name} - {s.section || 'A'}</td>
                        <td>{s.roll_no || '—'}</td>
                        <td>
                          {pending > 0 ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#b45309', fontWeight: 600, fontSize: '12px', fontVariantNumeric: 'tabular-nums' }}>
                              <AlertTriangle size={13} /> ₹{pending.toLocaleString('en-IN')} unpaid
                            </span>
                          ) : (
                            <span style={{ color: '#15803d', fontSize: '12px', fontWeight: 600 }}>Clear</span>
                          )}
                        </td>
                        <td style={{ fontSize: '12px', fontWeight: 600, color: '#0f3661' }}>
                          {checked ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <ArrowRight size={13} /> {targetClass} ({targetYear})
                            </span>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>Retained</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div
          style={{
            padding: '14px 22px',
            borderTop: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>
            {selectedList.length} of {eligibleStudents.length} student(s) selected for promotion
          </span>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              type="button"
              onClick={onClose}
              style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer' }}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || selectedList.length === 0}
              onClick={handlePromote}
              style={{
                padding: '8px 18px',
                borderRadius: '8px',
                border: 'none',
                background: '#0f3661',
                color: '#fff',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                cursor: submitting || selectedList.length === 0 ? 'not-allowed' : 'pointer',
                opacity: selectedList.length === 0 ? 0.6 : 1,
              }}
            >
              {submitting ? <RefreshCw size={15} className="spin" /> : <CheckCircle2 size={15} />}
              {submitting ? 'Promoting...' : `Promote ${selectedList.length} Student(s)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
