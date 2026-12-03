import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Copy, ExternalLink, FileText, RefreshCw, ShieldCheck } from "lucide-react";
import { supabase } from "../lib/supabase";

const OFFER_LETTER_SQL_SNIPPET = `-- Run in Supabase SQL Editor (Project: dbliogptcikqyzkbqnus)
ALTER TABLE public.offer_letter
  ADD COLUMN IF NOT EXISTS offer_type VARCHAR(60) DEFAULT 'Offer',
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS phone VARCHAR(30),
  ADD COLUMN IF NOT EXISTS offer_month VARCHAR(30),
  ADD COLUMN IF NOT EXISTS offer_year INTEGER,
  ADD COLUMN IF NOT EXISTS yearly_amount NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS reporting_to VARCHAR(200) DEFAULT 'MANDABI GANGULY (PRINCIPAL)',
  ADD COLUMN IF NOT EXISTS pdf_url TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp_status VARCHAR(30) DEFAULT 'Pending',
  ADD COLUMN IF NOT EXISTS whatsapp_sent_at TIMESTAMPTZ;

INSERT INTO storage.buckets (id, name, public)
VALUES ('uploads', 'uploads', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public read uploads') THEN
    CREATE POLICY "Public read uploads" ON storage.objects FOR SELECT USING (bucket_id = 'uploads');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Allow erp uploads insert') THEN
    CREATE POLICY "Allow erp uploads insert" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'uploads');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Allow erp uploads update') THEN
    CREATE POLICY "Allow erp uploads update" ON storage.objects FOR UPDATE USING (bucket_id = 'uploads') WITH CHECK (bucket_id = 'uploads');
  END IF;
END $$;`;

type LetterNoticesProps = {
  modTable: "warning_letter" | "offer_letter" | "employee_document";
  isStaffOrTeacher: boolean;
  setToast?: (msg: string) => void;
};

