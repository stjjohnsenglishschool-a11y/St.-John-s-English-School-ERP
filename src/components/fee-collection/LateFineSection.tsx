import React from "react";
import { Clock } from "lucide-react";

type LateFineSectionProps = {
  fineAmount: number;
  setFineAmount: (amt: number) => void;
  fineAnalysisReason: string;
  onResetAutoFine?: () => void;
  mode: "create" | "edit" | "view";
};

export const LateFineSection: React.FC<LateFineSectionProps> = ({
  fineAmount,
  setFineAmount,
  fineAnalysisReason,
  onResetAutoFine,
  mode,
}) => {
  return (
    <div
      style={{
        background: "#fff7ed",
        border: "1px solid #fed7aa",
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
            color: "#9a3412",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            display: "flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          <Clock size={14} /> Late Fine
        </div>
        <div
          style={{
            fontSize: "11px",
            color: fineAmount > 0 ? "#b45309" : "#15803d",
            fontWeight: 600,
            background: fineAmount > 0 ? "#fef3c7" : "#dcfce7",
            padding: "2px 8px",
            borderRadius: "4px",
            border: `1px solid ${fineAmount > 0 ? "#fde68a" : "#bbf7d0"}`,
          }}
        >
          {fineAnalysisReason}
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "12px" }}>
        <div style={{ width: "200px" }}>
          <label
            style={{
              display: "block",
              fontSize: "12px",
              fontWeight: 600,
              color: "#9a3412",
              marginBottom: "4px",
            }}
          >
            Fine Amount (₹)
          </label>
          <div style={{ position: "relative" }}>
            <input
              type="number"
              min="0"
              step="1"
              value={fineAmount}
              onChange={(e) => setFineAmount(Math.max(0, Number(e.target.value)))}
              readOnly={mode === "view"}
              style={{
                width: "100%",
                padding: "8px 10px 8px 22px",
                borderRadius: "6px",
                border: "1px solid #fdba74",
                background: "#ffffff",
                fontSize: "14px",
                color: "#9a3412",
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
                color: "#9a3412",
                fontSize: "13px",
                fontWeight: 700,
              }}
            >
              ₹
            </span>
          </div>
        </div>

        {mode !== "view" && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", paddingBottom: "2px" }}>
            {onResetAutoFine && (
              <button
                type="button"
                onClick={onResetAutoFine}
                style={{
                  padding: "6px 10px",
                  borderRadius: "6px",
                  border: "1px solid #fdba74",
                  background: "#ffffff",
                  color: "#9a3412",
                  fontSize: "11px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Auto Fine
              </button>
            )}
            {[0, 50, 100, 200].map((presetAmt) => (
              <button
                key={presetAmt}
                type="button"
                onClick={() => setFineAmount(presetAmt)}
                style={{
                  padding: "6px 10px",
                  borderRadius: "6px",
                  border: fineAmount === presetAmt ? "1px solid #ea580c" : "1px solid #fed7aa",
                  background: fineAmount === presetAmt ? "#ffedd5" : "#ffffff",
                  color: "#9a3412",
                  fontSize: "11px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                ₹{presetAmt}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
