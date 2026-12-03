import React from "react";
import {
  ArrowUpDown,
  Cloud,
  Download,
  Edit3,
  Eye,
  Paperclip,
  Printer,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { WhatsAppLogo } from "./WhatsAppLogo";
import { modules, moduleName, label } from "../modules";
import { formatImageUrl, handleImageError } from "../lib/imageUtils";

type Row = Record<string, unknown>;

export interface PageHeaderProps {
  mod: (typeof modules)[string];
  total: number;
}

export function PageHeader({ mod, total }: PageHeaderProps) {
  return (
    <section className="page-head" style={{ marginBottom: "16px" }}>
      <div>
        <span className="overline">{mod.group.toUpperCase()} MODULE</span>
        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          <h1 style={{ margin: 0 }}>{moduleName(mod.table)}</h1>
          <span className="page-count-inline">{total} records</span>
        </div>
        {mod.description && <p>{mod.description}</p>}
      </div>
    </section>
  );
}

export interface DataTableProps {
  mod: (typeof modules)[string];
  rows: Row[];
  loading: boolean;
  isStaffOrTeacher?: boolean;
  sortCol: string | null;
  sortAsc: boolean;
  onSort: (col: string) => void;
  view: (r: Row) => void;
  edit: (r: Row) => void;
  remove: (r: Row) => void;
  printReceipt?: (r: Row) => void;
  printSlip?: (r: Row, openWhatsApp?: boolean) => void;
  printLetter?: (type: "warning" | "offer", r: Row, openWhatsApp?: boolean) => void;
  onReviewLeave?: (r: Row) => void;
}

export default function DataTable({
  mod,
  rows,
  loading,
  isStaffOrTeacher,
  sortCol,
  sortAsc,
  onSort,
  view,
  edit,
  remove,
  printReceipt,
  printSlip,
  printLetter,
  onReviewLeave,
}: DataTableProps) {
  if (loading)
    return (
      <div className="empty">
        <RefreshCw className="spin" />
        <h3>Loading from Database...</h3>
        <p>Querying real-time database records.</p>
      </div>
    );
  if (!rows.length)
    return (
      <div className="empty" style={{ padding: "48px 20px", textAlign: "center" }}>
        <Cloud style={{ width: 44, height: 44, color: "#94a3b8", margin: "0 auto 12px" }} />
        <h3 style={{ margin: "0 0 6px", fontSize: "17px", color: "#1e293b", fontWeight: 600 }}>
          No records found in {moduleName(mod.table)}
        </h3>
        <p style={{ margin: "0", color: "#64748b", fontSize: "14px", maxWidth: "420px", marginInline: "auto" }}>
          There are no rows in this table yet. Use "Add Entry" or import a CSV from the toolbar above to get started.
        </p>
      </div>
    );

  // Filter out Principal (Mandabi Ganguly) from leave balance & leave ledger tables
  const displayRows = rows.filter((r) => {
    if (mod.table === "leave_balance" || mod.table === "leave_ledger") {
      const name = String(r.employee_name || "").toLowerCase();
      const code = String(r.emp_code || r.user_id || "").toUpperCase();
      if (name.includes("mandabi ganguly") || name.includes("mandabi") || code === "EMP-006") {
        return false;
      }
    }
    return true;
  });

  const getColLabel = (col: string) => {
    if (col === "user_id" || col === "emp_id") return "Employee ID";
    const field = mod.fields.find((f) => f.key === col);
    if (field?.label) return field.label;
    return label(col);
  };

  const resolveEmployeeCode = (row: Row, col: string): string => {
    if (row.emp_code && typeof row.emp_code === "string" && row.emp_code.trim()) {
      return String(row.emp_code).trim().toUpperCase();
    }
    const val = String(row[col] ?? "").trim();
    if (val.startsWith("EMP-") || val.startsWith("emp-")) {
      return val.toUpperCase();
    }
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem("sjes_table_employee_master") : null;
      if (raw) {
        const emps = JSON.parse(raw);
        if (Array.isArray(emps)) {
          const matched = emps.find(
            (e: any) =>
              (val && (e.emp_id === val || e.id === val)) ||
              (row.emp_id && (e.emp_id === row.emp_id || e.id === row.emp_id)) ||
              (row.employee_name &&
                `${e.first_name || ""} ${e.last_name || ""}`.trim().toLowerCase() ===
                  String(row.employee_name).trim().toLowerCase())
          );
          if (matched?.emp_code) return String(matched.emp_code).toUpperCase();
        }
      }
    } catch {}

    const staffName = String(row.employee_name || "").toLowerCase().trim();
    const knownCodes: Record<string, string> = {
      "samarpita seth": "EMP-003",
      "avery mitra": "EMP-004",
      "moumita biswas": "EMP-005",
      "priti chakraborty": "EMP-007",
      "usha mondal": "EMP-008",
      "anushree pramanik": "EMP-009",
      "simran singh": "EMP-010",
      "asha hazra": "EMP-011",
      "gita das": "EMP-012",
      "ananya manna": "EMP-013",
      "debjani roy": "EMP-002",
      "lina ghoshal": "EMP-001",
      "shilpi ghanti": "EMP-014",
      "titli dey": "EMP-015",
      "joyti shaw": "EMP-016",
    };
    for (const [name, code] of Object.entries(knownCodes)) {
      if (staffName.includes(name)) return code;
    }

    if (val && val.length > 20) {
      return "EMP-STAFF";
    }
    return val || "—";
  };

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {mod.columns.map((c) => (
              <th
                key={c}
                onClick={() => onSort(c)}
                style={{ cursor: "pointer", userSelect: "none" }}
                title={`Sort by ${getColLabel(c)}`}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                  <span>{getColLabel(c)}</span>
                  <ArrowUpDown
                    size={12}
                    style={{
                      opacity: sortCol === c ? 1 : 0.3,
                      color: sortCol === c ? "var(--blue)" : "inherit",
                    }}
                  />
                </div>
              </th>
            ))}
            <th style={{ width: "110px", textAlign: "right" }}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {displayRows.map((r, i) => (
            <tr key={String(r[mod.primaryKey] || i)}>
              {mod.columns.map((c) => (
                <td key={c}>
                  {c.includes("status") || c === "is_active" ? (
                    <span
                      className="status"
                      style={{
                        background:
                          String(r[c]) === "false" ||
                          String(r[c]).toLowerCase() === "absent" ||
                          String(r[c]).toLowerCase() === "rejected" ||
                          String(r[c]).toLowerCase() === "cancelled" ||
                          String(r[c]).toLowerCase() === "failed"
                            ? "#fff0f0"
                            : String(r[c]).toLowerCase() === "pending" ||
                              String(r[c]).toLowerCase() === "partial" ||
                              String(r[c]).toLowerCase() === "draft" ||
                              (mod.table === "offer_letter" && c === "whatsapp_status" && (r[c] === null || r[c] === undefined))
                            ? "#fff7e6"
                            : "#e9f8f1",
                        color:
                          String(r[c]) === "false" ||
                          String(r[c]).toLowerCase() === "absent" ||
                          String(r[c]).toLowerCase() === "rejected" ||
                          String(r[c]).toLowerCase() === "cancelled" ||
                          String(r[c]).toLowerCase() === "failed"
                            ? "#c44558"
                            : String(r[c]).toLowerCase() === "pending" ||
                              String(r[c]).toLowerCase() === "partial" ||
                              String(r[c]).toLowerCase() === "draft" ||
                              (mod.table === "offer_letter" && c === "whatsapp_status" && (r[c] === null || r[c] === undefined))
                            ? "#b5731c"
                            : "#187454",
                      }}
                    >
                      <i
                        style={{
                          background:
                            String(r[c]) === "false" ||
                            String(r[c]).toLowerCase() === "absent" ||
                            String(r[c]).toLowerCase() === "failed"
                              ? "#c44558"
                              : String(r[c]).toLowerCase() === "pending" ||
                                (mod.table === "offer_letter" && c === "whatsapp_status" && (r[c] === null || r[c] === undefined))
                              ? "#b5731c"
                              : "#1fa472",
                        }}
                      />
                      {String(
                        r[c] ??
                          (c === "is_active"
                            ? "Active"
                            : mod.table === "offer_letter" && c === "whatsapp_status"
                            ? "Pending"
                            : "—")
                      )}
                    </span>
                  ) : mod.table === "offer_letter" && c === "offer_type" ? (
                    <span>{String(r[c] || "Offer")}</span>
                  ) : mod.table === "offer_letter" && c === "yearly_amount" ? (
                    <span>
                      {(() => {
                        const yrVal =
                          r[c] !== undefined && r[c] !== null && r[c] !== ""
                            ? Number(r[c])
                            : Number(r.basic_salary || 0) * 12;
                        return yrVal > 0 ? `₹${yrVal.toLocaleString("en-IN")}` : "—";
                      })()}
                    </span>
                  ) : c === "fine_amount" && mod.table === "fees_collection" ? (
                    (() => {
                      const isWaived = Boolean(r.fine_waived && r.waive_approved_by_principal);
                      const fine = Number(r[c] || 0);
                      if (isWaived) {
                        return (
                          <span style={{ color: "#15803d", fontWeight: 700, fontSize: "12px", background: "#f0fdf4", padding: "2px 8px", borderRadius: "6px", border: "1px solid #bbf7d0", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                            ✓ ₹0 (Waived)
                          </span>
                        );
                      }
                      if (fine > 0) {
                        return (
                          <span style={{ color: "#9a3412", fontWeight: 700, fontSize: "12px", background: "#fff7ed", padding: "2px 8px", borderRadius: "6px", border: "1px solid #ffedd5" }}>
                            ₹{fine.toLocaleString("en-IN")}
                          </span>
                        );
                      }
                      return <span style={{ color: "#166534", fontSize: "12px", fontWeight: 600 }}>₹0</span>;
                    })()
                  ) : c === "due_month" ? (
                    <span style={{ background: "#eff6ff", color: "#1d4ed8", padding: "2px 8px", borderRadius: "6px", fontSize: "12px", fontWeight: 600, border: "1px solid #bfdbfe", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                      📅 {String(r[c] || "—")}
                    </span>
                  ) : c === "student_name" && mod.table === "fees_collection" ? (
                    (() => {
                      const isGeneral = String(r.receipt_scope || "") === "general";
                      const party = isGeneral
                        ? String(r.received_from || r.student_name || "General / Counter Party")
                        : String(r.student_name || "—");
                      return (
                        <div>
                          <div style={{ fontWeight: 600, color: "#0f172a" }}>{party}</div>
                          {isGeneral && (
                            <div style={{ fontSize: "11px", color: "#0369a1", fontWeight: 600 }}>
                              Counter Income
                            </div>
                          )}
                        </div>
                      );
                    })()
                  ) : c === "fee_type" && mod.table === "fees_collection" ? (
                    (() => {
                      const extraItems = Array.isArray(r.extra_items) ? r.extra_items : [];
                      const extraTotal = Number(r.extra_charges_total || 0);
                      const prevDue = Number(r.previous_due_amount || 0);
                      const incomeCat = String(r.income_category || "").trim();
                      return (
                        <div>
                          <div style={{ fontWeight: 600, color: "#0f172a" }}>
                            {String(r[c] || "—")}
                          </div>
                          {incomeCat && (
                            <div style={{ fontSize: "11px", color: "#475569", marginTop: "1px" }}>
                              {incomeCat}
                            </div>
                          )}
                          {(extraItems.length > 0 || prevDue > 0) && (
                            <div style={{ fontSize: "11px", color: "#475569", marginTop: "2px" }}>
                              {extraItems.length > 0 && (
                                <span style={{ color: "#1d4ed8", fontWeight: 600 }}>
                                  +{extraItems.length} item{extraItems.length > 1 ? "s" : ""} (₹
                                  {extraTotal.toLocaleString("en-IN")})
                                </span>
                              )}
                              {extraItems.length > 0 && prevDue > 0 ? " · " : ""}
                              {prevDue > 0 && (
                                <span style={{ color: "#9a3412", fontWeight: 600 }}>
                                  +Prev Due ₹{prevDue.toLocaleString("en-IN")}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()
                  ) : c === "fees_amount" && mod.table === "fees_collection" ? (
                    (() => {
                      const base = Number(r[c] || 0);
                      const extra = Number(r.extra_charges_total || 0);
                      const prevDue = Number(r.previous_due_amount || 0);
                      const totalBill = Number(r.total_payable ?? base + extra + prevDue);
                      return (
                        <div>
                          <div style={{ fontWeight: 600 }}>₹{base.toLocaleString("en-IN")}</div>
                          {(extra > 0 || prevDue > 0) && (
                            <div style={{ fontSize: "11px", color: "#0369a1", fontWeight: 600 }}>
                              Bill: ₹{totalBill.toLocaleString("en-IN")}
                            </div>
                          )}
                        </div>
                      );
                    })()
                  ) : c === "remarks" && mod.table === "fees_collection" ? (
                    (() => {
                      if (typeof r.notes === "string" && r.notes.trim()) return r.notes;
                      const raw = String(r[c] || "").trim();
                      if (raw.startsWith("{")) {
                        try {
                          const parsed = JSON.parse(raw);
                          return parsed.notes || "—";
                        } catch {
                          return "—";
                        }
                      }
                      return raw || "—";
                    })()
                  ) : (c.includes("amount") && mod.table !== "leave_ledger") ||
                    c.includes("salary") ||
                    c.includes("price") ||
                    c.includes("cost") ? (
                    typeof r[c] === "number" ? (
                      `₹${Number(r[c]).toLocaleString("en-IN")}`
                    ) : (
                      String(r[c] ?? "—")
                    )
                  ) : c.includes("photo_url") || c.includes("file_url") ? (
                    r[c] ? (
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <img
                          src={formatImageUrl(String(r[c]))}
                          alt="Photo"
                          referrerPolicy="no-referrer"
                          onError={handleImageError}
                          style={{ width: "32px", height: "32px", borderRadius: "50%", objectFit: "cover", border: "1px solid #cbd5e1" }}
                        />
                        <a
                          href={formatImageUrl(String(r[c]))}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: "var(--blue)", textDecoration: "underline", fontSize: "12px" }}
                        >
                          View Link
                        </a>
                      </div>
                    ) : (
                      "—"
                    )
                  ) : c === "attachment_url" || c === "attachments" ? (
                    (() => {
                      const raw = r[c];
                      if (!raw) return "—";
                      let list: string[] = [];
                      if (Array.isArray(raw)) {
                        list = raw;
                      } else if (typeof raw === "string" && raw.trim().startsWith("[")) {
                        try {
                          const parsed = JSON.parse(raw);
                          if (Array.isArray(parsed)) list = parsed;
                        } catch {}
                      } else if (typeof raw === "string" && raw.trim().length > 0) {
                        list = raw.includes(",") ? raw.split(",").map((s) => s.trim()) : [raw.trim()];
                      }
                      if (list.length === 0) return "—";
                      return (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px", alignItems: "center" }}>
                          {list.map((url, idx) => (
                            <a
                              key={idx}
                              href={formatImageUrl(url)}
                              target="_blank"
                              rel="noreferrer"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                background: "#eff6ff",
                                color: "#1d4ed8",
                                border: "1px solid #bfdbfe",
                                borderRadius: "5px",
                                padding: "2px 7px",
                                fontSize: "11px",
                                fontWeight: 700,
                                textDecoration: "none",
                              }}
                            >
                              <Paperclip size={12} color="#2563eb" />
                              <span>{list.length > 1 ? `File ${idx + 1}` : "Attachment"}</span>
                            </a>
                          ))}
                        </div>
                      );
                    })()
                  ) : c === "password" ? (
                    <span style={{ fontFamily: "monospace", background: "#f1f5f9", padding: "2px 8px", borderRadius: "4px", fontSize: "12px", border: "1px solid #cbd5e1", fontWeight: 600, color: "#0f172a" }}>
                      🔑 {String(r[c] || "admin123")}
                    </span>
                  ) : c === "allowed_modules" || c === "active_module" ? (
                    (() => {
                      const mods = Array.isArray(r[c]) ? (r[c] as string[]) : typeof r[c] === "string" ? String(r[c]).split(",") : [];
                      if (!mods.length) return <span style={{ color: "var(--muted)", fontStyle: "italic" }}>No modules selected</span>;
                      if (mods.length >= 25) return <span style={{ background: "#dcfce7", color: "#166534", padding: "2px 8px", borderRadius: "12px", fontSize: "11px", fontWeight: 700 }}>All Modules ({mods.length})</span>;
                      return (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px", maxWidth: "260px" }}>
                          {mods.slice(0, 3).map((m) => (
                            <span key={m} style={{ background: "#eff6ff", color: "#1d4ed8", padding: "1px 6px", borderRadius: "4px", fontSize: "11px", border: "1px solid #bfdbfe", fontWeight: 500 }}>
                              {moduleName(m.trim())}
                            </span>
                          ))}
                          {mods.length > 3 && (
                            <span style={{ background: "#f1f5f9", color: "#475569", padding: "1px 6px", borderRadius: "4px", fontSize: "11px", fontWeight: 600 }}>
                              +{mods.length - 3} more
                            </span>
                          )}
                        </div>
                      );
                    })()
                  ) : c === "head_category" || c === "income_category" ? (
                    (() => {
                      const cat = String(r[c] || "");
                      const isFee = cat.toLowerCase().includes("fee");
                      const isUniform = cat.toLowerCase().includes("uniform");
                      return (
                        <span
                          style={{
                            background: isFee ? "#dbeafe" : isUniform ? "#fef3c7" : "#dcfce7",
                            color: isFee ? "#1e40af" : isUniform ? "#92400e" : "#166534",
                            padding: "2px 8px",
                            borderRadius: "6px",
                            fontSize: "12px",
                            fontWeight: 600,
                            display: "inline-block",
                            border: `1px solid ${isFee ? "#bfdbfe" : isUniform ? "#fde68a" : "#bbf7d0"}`,
                          }}
                        >
                          {cat || "—"}
                        </span>
                      );
                    })()
                  ) : c === "head_code" ? (
                    <span
                      style={{
                        fontFamily: "monospace",
                        background: "#f8fafc",
                        padding: "2px 6px",
                        borderRadius: "4px",
                        fontSize: "12px",
                        border: "1px solid #e2e8f0",
                        color: "#475569",
                        fontWeight: 600,
                      }}
                    >
                      {String(r[c] || "—")}
                    </span>
                  ) : mod.table === "leave_balance" && c === "total_entitled" ? (
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        background: "#eff6ff",
                        color: "#1e40af",
                        border: "1px solid #bfdbfe",
                        padding: "2px 8px",
                        borderRadius: "12px",
                        fontSize: "12px",
                        fontWeight: 700,
                      }}
                    >
                      {Number(r.total_entitled ?? 0)} PL
                    </span>
                  ) : mod.table === "leave_balance" && c === "total_taken" ? (
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        background: Number(r.total_taken ?? 0) > 0 ? "#fef3c7" : "#f8fafc",
                        color: Number(r.total_taken ?? 0) > 0 ? "#92400e" : "#64748b",
                        border: `1px solid ${Number(r.total_taken ?? 0) > 0 ? "#fde68a" : "#e2e8f0"}`,
                        padding: "2px 8px",
                        borderRadius: "12px",
                        fontSize: "12px",
                        fontWeight: 700,
                      }}
                    >
                      {Number(r.total_taken ?? 0)} PL
                    </span>
                  ) : c === "current_pl_balance" || (mod.table === "leave_balance" && c === "balance_remaining") ? (
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        background: "#ecfdf5",
                        color: "#065f46",
                        border: "1px solid #a7f3d0",
                        padding: "2px 8px",
                        borderRadius: "12px",
                        fontSize: "12px",
                        fontWeight: 700,
                      }}
                    >
                      {String(r.current_pl_balance ?? r.balance_remaining ?? 0)} PL
                    </span>
                  ) : c === "type" && mod.table === "leave_ledger" ? (
                    (() => {
                      const t = String(r.type || r.transaction_type || "").toLowerCase();
                      const isCredit = t.includes("credit");
                      return (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            background: isCredit ? "#ecfdf5" : "#fef2f2",
                            color: isCredit ? "#065f46" : "#991b1b",
                            border: `1px solid ${isCredit ? "#a7f3d0" : "#fecaca"}`,
                            padding: "2px 8px",
                            borderRadius: "12px",
                            fontSize: "11px",
                            fontWeight: 700,
                          }}
                        >
                          {isCredit ? "➕ Credit" : "➖ Debit"}
                        </span>
                      );
                    })()
                  ) : c === "amount" && mod.table === "leave_ledger" ? (
                    (() => {
                      const t = String(r.type || r.transaction_type || "").toLowerCase();
                      const isCredit = t.includes("credit") || Number(r.credit || 0) > 0;
                      const amt = Number(r.amount ?? (r.credit || r.debit || 0));
                      return (
                        <span
                          style={{
                            fontWeight: 800,
                            fontSize: "12px",
                            color: isCredit ? "#047857" : "#b91c1c",
                          }}
                        >
                          {isCredit ? "+" : "-"}
                          {amt} PL
                        </span>
                      );
                    })()
                  ) : c === "balance_after" && mod.table === "leave_ledger" ? (
                    (() => {
                      const bal = Number(r.balance_after ?? r.balance ?? 0);
                      const isNeg = bal < 0;
                      return (
                        <span
                          style={{
                            background: isNeg ? "#fff7ed" : "#eff6ff",
                            color: isNeg ? "#c2410c" : "#1e40af",
                            border: `1px solid ${isNeg ? "#fed7aa" : "#bfdbfe"}`,
                            padding: "2px 8px",
                            borderRadius: "12px",
                            fontSize: "12px",
                            fontWeight: 700,
                          }}
                        >
                          {bal} PL
                        </span>
                      );
                    })()
                  ) : c === "reference_id" && mod.table === "leave_ledger" ? (
                    <span
                      style={{
                        fontFamily: "monospace",
                        background: "#f1f5f9",
                        padding: "2px 6px",
                        borderRadius: "4px",
                        fontSize: "11px",
                        color: "#334155",
                        fontWeight: 600,
                      }}
                    >
                      {String(r.reference_id || r.reference_no || "—")}
                    </span>
                  ) : c === "last_updated_date" && mod.table === "leave_balance" ? (
                    <span style={{ fontSize: "12px", color: "#64748b" }}>
                      {String(r.last_updated_date || r.updated_at || "—").split("T")[0]}
                    </span>
                  ) : c === "user_id" || c === "emp_id" ? (
                    (() => {
                      const empCode = resolveEmployeeCode(r, c);
                      return (
                        <span
                          style={{
                            fontFamily: "monospace",
                            fontWeight: 700,
                            background: "#eff6ff",
                            color: "#1e40af",
                            border: "1px solid #bfdbfe",
                            padding: "3px 8px",
                            borderRadius: "5px",
                            fontSize: "12px",
                            display: "inline-block",
                            letterSpacing: "0.5px",
                          }}
                        >
                          {empCode}
                        </span>
                      );
                    })()
                  ) : (
                    String(r[c] ?? "—")
                  )}
                </td>
              ))}
              <td>
                <div className="row-actions" style={{ justifyContent: "flex-end" }}>
                  {mod.table === "leave_application" && onReviewLeave && (
                    <button
                      className="action-pill"
                      onClick={() => onReviewLeave(r)}
                      title="Principal Review & Leave Approval"
                      style={{
                        color: "#0f3661",
                        background: "#eff6ff",
                        border: "1px solid #bfdbfe",
                        borderRadius: "7px",
                        fontSize: "12px",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      <ShieldCheck size={14} color="#1d4ed8" />
                      <span>Review</span>
                    </button>
                  )}
                  {mod.table === "fees_collection" && printReceipt && (
                    <button
                      onClick={() => printReceipt(r)}
                      title="Print Fee Receipt"
                      style={{ color: "var(--blue)" }}
                    >
                      <Printer />
                    </button>
                  )}
                  {mod.table === "salary_slip" && printSlip && (
                    <>
                      <button
                        onClick={() => printSlip(r, false)}
                        title="Generate PDF & Print Salary Payslip"
                        style={{ color: "var(--blue)" }}
                      >
                        <Printer />
                      </button>
                      {!isStaffOrTeacher && (
                        <button
                          onClick={() => printSlip(r, true)}
                          title="Send Salary Payslip via WhatsApp"
                          style={{
                            background: "#f0fdf4",
                            borderColor: "#86efac",
                            padding: 0,
                          }}
                        >
                          <WhatsAppLogo size={22} />
                        </button>
                      )}
                    </>
                  )}
                  {mod.table === "warning_letter" && printLetter && (
                    <button
                      className="action-pill"
                      onClick={() => printLetter("warning", r)}
                      title="View, Download & Print Warning Letter"
                      style={{
                        color: "#b91c1c",
                        background: "#fef2f2",
                        border: "1px solid #fecaca",
                        borderRadius: "7px",
                        fontSize: "12px",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      <Printer size={14} color="#dc2626" />
                      <span>{isStaffOrTeacher ? "Download / Print" : "Print"}</span>
                    </button>
                  )}
                  {mod.table === "offer_letter" && printLetter && (
                    <>
                      <button
                        className="action-pill"
                        onClick={() => printLetter("offer", r, false)}
                        title="View, Download PDF & Print Offer Letter"
                        style={{
                          color: "#1e40af",
                          background: "#eff6ff",
                          border: "1px solid #bfdbfe",
                          borderRadius: "7px",
                          fontSize: "12px",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        <Printer size={14} color="#2563eb" />
                        <span>{isStaffOrTeacher ? "Download / Print" : "Print"}</span>
                      </button>
                      {!isStaffOrTeacher && (
                        <button
                          onClick={() => printLetter("offer", r, true)}
                          title="Send Offer Letter PDF via WhatsApp & Save Link to Supabase"
                          style={{
                            background: "#f0fdf4",
                            borderColor: "#86efac",
                            padding: 0,
                          }}
                        >
                          <WhatsAppLogo size={22} />
                        </button>
                      )}
                    </>
                  )}
                  {mod.table === "employee_document" && r.file_url && (
                    <a
                      href={formatImageUrl(String(r.file_url))}
                      target="_blank"
                      rel="noreferrer"
                      title="Download / View Verified Document"
                      style={{
                        color: "#0369a1",
                        background: "#e0f2fe",
                        border: "1px solid #bae6fd",
                        padding: "3px 8px",
                        borderRadius: "5px",
                        display: "flex",
                        alignItems: "center",
                        gap: "4px",
                        fontSize: "11px",
                        fontWeight: 700,
                        textDecoration: "none",
                      }}
                    >
                      <Download size={13} color="#0284c7" />
                      <span>Download</span>
                    </a>
                  )}
                  <button onClick={() => view(r)} title="View details">
                    <Eye />
                  </button>
                  {mod.fields.length > 0 &&
                    !(
                      isStaffOrTeacher &&
                      [
                        "leave_balance",
                        "warning_letter",
                        "offer_letter",
                        "employee_document",
                        "salary_slip",
                      ].includes(mod.table)
                    ) && (
                      <button onClick={() => edit(r)} title="Edit record">
                        <Edit3 />
                      </button>
                    )}
                  {mod.fields.length > 0 &&
                    !(
                      isStaffOrTeacher &&
                      [
                        "leave_balance",
                        "warning_letter",
                        "offer_letter",
                        "employee_document",
                        "salary_slip",
                      ].includes(mod.table)
                    ) && (
                      <button
                        className="danger"
                        onClick={() => remove(r)}
                        title="Delete record"
                      >
                        <Trash2 />
                      </button>
                    )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
