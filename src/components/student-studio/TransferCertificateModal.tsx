import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileCheck2,
  IndianRupee,
  Printer,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { saveDocument, logActivity } from '../../lib/supabase';
import { PAYMENT_MODES } from '../fee-collection/constants';
import { getCurrentAcademicYear } from '../../lib/academicYear';

export interface TransferCertificateModalProps {
  isOpen: boolean;
  onClose: () => void;
  students: Array<Record<string, any>>;
  feeReceipts: Array<Record<string, any>>;
  initialStudent?: Record<string, any> | null;
  onTcIssued: (updatedStudent: Record<string, any>, newReceipt?: Record<string, any>) => void;
  setToast: (msg: string) => void;
}

const TC_FEE_AMOUNT = 500;

export default function TransferCertificateModal({
  isOpen,
  onClose,
  students,
  feeReceipts,
  initialStudent,
  onTcIssued,
  setToast,
}: TransferCertificateModalProps) {
  const [selectedId, setSelectedId] = useState<string>(
    String(initialStudent?.admission_no || initialStudent?.student_id || students[0]?.admission_no || '')
  );

  React.useEffect(() => {
    if (isOpen) {
      setSelectedId(
        String(initialStudent?.admission_no || initialStudent?.student_id || students[0]?.admission_no || '')
      );
    }
  }, [isOpen, initialStudent, students]);

  const student = useMemo(() => {
    return (
      students.find(
        (s) =>
          String(s.admission_no || '') === selectedId ||
          String(s.student_id || '') === selectedId
      ) || null
    );
  }, [students, selectedId]);

  // Check if ₹500 TC Fee receipt already exists for this student
  const existingTcReceipt = useMemo(() => {
    if (!student) return null;
    const adm = String(student.admission_no || '').trim().toUpperCase();
    const sid = String(student.student_id || '').trim().toUpperCase();
    const sName = String(student.full_name || '').trim().toUpperCase();
    return feeReceipts.find((r) => {
      if (String(r.receipt_scope || '') === 'general') return false;
      const rAdm = String(r.admission_no || '').trim().toUpperCase();
      const rId = String(r.student_id || '').trim().toUpperCase();
      const rName = String(r.student_name || '').trim().toUpperCase();
      const matchesStudent =
        (adm && (rAdm === adm || rId === adm)) ||
        (sid && (rId === sid || rAdm === sid)) ||
        (sName && rName === sName);
      if (!matchesStudent) return false;
      const fType = String(r.fee_type || '').toLowerCase();
      const extras = Array.isArray(r.extra_items) ? r.extra_items : [];
      const hasTcExtra = extras.some((it: any) => String(it.name || '').toLowerCase().includes('transfer certificate'));
      const paid = Number(r.amount_paid || 0);
      return (fType.includes('transfer certificate') || hasTcExtra) && paid >= TC_FEE_AMOUNT;
    }) || null;
  }, [student, feeReceipts]);

  const [paymentMode, setPaymentMode] = useState<string>('Cash');
  const [paymentDate, setPaymentDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [receiptNo, setReceiptNo] = useState<string>(() => `TCFEE-${Date.now().toString().slice(-6)}`);
  const [collectingFee, setCollectingFee] = useState<boolean>(false);
  const [justPaidReceipt, setJustPaidReceipt] = useState<Record<string, any> | null>(null);

  const activeTcReceipt = justPaidReceipt || existingTcReceipt;

  // TC details
  const [tcNumber, setTcNumber] = useState<string>(() => `TC-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`);
  const [issueDate, setIssueDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [leavingReason, setLeavingReason] = useState<string>('Parent Transfer / Relocation');
  const [conduct, setConduct] = useState<string>('Good');
  const [duesCleared, setDuesCleared] = useState<string>('All School Dues Cleared');
  const [remarks, setRemarks] = useState<string>('Promoted / Eligible for next higher class.');
  const [issuingTc, setIssuingTc] = useState<boolean>(false);
  const [issuedPreview, setIssuedPreview] = useState<Record<string, any> | null>(null);

  React.useEffect(() => {
    setJustPaidReceipt(null);
    setIssuedPreview(null);
    if (student?.tc_number) {
      setTcNumber(String(student.tc_number));
      if (student.tc_issue_date) setIssueDate(String(student.tc_issue_date));
      if (student.tc_leaving_reason) setLeavingReason(String(student.tc_leaving_reason));
      if (student.tc_conduct) setConduct(String(student.tc_conduct));
      if (student.tc_remarks) setRemarks(String(student.tc_remarks));
    } else {
      setTcNumber(`TC-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`);
    }
  }, [student]);

  const handleCollectTcFee = async () => {
    if (!student) return;
    setCollectingFee(true);
    try {
      const feeId = `FEE-TC-${Date.now()}`;
      const rNo = receiptNo.trim() || `TCFEE-${Date.now().toString().slice(-6)}`;
      const payload: Record<string, any> = {
        fee_id: feeId,
        receipt_no: rNo,
        student_id: student.student_id || student.admission_no,
        admission_no: student.admission_no,
        student_name: student.full_name,
        class_name: student.class_name,
        academic_year: student.academic_year || getCurrentAcademicYear(),
        due_month: 'One-Time / Certificate',
        fee_type: 'Transfer Certificate Fee',
        income_category: 'Fee Income',
        receipt_scope: 'student',
        fees_amount: TC_FEE_AMOUNT,
        amount_due: TC_FEE_AMOUNT,
        total_payable: TC_FEE_AMOUNT,
        amount_paid: TC_FEE_AMOUNT,
        fine_amount: 0,
        fine_waived: false,
        payment_mode: paymentMode,
        payment_date: paymentDate,
        payment_status: 'Paid',
        notes: `Mandatory ₹${TC_FEE_AMOUNT} Transfer Certificate Fee for ${student.full_name} (${student.admission_no})`,
        created_at: new Date().toISOString(),
      };

      const res = await saveDocument('fees_collection', 'fee_id', payload);
      if (!res.success) throw new Error(res.error || 'Failed to record TC Fee');

      await logActivity({
        action: `Collected ₹${TC_FEE_AMOUNT} Transfer Certificate Fee from ${student.full_name} (${student.admission_no})`,
        module: 'fees_collection',
      });

      setJustPaidReceipt(payload);
      onTcIssued(student, payload);
      setToast(`₹500 Transfer Certificate Fee collected (Receipt ${rNo}). You may now issue TC.`);
    } catch (err: any) {
      setToast(err?.message || 'Failed to collect TC fee');
    } finally {
      setCollectingFee(false);
    }
  };

  const handleIssueTc = async () => {
    if (!student || !activeTcReceipt) return;
    setIssuingTc(true);
    try {
      let docParsed: Record<string, any> = {};
      if (typeof student.document_url === 'string' && student.document_url.trim().startsWith('{')) {
        try { docParsed = JSON.parse(student.document_url); } catch {}
      }

      const tcMeta = {
        tc_number: tcNumber.trim(),
        tc_issue_date: issueDate,
        tc_leaving_reason: leavingReason,
        tc_conduct: conduct,
        tc_fee_receipt_no: activeTcReceipt.receipt_no || activeTcReceipt.fee_id,
        tc_fee_amount: TC_FEE_AMOUNT,
        tc_remarks: remarks,
      };

      const updatedDoc = JSON.stringify({
        ...docParsed,
        father_photo_url: docParsed.father_photo_url || student.father_photo_url || '',
        mother_photo_url: docParsed.mother_photo_url || student.mother_photo_url || '',
        ...tcMeta,
        updated_at: new Date().toISOString(),
      });

      const updatedStudent: Record<string, any> = {
        ...student,
        ...tcMeta,
        student_status: 'Left',
        is_active: false,
        document_url: updatedDoc,
        updated_at: new Date().toISOString(),
      };

      const res = await saveDocument('student_master', 'admission_no', updatedStudent);
      if (!res.success) throw new Error(res.error || 'Failed to save Transfer Certificate');

      await logActivity({
        action: `Issued Transfer Certificate ${tcNumber} for ${student.full_name} (${student.admission_no})`,
        module: 'student_master',
      });

      setIssuedPreview(updatedStudent);
      onTcIssued(updatedStudent);
      setToast(`Transfer Certificate ${tcNumber} issued for ${student.full_name}`);
    } catch (err: any) {
      setToast(err?.message || 'TC issuance failed');
    } finally {
      setIssuingTc(false);
    }
  };

  if (!isOpen) return null;

  const tcData = issuedPreview || (student?.tc_number ? student : null);

  return (
    <div className="modal-bg printable-modal-overlay" style={{ zIndex: 1120 }}>
      <div
        className="record-modal printable-modal-card"
        style={{
          maxWidth: '920px',
          width: '96vw',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div
          className="no-print"
          style={{
            padding: '14px 22px',
            background: '#0f3661',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <FileCheck2 size={20} />
            <div>
              <h2 style={{ margin: 0, fontSize: '17px', fontWeight: 700 }}>
                Transfer Certificate (TC) Generator — ₹500 Chargeable
              </h2>
              <p style={{ margin: 0, fontSize: '12px', color: '#cbd5e1' }}>
                Enforces ₹500 TC Fee receipt in Fee Collection before issuing official TC
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            {tcData && (
              <button
                type="button"
                onClick={() => window.print()}
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: '1px solid rgba(255,255,255,0.28)',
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
                <Printer size={14} /> Print / Save TC PDF
              </button>
            )}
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

        <div style={{ padding: '18px 22px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Student Selector */}
          <div className="no-print" style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '12px', alignItems: 'end' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 700, color: '#334155' }}>
              <span>Select Student</span>
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                style={{ padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', fontWeight: 600 }}
              >
                {students.map((s) => {
                  const id = String(s.admission_no || s.student_id || '');
                  return (
                    <option key={id} value={id}>
                      {s.full_name} · {s.admission_no} ({s.class_name} - {s.section || 'A'}) [{s.student_status || 'Active'}]
                    </option>
                  );
                })}
              </select>
            </label>
          </div>

          {student && (
            <>
              {/* Step 1: Mandatory ₹500 TC Fee Gate */}
              <div
                className="no-print"
                style={{
                  border: `1.5px solid ${activeTcReceipt ? '#86efac' : '#fdba74'}`,
                  background: activeTcReceipt ? '#f0fdf4' : '#fff7ed',
                  borderRadius: '10px',
                  padding: '14px 16px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '13px', color: activeTcReceipt ? '#15803d' : '#c2410c' }}>
                    {activeTcReceipt ? <CheckCircle2 size={18} /> : <ShieldAlert size={18} />}
                    <span>
                      Step 1: Transfer Certificate Fee (₹{TC_FEE_AMOUNT}/-) —{' '}
                      {activeTcReceipt
                        ? `Paid (Receipt: ${activeTcReceipt.receipt_no || activeTcReceipt.fee_id} on ${activeTcReceipt.payment_date || 'Recorded'})`
                        : 'Payment Required Before Issuing TC'}
                    </span>
                  </div>
                </div>

                {!activeTcReceipt && (
                  <div style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', alignItems: 'end' }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                      <span>TC Fee Amount (₹)</span>
                      <input
                        type="number"
                        readOnly
                        value={TC_FEE_AMOUNT}
                        style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#f8fafc', fontWeight: 700 }}
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                      <span>Payment Mode</span>
                      <select
                        value={paymentMode}
                        onChange={(e) => setPaymentMode(e.target.value)}
                        style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff' }}
                      >
                        {PAYMENT_MODES.map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                      <span>Receipt Date</span>
                      <input
                        type="date"
                        value={paymentDate}
                        onChange={(e) => setPaymentDate(e.target.value)}
                        style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff' }}
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                      <span>Receipt No</span>
                      <input
                        type="text"
                        value={receiptNo}
                        onChange={(e) => setReceiptNo(e.target.value)}
                        style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff' }}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={collectingFee}
                      onClick={handleCollectTcFee}
                      style={{
                        padding: '9px 14px',
                        borderRadius: '8px',
                        border: 'none',
                        background: '#c2410c',
                        color: '#fff',
                        fontWeight: 700,
                        fontSize: '12px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        cursor: collectingFee ? 'wait' : 'pointer',
                      }}
                    >
                      {collectingFee ? <RefreshCw size={14} className="spin" /> : <IndianRupee size={14} />}
                      Collect ₹500 TC Fee
                    </button>
                  </div>
                )}
              </div>

              {/* Step 2: TC Form (unlocked once ₹500 paid) */}
              <div
                className="no-print"
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '14px 16px',
                  opacity: activeTcReceipt ? 1 : 0.55,
                  pointerEvents: activeTcReceipt ? 'auto' : 'none',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '13px', color: '#0f172a', marginBottom: '10px' }}>
                  Step 2: Transfer Certificate Details &amp; Issuance
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                    <span>TC Number</span>
                    <input
                      type="text"
                      value={tcNumber}
                      onChange={(e) => setTcNumber(e.target.value)}
                      style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                    <span>Issue / Leaving Date</span>
                    <input
                      type="date"
                      value={issueDate}
                      onChange={(e) => setIssueDate(e.target.value)}
                      style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                    <span>Conduct &amp; Character</span>
                    <select
                      value={conduct}
                      onChange={(e) => setConduct(e.target.value)}
                      style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                    >
                      <option value="Good">Good</option>
                      <option value="Very Good">Very Good</option>
                      <option value="Satisfactory">Satisfactory</option>
                    </select>
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                    <span>Fee Dues Status</span>
                    <input
                      type="text"
                      value={duesCleared}
                      onChange={(e) => setDuesCleared(e.target.value)}
                      style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                    />
                  </label>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '10px' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                    <span>Reason for Leaving</span>
                    <input
                      type="text"
                      value={leavingReason}
                      onChange={(e) => setLeavingReason(e.target.value)}
                      style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                    <span>Principal Remarks</span>
                    <input
                      type="text"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                    />
                  </label>
                </div>
                <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                  <button
                    type="button"
                    disabled={issuingTc || !activeTcReceipt}
                    onClick={handleIssueTc}
                    style={{
                      padding: '9px 18px',
                      borderRadius: '8px',
                      border: 'none',
                      background: '#0f3661',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '13px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      cursor: issuingTc ? 'wait' : 'pointer',
                    }}
                  >
                    {issuingTc ? <RefreshCw size={15} className="spin" /> : <FileCheck2 size={15} />}
                    {tcData ? 'Update & Regenerate Transfer Certificate' : 'Issue Transfer Certificate & Mark Left'}
                  </button>
                </div>
              </div>

              {/* Printable A4 Transfer Certificate Preview */}
              {(tcData || activeTcReceipt) && (
                <div
                  className="printable-content"
                  style={{
                    border: '2px solid #0f3661',
                    padding: '28px 34px',
                    background: '#fff',
                    color: '#0f172a',
                    borderRadius: '4px',
                  }}
                >
                  <div style={{ textAlign: 'center', borderBottom: '2px solid #0f3661', paddingBottom: '12px', marginBottom: '18px' }}>
                    <div style={{ fontSize: '21px', fontWeight: 800, letterSpacing: '0.04em', color: '#0f3661' }}>
                      ST. JOHN&apos;S ENGLISH SCHOOL
                    </div>
                    <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>
                      Recognised English Medium Institution · Dankuni, Hooghly, West Bengal
                    </div>
                    <div
                      style={{
                        display: 'inline-block',
                        marginTop: '10px',
                        padding: '4px 18px',
                        border: '1.5px solid #0f3661',
                        fontSize: '14px',
                        fontWeight: 800,
                        letterSpacing: '0.06em',
                        color: '#0f3661',
                      }}
                    >
                      TRANSFER CERTIFICATE
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700, marginBottom: '16px' }}>
                    <span>TC No: {tcNumber}</span>
                    <span>Admission No: {student.admission_no}</span>
                    <span>Date of Issue: {issueDate}</span>
                  </div>

                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                    <tbody>
                      {[
                        ['1. Name of the Student', student.full_name || '—'],
                        ["2. Father's Name", student.father_name || '—'],
                        ["3. Mother's Name", student.mother_name || '—'],
                        ['4. Date of Birth', student.date_of_birth || '—'],
                        ['5. Class Last Studied', `${student.class_name || '—'} (Section ${student.section || 'A'})`],
                        ['6. Academic Session', student.academic_year || getCurrentAcademicYear()],
                        ['7. School Fee & Dues Status', duesCleared],
                        ['8. TC Fee Paid (₹500/-)', activeTcReceipt ? `Paid ₹500 (${activeTcReceipt.receipt_no || activeTcReceipt.fee_id})` : 'Pending'],
                        ['9. Reason for Leaving School', leavingReason],
                        ['10. General Conduct & Character', conduct],
                        ['11. Remarks', remarks],
                      ].map(([k, v]) => (
                        <tr key={k}>
                          <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', width: '42%', fontWeight: 600, background: '#f8fafc' }}>
                            {k}
                          </td>
                          <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: 700 }}>
                            {v}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '48px', fontSize: '12px', fontWeight: 700 }}>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ borderTop: '1px solid #334155', width: '150px', paddingTop: '5px' }}>Class Teacher</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ borderTop: '1px solid #334155', width: '150px', paddingTop: '5px' }}>Office Seal</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ borderTop: '1px solid #334155', width: '170px', paddingTop: '5px' }}>Principal Signature</div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