export const LetterNotices: React.FC<LetterNoticesProps> = ({
  modTable,
  isStaffOrTeacher,
  setToast,
}) => {
  const [missingOfferColumns, setMissingOfferColumns] = useState(false);
  const [checkingSchema, setCheckingSchema] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const checkOfferColumns = useCallback(async () => {
    if (modTable !== "offer_letter" || isStaffOrTeacher || !supabase) return;
    setCheckingSchema(true);
    try {
      const { error } = await supabase
        .from("offer_letter")
        .select("offer_type,phone,address,offer_month,offer_year,yearly_amount,reporting_to,pdf_url,whatsapp_status")
        .limit(1);
      if (error && /does not exist|Could not find the/i.test(error.message)) {
        setMissingOfferColumns(true);
      } else {
        setMissingOfferColumns(false);
      }
    } catch {
      // Ignore network hiccup
    } finally {
      setCheckingSchema(false);
    }
  }, [modTable, isStaffOrTeacher]);

  useEffect(() => {
    void checkOfferColumns();
  }, [checkOfferColumns]);

  const handleCopyOfferSql = async () => {
    try {
      await navigator.clipboard.writeText(OFFER_LETTER_SQL_SNIPPET);
      setCopiedSql(true);
      setToast?.("✓ Offer Letter SQL copied! Paste & run in Supabase SQL Editor, then click Re-check.");
      setTimeout(() => setCopiedSql(false), 3000);
    } catch {
      setToast?.("Copy failed — see supabase/migrations/202612030003_offer_letter_fields.sql");
    }
  };
  if (modTable === "warning_letter") {
    return (
      <div
        style={{
          background: isStaffOrTeacher ? "#fef2f2" : "#fff7ed",
          border: `1px solid ${isStaffOrTeacher ? "#fecaca" : "#fed7aa"}`,
          borderRadius: "10px",
          padding: "14px 18px",
          marginBottom: "14px",
          fontSize: "13px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        <div>
          <div
            style={{
              fontWeight: 800,
              color: isStaffOrTeacher ? "#991b1b" : "#9a3412",
              fontSize: "14px",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <AlertTriangle size={18} color={isStaffOrTeacher ? "#dc2626" : "#ea580c"} />
            <span>
              {isStaffOrTeacher
                ? "Official Warning Letters & Notices"
                : "Staff Warning Letters & Memorandums"}
            </span>
          </div>
          <div style={{ color: isStaffOrTeacher ? "#b91c1c" : "#c2410c", fontSize: "12px", marginTop: "3px" }}>
            {isStaffOrTeacher
              ? "Official notices issued by Principal / Administration. Click 'Download / Print' to view and print your copy."
              : "Official disciplinary notices issued by Principal with acknowledgement records."}
          </div>
        </div>
      </div>
    );
  }

  if (modTable === "offer_letter") {
    return (
      <div style={{ display: "grid", gap: "10px", marginBottom: "14px" }}>
        <div
          style={{
            background: isStaffOrTeacher ? "#eff6ff" : "#f0fdf4",
            border: `1px solid ${isStaffOrTeacher ? "#bfdbfe" : "#bbf7d0"}`,
            borderRadius: "10px",
            padding: "14px 18px",
            fontSize: "13px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
          }}
        >
          <div>
            <div
              style={{
                fontWeight: 800,
                color: isStaffOrTeacher ? "#1e40af" : "#166534",
                fontSize: "14px",
                display: "flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <FileText size={18} color={isStaffOrTeacher ? "#2563eb" : "#16a34a"} />
              <span>
                {isStaffOrTeacher
                  ? "Official Employment Offer & Appointment Letters"
                  : "Candidate Offer & Appointment Letter Register"}
              </span>
            </div>
            <div style={{ color: isStaffOrTeacher ? "#3b82f6" : "#15803d", fontSize: "12px", marginTop: "3px" }}>
              {isStaffOrTeacher
                ? "Official appointment and employment terms issued by Administration. Click 'Download / Print' to view your letter."
                : "Issue offer letters, auto-save PDFs in Supabase Storage, and send via WhatsApp Cloud API (template: offer_letter)."}
            </div>
          </div>
          {!isStaffOrTeacher && (
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={handleCopyOfferSql}
                style={{
                  height: "34px",
                  padding: "0 12px",
                  borderRadius: "7px",
                  border: "1px solid #86efac",
                  background: "#fff",
                  color: "#166534",
                  fontSize: "12px",
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  cursor: "pointer",
                }}
              >
                {copiedSql ? <Check size={14} /> : <Copy size={14} />}
                {copiedSql ? "Copied SQL!" : "Copy Supabase SQL"}
              </button>
              <a
                href="https://supabase.com/dashboard/project/dbliogptcikqyzkbqnus/sql/new"
                target="_blank"
                rel="noreferrer"
                style={{
                  height: "34px",
                  padding: "0 12px",
                  borderRadius: "7px",
                  background: "#15803d",
                  color: "#fff",
                  fontSize: "12px",
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  textDecoration: "none",
                }}
              >
                <ExternalLink size={13} /> Open SQL Editor
              </a>
            </div>
          )}
        </div>

        {!isStaffOrTeacher && missingOfferColumns && (
          <div
            style={{
              background: "#fffbeb",
              border: "1px solid #fcd34d",
              borderRadius: "10px",
              padding: "12px 16px",
              fontSize: "12px",
              color: "#92400e",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", gap: "10px", maxWidth: "740px" }}>
              <AlertTriangle size={18} color="#d97706" style={{ flexShrink: 0, marginTop: "2px" }} />
              <div>
                <b>Supabase Table Update Needed (`public.offer_letter`):</b> New columns (<code>offer_type</code>, <code>phone</code>, <code>address</code>, <code>yearly_amount</code>, <code>offer_month</code>, <code>offer_year</code>, <code>pdf_url</code>, <code>whatsapp_status</code>) are not yet in your live Supabase table, so newly saved values cannot persist yet. Click <b>Copy Supabase SQL</b> &rarr; paste &amp; run in <b>Open SQL Editor</b> &rarr; then click <b>Re-check</b>.
              </div>
            </div>
            <button
              type="button"
              onClick={() => void checkOfferColumns()}
              disabled={checkingSchema}
              style={{
                height: "32px",
                padding: "0 12px",
                borderRadius: "7px",
                border: "none",
                background: "#d97706",
                color: "#fff",
                fontWeight: 700,
                fontSize: "12px",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                cursor: "pointer",
              }}
            >
              <RefreshCw size={13} className={checkingSchema ? "spin" : ""} /> Re-check Table
            </button>
          </div>
        )}
      </div>
    );
  }

  if (modTable === "employee_document") {
    return (
      <div
        style={{
          background: isStaffOrTeacher ? "#f8fafc" : "#eff6ff",
          border: `1px solid ${isStaffOrTeacher ? "#e2e8f0" : "#bfdbfe"}`,
          borderRadius: "10px",
          padding: "14px 18px",
          marginBottom: "14px",
          fontSize: "13px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        <div>
          <div
            style={{
              fontWeight: 800,
              color: isStaffOrTeacher ? "#334155" : "#1e40af",
              fontSize: "14px",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <ShieldCheck size={18} color={isStaffOrTeacher ? "#475569" : "#2563eb"} />
            <span>
              {isStaffOrTeacher
                ? "My Official Staff Documents & Certificates"
                : "Employee Document & Verification Repository"}
            </span>
          </div>
          <div style={{ color: isStaffOrTeacher ? "#64748b" : "#3b82f6", fontSize: "12px", marginTop: "3px" }}>
            {isStaffOrTeacher
              ? "Official employee certificates and records verified by Administration. Click 'Download' to view any file."
              : "Store and verify staff KYC documents, qualification proofs, and certificates."}
          </div>
        </div>
      </div>
    );
  }

  return null;
};
