import React from "react";
import { AlertTriangle, ArrowRight, History, RotateCcw } from "lucide-react";

export interface PreviousDueRecord {
  id: string;
  receiptNumber: string;
  dueMonth: string;
  feeType: string;
  paymentDate: string;
  academicYear: string;
  balance: number;
}

type PreviousDueSectionProps = {
  unsettledPreviousReceipts: PreviousDueRecord[];
  selectedPrevReceiptIds: string[];
  onTogglePrevReceipt: (id: string) => void;
  previousDueAmount: number;
  setPreviousDueAmount: (amt: number) => void;
  previousDueReason: string;
  setPreviousDueReason: (reason: string) => void;
  onSyncAutoPreviousDues: () => void;
  carryForwardBalance: number;
  studentName: string;
  dueMonthsCount: number;
  mode: "create" | "edit" | "view";
};

export const PreviousDueSection: React.FC<PreviousDueSectionProps> = ({
  unsettledPreviousReceipts,
  selectedPrevReceiptIds,
  onTogglePrevReceipt,
  previousDueAmount,
  setPreviousDueAmount,
  previousDueReason,
  setPreviousDueReason,
  onSyncAutoPreviousDues,
  carryForwardBalance,
  studentName,
  dueMonthsCount,
  mode,
}) => {
  const autoDetectedTotal = unsettledPreviousReceipts
    .filter((r) => selectedPrevReceiptIds.includes(r.id))
    .reduce((sum, r) => sum + r.balance, 0);

  return (
    <div
      style={{
        background: "#fefce8",
        border: "1px solid #fde047",
        borderRadius: "10px",
        padding: "14px 16px",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: "10px",
          flexWrap: "wrap",
          gap: "8px",
        }}
      >
        <div
          style={{
            fontSize: "12px",
            fontWeight: 700,
            color: "#854d0e",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            display: "flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          <History size={14} /> Previous Due &amp; Carry Forward
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          {dueMonthsCount > 0 && (
            <span
              style={{
                fontSize: "11px",
                fontWeight: 700,
                color: "#9a3412",
                background: "#ffedd5",
                padding: "2px 8px",
                borderRadius: "4px",
                border: "1px solid #fdba74",
              }}
            >
              {dueMonthsCount} Unpaid Month(s)
            </span>
          )}
          {unsettledPreviousReceipts.length > 0 && mode !== "view" && (
            <button
              type="button"
              onClick={onSyncAutoPreviousDues}
              style={{
                padding: "3px 9px",
                borderRadius: "5px",
                border: "1px solid #ca8a04",
                background: "#ffffff",
                color: "#854d0e",
                fontSize: "11px",
                fontWeight: 700,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              <RotateCcw size={11} /> Load Auto Dues
            </button>
          )}
        </div>
      </div>

      {/* Auto-detected unsettled previous receipts from student history */}
      {unsettledPreviousReceipts.length > 0 && (
        <div
          style={{
            background: "#ffffff",
            border: "1px solid #fde68a",
            borderRadius: "8px",
            padding: "8px 10px",
            marginBottom: "10px",
          }}
        >
          <div style={{ fontSize: "11px", fontWeight: 700, color: "#854d0e", marginBottom: "6px" }}>
            Unsettled Carry-Forward Balances from Earlier Receipts ({unsettledPreviousReceipts.length}):
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
            {unsettledPreviousReceipts.map((rec) => {
              const checked = selectedPrevReceiptIds.includes(rec.id);
              return (
                <label
                  key={rec.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    padding: "5px 8px",
                    borderRadius: "6px",
                    background: checked ? "#fef9c3" : "#f8fafc",
                    border: checked ? "1px solid #facc15" : "1px solid #e2e8f0",
                    cursor: mode === "view" ? "default" : "pointer",
                    fontSize: "12px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={mode === "view"}
                      onChange={() => onTogglePrevReceipt(rec.id)}
                      style={{ accentColor: "#ca8a04", width: "14px", height: "14px" }}
                    />
                    <span style={{ fontWeight: 700, color: "#0f172a" }}>
                      {rec.receiptNumber}
                    </span>
                    <span style={{ color: "#475569" }}>
                      · {rec.dueMonth || "General"} · {rec.feeType} ({rec.academicYear})
                    </span>
                  </div>
                  <strong style={{ color: "#b45309" }}>
                    ₹{rec.balance.toLocaleString("en-IN")}
                  </strong>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {/* Editable Previous Due Amount & Carry Forward Reason */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "180px 1fr",
          gap: "12px",
          alignItems: "end",
        }}
      >
        <div>
          <label
            style={{
              display: "block",
              fontSize: "12px",
              fontWeight: 600,
              color: "#854d0e",
              marginBottom: "4px",
            }}
          >
            Previous Due (₹)
          </label>
          <div style={{ position: "relative" }}>
            <input
              type="number"
              min="0"
              step="1"
              value={previousDueAmount}
              onChange={(e) => setPreviousDueAmount(Math.max(0, Number(e.target.value)))}
              readOnly={mode === "view"}
              style={{
                width: "100%",
                padding: "8px 10px 8px 22px",
                borderRadius: "6px",
                border: "1px solid #facc15",
                background: "#ffffff",
                fontSize: "14px",
                color: "#854d0e",
                fontWeight: 700,
                outline: "none",
              }}
            />
            <span
              style={{
                position: "absolute",
                left: "8px",
                top: "50%",
                transform: "translateY(-50%)",
                color: "#854d0e",
                fontSize: "13px",
                fontWeight: 700,
              }}
            >
              ₹
            </span>
          </div>
        </div>

        <div>
          <label
            style={{
              display: "block",
              fontSize: "12px",
              fontWeight: 600,
              color: "#854d0e",
              marginBottom: "4px",
            }}
          >
            Previous Due / Carry-Forward Details
          </label>
          <input
            type="text"
            value={previousDueReason}
            onChange={(e) => setPreviousDueReason(e.target.value)}
            readOnly={mode === "view"}
            placeholder="e.g. Last session balance / Previous unpaid copy or tuition dues"
            style={{
              width: "100%",
              padding: "8px 10px",
              borderRadius: "6px",
              border: "1px solid #fde047",
              background: "#ffffff",
              fontSize: "12px",
              color: "#0f172a",
              outline: "none",
            }}
          />
        </div>
      </div>

      {/* Carry Forward Status Note */}
      {(autoDetectedTotal > 0 || carryForwardBalance > 0) && (
        <div
          style={{
            marginTop: "10px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
            fontSize: "11px",
            fontWeight: 600,
            color: carryForwardBalance > 0 ? "#b91c1c" : "#15803d",
            background: carryForwardBalance > 0 ? "#fef2f2" : "#f0fdf4",
            border: `1px solid ${carryForwardBalance > 0 ? "#fecaca" : "#bbf7d0"}`,
            borderRadius: "6px",
            padding: "6px 10px",
          }}
        >
          {carryForwardBalance > 0 ? (
            <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
              <AlertTriangle size={13} />
              Remaining Balance ₹{carryForwardBalance.toLocaleString("en-IN")} for{" "}
              {studentName || "this student"} will automatically Carry Forward to the next bill.
            </span>
          ) : (
            <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
              <ArrowRight size={13} />
              All selected previous dues and current fees will be cleared with ₹0 carry-forward balance.
            </span>
          )}
        </div>
      )}
    </div>
  );
};
