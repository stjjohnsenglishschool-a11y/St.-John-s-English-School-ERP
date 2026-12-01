import { Printer, X } from "lucide-react";
import { getCurrentAcademicYear } from "../lib/academicYear";

interface FeeReceiptProps {
  receipt: Record<string, unknown>;
  onClose: () => void;
}

export default function FeeReceiptModal({ receipt, onClose }: FeeReceiptProps) {
  const handlePrint = () => {
    window.print();
  };

  let parsedMeta: Record<string, unknown> = {};
  const rawRemarks = typeof receipt.remarks === "string" ? receipt.remarks.trim() : "";
  if (rawRemarks.startsWith("{")) {
    try {
      parsedMeta = JSON.parse(rawRemarks);
    } catch {
      parsedMeta = {};
    }
  }

  const cleanNotes =
    typeof receipt.notes === "string"
      ? receipt.notes
      : typeof parsedMeta.notes === "string"
      ? parsedMeta.notes
      : rawRemarks.startsWith("{")
      ? ""
      : rawRemarks;

  const extraItemsRaw = Array.isArray(receipt.extra_items)
    ? receipt.extra_items
    : Array.isArray(parsedMeta.extra_items)
    ? parsedMeta.extra_items
    : [];

  const extraItems = extraItemsRaw.map((item: any, idx: number) => ({
    id: String(item?.id || `extra_${idx}`),
    name: String(item?.name || "Additional Fee / Copy"),
    category: String(item?.category || "Other"),
    qty: Math.max(1, Number(item?.qty || 1)),
    rate: Math.max(0, Number(item?.rate || 0)),
    amount: Math.max(0, Number(item?.amount ?? Number(item?.qty || 1) * Number(item?.rate || 0))),
  }));

  const extraChargesTotal = Number(
    receipt.extra_charges_total ??
      parsedMeta.extra_charges_total ??
      extraItems.reduce((sum, it) => sum + it.amount, 0)
  );
  const previousDueAmount = Number(
    receipt.previous_due_amount ?? parsedMeta.previous_due_amount ?? 0
  );
  const previousDueReason = String(
    receipt.previous_due_reason ?? parsedMeta.previous_due_reason ?? ""
  );

  const amountPaid = Number(receipt.amount_paid || 0);
  const feesAmount = Number(
    receipt.fees_amount ?? parsedMeta.fees_amount ?? receipt.amount_due ?? 0
  );
  const fineAmount = Number(receipt.fine_amount ?? parsedMeta.fine_amount ?? 0);
  const isFineWaived = Boolean(
    (receipt.fine_waived ?? parsedMeta.fine_waived) &&
      (receipt.waive_approved_by_principal ?? parsedMeta.waive_approved_by_principal)
  );
  const effectiveFine = isFineWaived ? 0 : fineAmount;
  const totalBilled =
    feesAmount + extraChargesTotal + previousDueAmount + effectiveFine;
  const amountDue = Number(
    receipt.amount_due ??
      receipt.carry_forward_amount ??
      parsedMeta.carry_forward_amount ??
      Math.max(0, totalBilled - amountPaid)
  );
  const balance = Math.max(0, amountDue);
  const dueMonth = String(receipt.due_month || parsedMeta.due_month || "");

  interface ReceiptLineItem {
    key: string;
    title: string;
    subtitle?: string;
    dueDisplay: string;
    dueValue: number;
    isWaived?: boolean;
    paidValue: number;
  }

  const rawRows: Omit<ReceiptLineItem, "paidValue">[] = [];

  if (
    feesAmount > 0 ||
    (extraItems.length === 0 && previousDueAmount <= 0 && fineAmount <= 0)
  ) {
    const subParts: string[] = [];
    if (dueMonth) subParts.push(`Billing Month: ${dueMonth}`);
    if (cleanNotes) subParts.push(cleanNotes);
    rawRows.push({
      key: "primary-fee",
      title: String(receipt.fee_type || "Tuition Fee"),
      subtitle: subParts.join(" · "),
      dueDisplay: `₹${feesAmount.toLocaleString("en-IN")}`,
      dueValue: feesAmount,
    });
  }

  extraItems.forEach((item) => {
    rawRows.push({
      key: item.id,
      title: item.name,
      subtitle: `${item.category} · Qty ${item.qty} × ₹${item.rate.toLocaleString("en-IN")}`,
      dueDisplay: `₹${item.amount.toLocaleString("en-IN")}`,
      dueValue: item.amount,
    });
  });

  if (previousDueAmount > 0) {
    rawRows.push({
      key: "previous-due",
      title: "Previous Due / Carry-Forward Arrears",
      subtitle:
        previousDueReason || "Brought forward from earlier unpaid balance",
      dueDisplay: `₹${previousDueAmount.toLocaleString("en-IN")}`,
      dueValue: previousDueAmount,
    });
  }

  if (fineAmount > 0 || isFineWaived) {
    rawRows.push({
      key: "late-fine",
      title: "Late Fine / Delay Surcharge",
      subtitle: isFineWaived
        ? `✓ 100% Concession Waived by Principal (${String(
            receipt.fine_waive_reason || parsedMeta.fine_waive_reason || "Approved"
          )})`
        : `Assessed for payment after 10th of ${dueMonth || "month"}`,
      dueDisplay: isFineWaived
        ? "₹0 (Waived)"
        : `₹${fineAmount.toLocaleString("en-IN")}`,
      dueValue: effectiveFine,
      isWaived: isFineWaived,
    });
  }

  let remainingPaid = amountPaid;
  const lineItems: ReceiptLineItem[] = rawRows.map((row) => {
    const paidForRow = Math.min(row.dueValue, Math.max(0, remainingPaid));
    remainingPaid = Math.max(0, remainingPaid - paidForRow);
    return { ...row, paidValue: paidForRow };
  });

  return (
    <div
      className="printable-modal-overlay"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(6, 23, 44, 0.65)",
        backdropFilter: "blur(4px)",
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
      }}
      onClick={onClose}
    >
      <div
        className="printable-modal-card"
        style={{
          background: "#fff",
          borderRadius: "14px",
          width: "100%",
          maxWidth: "680px",
          maxHeight: "92vh",
          overflowY: "auto",
          boxShadow: "0 20px 50px rgba(0,0,0,0.25)",
          display: "flex",
          flexDirection: "column",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Top Actions (Hidden in Print) */}
        <div
          className="no-print"
          style={{
            padding: "16px 24px",
            borderBottom: "1px solid #e2e8f0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "#f8fafc",
            borderTopLeftRadius: "14px",
            borderTopRightRadius: "14px",
          }}
        >
          <div style={{ fontSize: "14px", fontWeight: 800, color: "var(--ink)" }}>
            Fee Receipt Preview
          </div>
          <div style={{ display: "flex", gap: "10px" }}>
            <button
              onClick={handlePrint}
              style={{
                padding: "8px 16px",
                borderRadius: "6px",
                border: "none",
                background: "var(--blue)",
                color: "#fff",
                fontSize: "13px",
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                gap: "6px",
                cursor: "pointer",
              }}
            >
              <Printer size={15} /> Print / Save PDF
            </button>
            <button
              onClick={onClose}
              style={{
                padding: "8px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                background: "#fff",
                color: "#64748b",
                cursor: "pointer",
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Printable Official Receipt Body */}
        <div
          id="printable-fee-receipt"
          style={{
            padding: "36px 40px",
            fontFamily: "system-ui, -apple-system, sans-serif",
            color: "#1e293b",
          }}
        >
          {/* Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "20px",
              borderBottom: "2px solid #0f3661",
              paddingBottom: "16px",
              marginBottom: "20px",
            }}
          >
            <img
              src="https://res.cloudinary.com/oilisvfi/image/upload/v1786000074/logo_final_frchld.jpg"
              alt="Logo"
              style={{
                width: "72px",
                height: "72px",
                objectFit: "contain",
                border: "2px solid #d9ae45",
                borderRadius: "50%",
                padding: "2px",
              }}
            />
            <div style={{ flex: 1 }}>
              <h1
                style={{
                  fontSize: "22px",
                  fontWeight: 900,
                  margin: 0,
                  color: "#0f3661",
                  letterSpacing: "0.5px",
                }}
              >
                ST. JOHN&apos;S ENGLISH SCHOOL
              </h1>
              <div style={{ fontSize: "11px", color: "#475569", marginTop: "2px" }}>
                Affiliation No: WB/ENG/2012/948 • School Code: SJES-WB-70001
              </div>
              <div style={{ fontSize: "11px", color: "#475569" }}>
                Kolkata, West Bengal • Email: st.jjohnsenglishschool@gmail.com •
                Phone: +91 96743 68297
              </div>
            </div>
          </div>

          {/* Receipt Title & Badge */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "20px",
            }}
          >
            <div>
              <span
                style={{
                  fontSize: "16px",
                  fontWeight: 800,
                  textTransform: "uppercase",
                  color: "#0f3661",
                  letterSpacing: "1px",
                  borderBottom: "2px solid #f59e0b",
                  paddingBottom: "2px",
                }}
              >
                Fee Payment Receipt
              </span>
            </div>
            <div style={{ textAlign: "right", fontSize: "12px" }}>
              <div>
                <b>Receipt No:</b>{" "}
                <span style={{ color: "#0f3661", fontWeight: 800 }}>
                  {String(receipt.receipt_number || "REC-AUTOGEN")}
                </span>
              </div>
              <div style={{ color: "#64748b" }}>
                <b>Date:</b>{" "}
                {String(
                  receipt.payment_date || new Date().toISOString().slice(0, 10)
                )}
              </div>
            </div>
          </div>

          {/* Student / Payer Info Box */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "12px",
              background: "#f8fafc",
              padding: "14px 18px",
              borderRadius: "8px",
              border: "1px solid #e2e8f0",
              fontSize: "13px",
              marginBottom: "24px",
            }}
          >
            <div>
              <span style={{ color: "#64748b" }}>
                {receipt.receipt_scope === "general" || receipt.admission_no === "INC-COUNTER"
                  ? "Received From:"
                  : "Student Name:"}
              </span>{" "}
              <b style={{ color: "#0f3661" }}>
                {String(receipt.received_from || receipt.student_name || "—")}
              </b>
            </div>
            <div>
              <span style={{ color: "#64748b" }}>
                {receipt.receipt_scope === "general" || receipt.admission_no === "INC-COUNTER"
                  ? "Income Category:"
                  : "Admission No:"}
              </span>{" "}
              <b>
                {receipt.receipt_scope === "general" || receipt.admission_no === "INC-COUNTER"
                  ? String(receipt.income_category || parsedMeta.income_category || "Other Income")
                  : String(receipt.admission_no || "—")}
              </b>
            </div>
            <div>
              <span style={{ color: "#64748b" }}>
                {receipt.receipt_scope === "general" || receipt.admission_no === "INC-COUNTER"
                  ? "Category / Dept:"
                  : "Class & Section:"}
              </span>{" "}
              <b>{String(receipt.class_name || "—")}</b>
            </div>
            <div>
              <span style={{ color: "#64748b" }}>Academic Year:</span>{" "}
              <b>{String(receipt.academic_year || getCurrentAcademicYear())}</b>
            </div>
          </div>

          {/* Fee Itemization Table */}
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: "13px",
              marginBottom: "24px",
            }}
          >
            <thead>
              <tr style={{ background: "#0f3661", color: "#fff" }}>
                <th
                  style={{
                    padding: "10px 14px",
                    textAlign: "left",
                    borderRadius: "6px 0 0 0",
                  }}
                >
                  Sl.
                </th>
                <th style={{ padding: "10px 14px", textAlign: "left" }}>
                  Particulars / Description
                </th>
                <th style={{ padding: "10px 14px", textAlign: "right" }}>
                  Due Amount (₹)
                </th>
                <th
                  style={{
                    padding: "10px 14px",
                    textAlign: "right",
                    borderRadius: "0 6px 0 0",
                  }}
                >
                  Paid (₹)
                </th>
              </tr>
            </thead>
            <tbody>
              {lineItems.map((item, idx) => (
                <tr key={item.key} style={{ borderBottom: "1px solid #e2e8f0" }}>
                  <td style={{ padding: "10px 14px" }}>{idx + 1}</td>
                  <td style={{ padding: "10px 14px" }}>
                    <b>{item.title}</b>
                    {item.subtitle ? (
                      <div
                        style={{
                          fontSize: "11px",
                          color: item.isWaived
                            ? "#15803d"
                            : item.key === "previous-due"
                            ? "#9a3412"
                            : item.key === "late-fine"
                            ? "#b45309"
                            : "#475569",
                          fontWeight: item.isWaived ? 600 : 500,
                        }}
                      >
                        {item.subtitle}
                      </div>
                    ) : null}
                  </td>
                  <td style={{ padding: "10px 14px", textAlign: "right" }}>
                    {item.isWaived ? (
                      <span style={{ color: "#15803d" }}>{item.dueDisplay}</span>
                    ) : (
                      item.dueDisplay
                    )}
                  </td>
                  <td
                    style={{
                      padding: "10px 14px",
                      textAlign: "right",
                      fontWeight: 700,
                      color: item.isWaived ? "#15803d" : "#059669",
                    }}
                  >
                    ₹{item.paidValue.toLocaleString("en-IN")}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ background: "#f8fafc", fontWeight: 700 }}>
                <td colSpan={2} style={{ padding: "10px 14px", textAlign: "right" }}>
                  Total Billable Amount:
                </td>
                <td style={{ padding: "10px 14px", textAlign: "right" }}>
                  ₹{totalBilled.toLocaleString("en-IN")}
                </td>
                <td style={{ padding: "10px 14px", textAlign: "right", color: "#059669" }}>
                  ₹{amountPaid.toLocaleString("en-IN")}
                </td>
              </tr>
              <tr style={{ borderTop: "2px solid #0f3661", fontWeight: 800 }}>
                <td
                  colSpan={3}
                  style={{ padding: "12px 14px", textAlign: "right" }}
                >
                  Total Amount Received:
                </td>
                <td
                  style={{
                    padding: "12px 14px",
                    textAlign: "right",
                    fontSize: "15px",
                    color: "#059669",
                  }}
                >
                  ₹{amountPaid.toLocaleString("en-IN")}
                </td>
              </tr>
              {balance > 0 && (
                <tr style={{ color: "#dc2626", fontWeight: 700 }}>
                  <td
                    colSpan={3}
                    style={{ padding: "8px 14px", textAlign: "right" }}
                  >
                    Carry-Forward Balance Due (Next Bill):
                  </td>
                  <td style={{ padding: "8px 14px", textAlign: "right" }}>
                    ₹{balance.toLocaleString("en-IN")}
                  </td>
                </tr>
              )}
              {cleanNotes && feesAmount <= 0 && (
                <tr>
                  <td
                    colSpan={4}
                    style={{ padding: "8px 14px", fontSize: "11px", color: "#475569" }}
                  >
                    <b>Notes:</b> {cleanNotes}
                  </td>
                </tr>
              )}
            </tfoot>
          </table>

          {/* Payment metadata */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "10px",
              fontSize: "12px",
              color: "#475569",
              background: "#fafafa",
              padding: "12px 16px",
              borderRadius: "6px",
              marginBottom: "40px",
            }}
          >
            <div>
              <b>Payment Mode:</b>{" "}
              {String(receipt.payment_mode || "Cash / Bank Transfer")}
            </div>
            <div>
              <b>Status:</b>{" "}
              <span
                style={{
                  color:
                    receipt.status === "paid"
                      ? "#059669"
                      : receipt.status === "partial"
                      ? "#d97706"
                      : "#dc2626",
                  fontWeight: 800,
                  textTransform: "uppercase",
                }}
              >
                {String(receipt.status || "paid")}
              </span>
            </div>
          </div>

          {/* Signatures */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              marginTop: "48px",
              paddingTop: "16px",
            }}
          >
            <div style={{ textAlign: "center", width: "160px" }}>
              <div
                style={{
                  borderTop: "1px solid #94a3b8",
                  paddingTop: "6px",
                  fontSize: "12px",
                  fontWeight: 700,
                  color: "#475569",
                }}
              >
                Cashier / Accounts
              </div>
            </div>

            <div style={{ textAlign: "center", width: "180px" }}>
              <div
                style={{
                  borderTop: "1px solid #94a3b8",
                  paddingTop: "6px",
                  fontSize: "12px",
                  fontWeight: 700,
                  color: "#0f3661",
                }}
              >
                Authorized Signatory
              </div>
              <div style={{ fontSize: "10px", color: "#64748b" }}>
                St. John&apos;s English School
              </div>
            </div>
          </div>

          <div
            style={{
              textAlign: "center",
              fontSize: "10px",
              color: "#94a3b8",
              marginTop: "30px",
              borderTop: "1px dashed #cbd5e1",
              paddingTop: "8px",
            }}
          >
            * Computer-generated fee voucher. Fees once paid are non-refundable.
          </div>
        </div>
      </div>
    </div>
  );
}
