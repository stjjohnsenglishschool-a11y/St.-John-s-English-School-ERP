import React, { useMemo, useState } from "react";
import { BookOpen, Plus, Trash2 } from "lucide-react";
import {
  COPY_AND_BOOK_PRESETS,
  FeeChargePreset,
  FeeExtraItem,
  INCOME_CATEGORIES,
  SCHOOL_EVENT_AND_OTHER_PRESETS,
} from "./constants";
import { MergedIncomeHeadOption } from "./FeeDetailsSection";

type AdditionalChargesSectionProps = {
  extraItems: FeeExtraItem[];
  setExtraItems: React.Dispatch<React.SetStateAction<FeeExtraItem[]>>;
  incomeHeads?: MergedIncomeHeadOption[];
  mode: "create" | "edit" | "view";
};

export const AdditionalChargesSection: React.FC<AdditionalChargesSectionProps> = ({
  extraItems,
  setExtraItems,
  incomeHeads = [],
  mode,
}) => {
  const [customName, setCustomName] = useState("");
  const [customRate, setCustomRate] = useState<string>("");
  const [activePresetTab, setActivePresetTab] = useState<string>("copies");

  const categorizedIncomePresets = useMemo(() => {
    const map = new Map<string, FeeChargePreset[]>();
    INCOME_CATEGORIES.forEach((c) => map.set(c, []));
    incomeHeads.forEach((h) => {
      const cat = INCOME_CATEGORIES.includes(h.head_category)
        ? h.head_category
        : "Miscellaneous Revenue";
      const list = map.get(cat) || [];
      if (!list.some((x) => x.name.toLowerCase() === h.head_name.toLowerCase())) {
        list.push({
          name: h.head_name,
          category: cat,
          defaultRate: Number(h.default_amount || 0),
        });
      }
      map.set(cat, list);
    });
    return map;
  }, [incomeHeads]);

  const addPresetItem = (preset: FeeChargePreset) => {
    if (mode === "view") return;
    setExtraItems((prev) => {
      const existingIdx = prev.findIndex(
        (item) => item.name.toLowerCase() === preset.name.toLowerCase()
      );
      if (existingIdx >= 0) {
        return prev.map((item, idx) => {
          if (idx !== existingIdx) return item;
          const nextQty = Number(item.qty || 1) + 1;
          return {
            ...item,
            qty: nextQty,
            amount: Math.round(nextQty * Number(item.rate || 0) * 100) / 100,
          };
        });
      }
      return [
        ...prev,
        {
          id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: preset.name,
          category: preset.category,
          qty: 1,
          rate: preset.defaultRate,
          amount: preset.defaultRate,
        },
      ];
    });
  };

  const addCustomItem = () => {
    if (mode === "view") return;
    const trimmed = customName.trim();
    if (!trimmed) return;
    const rate = Math.max(0, Number(customRate || 0));
    setExtraItems((prev) => [
      ...prev,
      {
        id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: trimmed,
        category: "Miscellaneous Revenue",
        qty: 1,
        rate,
        amount: rate,
      },
    ]);
    setCustomName("");
    setCustomRate("");
  };

  const updateItem = (
    id: string,
    patch: Partial<Pick<FeeExtraItem, "name" | "qty" | "rate">>
  ) => {
    if (mode === "view") return;
    setExtraItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextQty =
          patch.qty !== undefined ? Math.max(1, Number(patch.qty || 1)) : item.qty;
        const nextRate =
          patch.rate !== undefined ? Math.max(0, Number(patch.rate || 0)) : item.rate;
        return {
          ...item,
          name: patch.name !== undefined ? patch.name : item.name,
          qty: nextQty,
          rate: nextRate,
          amount: Math.round(nextQty * nextRate * 100) / 100,
        };
      })
    );
  };

  const removeItem = (id: string) => {
    if (mode === "view") return;
    setExtraItems((prev) => prev.filter((item) => item.id !== id));
  };

  const totalExtra = extraItems.reduce((sum, item) => sum + Number(item.amount || 0), 0);

  const tabs: Array<{ id: string; label: string }> = [
    { id: "copies", label: "Copies & Books" },
    { id: "events", label: "Annual / Sports / Puja / TC" },
    { id: "Uniform and Educational Materials", label: "Uniform & Materials" },
    { id: "Extra-Curricular Income", label: "Extra-Curricular" },
    { id: "Fee Income", label: "All Fee Heads" },
    { id: "Grants & Donations", label: "Grants / Other" },
  ];

  const activePresets: FeeChargePreset[] =
    activePresetTab === "copies"
      ? COPY_AND_BOOK_PRESETS
      : activePresetTab === "events"
      ? SCHOOL_EVENT_AND_OTHER_PRESETS
      : activePresetTab === "Grants & Donations"
      ? [
          ...(categorizedIncomePresets.get("Grants & Donations") || []),
          ...(categorizedIncomePresets.get("Event & Sponsorship") || []),
          ...(categorizedIncomePresets.get("Miscellaneous Revenue") || []),
          { name: "Donation / Charity", category: "Grants & Donations", defaultRate: 1000 },
          { name: "Bank Interest", category: "Miscellaneous Revenue", defaultRate: 500 },
          { name: "Event Sponsorship", category: "Event & Sponsorship", defaultRate: 2500 },
        ]
      : categorizedIncomePresets.get(activePresetTab) || [];

  return (
    <div
      style={{
        background: "#f8fafc",
        border: "1px solid #cbd5e1",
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
            color: "#0f3661",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            display: "flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          <BookOpen size={14} /> Copies, Uniforms, Events, TC &amp; All Income Heads
        </div>
        <div
          style={{
            fontSize: "12px",
            fontWeight: 800,
            color: totalExtra > 0 ? "#1e40af" : "#64748b",
            background: totalExtra > 0 ? "#dbeafe" : "#e2e8f0",
            padding: "3px 10px",
            borderRadius: "6px",
          }}
        >
          Extra / Income Items Total: ₹{totalExtra.toLocaleString("en-IN")}
        </div>
      </div>

      {mode !== "view" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "12px" }}>
          {/* Category Tabs */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {tabs.map((tab) => {
              const isSelected = activePresetTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActivePresetTab(tab.id)}
                  style={{
                    padding: "5px 10px",
                    borderRadius: "6px",
                    border: isSelected ? "1px solid #0f3661" : "1px solid #cbd5e1",
                    background: isSelected ? "#0f3661" : "#ffffff",
                    color: isSelected ? "#ffffff" : "#334155",
                    fontSize: "11px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Preset Buttons for Active Category */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {activePresets.map((preset) => (
              <button
                key={`${activePresetTab}_${preset.name}`}
                type="button"
                onClick={() => addPresetItem(preset)}
                style={{
                  padding: "5px 10px",
                  borderRadius: "6px",
                  border: "1px solid #bfdbfe",
                  background: "#ffffff",
                  color: "#1e3a8a",
                  fontSize: "11px",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <Plus size={11} /> {preset.name} (₹{preset.defaultRate})
              </button>
            ))}
          </div>

          {/* Custom Charge Adder */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 120px auto",
              gap: "8px",
              marginTop: "2px",
            }}
          >
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Other copy / uniform / event / income item name"
              style={{
                padding: "7px 10px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                fontSize: "12px",
                color: "#0f172a",
                outline: "none",
              }}
            />
            <input
              type="number"
              min="0"
              step="1"
              value={customRate}
              onChange={(e) => setCustomRate(e.target.value)}
              placeholder="Amount ₹"
              style={{
                padding: "7px 10px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                fontSize: "12px",
                color: "#0f172a",
                fontWeight: 700,
                outline: "none",
              }}
            />
            <button
              type="button"
              onClick={addCustomItem}
              style={{
                padding: "7px 12px",
                borderRadius: "6px",
                border: "none",
                background: "#0f3661",
                color: "#ffffff",
                fontSize: "12px",
                fontWeight: 700,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              <Plus size={13} /> Add Other
            </button>
          </div>
        </div>
      )}

      {/* Selected Line Items Table */}
      {extraItems.length > 0 ? (
        <div
          style={{
            background: "#ffffff",
            borderRadius: "8px",
            border: "1px solid #e2e8f0",
            overflowX: "auto",
          }}
        >
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
            <thead>
              <tr style={{ background: "#f1f5f9", color: "#334155" }}>
                <th style={{ padding: "8px 10px", textAlign: "left" }}>Item / Income Head</th>
                <th style={{ padding: "8px 10px", textAlign: "center", width: "76px" }}>Qty</th>
                <th style={{ padding: "8px 10px", textAlign: "right", width: "105px" }}>Rate (₹)</th>
                <th style={{ padding: "8px 10px", textAlign: "right", width: "100px" }}>Total (₹)</th>
                {mode !== "view" && (
                  <th style={{ padding: "8px 10px", textAlign: "center", width: "44px" }} />
                )}
              </tr>
            </thead>
            <tbody>
              {extraItems.map((item) => (
                <tr key={item.id} style={{ borderTop: "1px solid #e2e8f0" }}>
                  <td style={{ padding: "6px 10px" }}>
                    <input
                      type="text"
                      value={item.name}
                      onChange={(e) => updateItem(item.id, { name: e.target.value })}
                      readOnly={mode === "view"}
                      style={{
                        width: "100%",
                        padding: "5px 8px",
                        borderRadius: "5px",
                        border: "1px solid #cbd5e1",
                        fontSize: "12px",
                        fontWeight: 600,
                        color: "#0f172a",
                        background: "#ffffff",
                      }}
                    />
                  </td>
                  <td style={{ padding: "6px 10px", textAlign: "center" }}>
                    <input
                      type="number"
                      min="1"
                      value={item.qty}
                      onChange={(e) => updateItem(item.id, { qty: Number(e.target.value) })}
                      readOnly={mode === "view"}
                      style={{
                        width: "60px",
                        padding: "5px 6px",
                        borderRadius: "5px",
                        border: "1px solid #cbd5e1",
                        fontSize: "12px",
                        fontWeight: 700,
                        textAlign: "center",
                        color: "#0f172a",
                        background: "#ffffff",
                      }}
                    />
                  </td>
                  <td style={{ padding: "6px 10px", textAlign: "right" }}>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={item.rate}
                      onChange={(e) => updateItem(item.id, { rate: Number(e.target.value) })}
                      readOnly={mode === "view"}
                      style={{
                        width: "88px",
                        padding: "5px 8px",
                        borderRadius: "5px",
                        border: "1px solid #cbd5e1",
                        fontSize: "12px",
                        fontWeight: 700,
                        textAlign: "right",
                        color: "#0f172a",
                        background: "#ffffff",
                      }}
                    />
                  </td>
                  <td
                    style={{
                      padding: "6px 10px",
                      textAlign: "right",
                      fontWeight: 800,
                      color: "#0f3661",
                      whiteSpace: "nowrap",
                    }}
                  >
                    ₹{Number(item.amount || 0).toLocaleString("en-IN")}
                  </td>
                  {mode !== "view" && (
                    <td style={{ padding: "6px 8px", textAlign: "center" }}>
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        title="Remove item"
                        style={{
                          padding: "5px",
                          borderRadius: "5px",
                          border: "1px solid #fecaca",
                          background: "#fef2f2",
                          color: "#dc2626",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ fontSize: "11px", color: "#64748b" }}>
          Select any category tab above (Copies &amp; Books, Annual/Sports/Puja/TC, Uniform &amp; Materials, Extra-Curricular, or Grants) to add line items directly into this receipt.
        </div>
      )}
    </div>
  );
};
