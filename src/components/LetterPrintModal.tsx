import { useRef, useState } from "react";
import { CheckCircle2, AlertCircle, Download, Loader2, Printer, Send, X } from "lucide-react";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import { saveDocument } from "../lib/supabase";
import {
  formatWhatsAppPhone,
  getWhatsAppConfig,
  sendWhatsAppDocumentMessage,
  sendWhatsAppOfferLetterTemplate,
  uploadOfferLetterPdfToStorage,
  uploadPdfToWhatsAppMedia,
} from "../lib/whatsappSalarySlip";
import { WhatsAppLogo } from "./WhatsAppLogo";
import OfferLetterDocument from "./OfferLetterDocument";

interface LetterPrintProps {
  type: "warning" | "offer";
  data: Record<string, unknown>;
  onClose: () => void;
  initialShowWhatsApp?: boolean;
  onToast?: (msg: string) => void;
  onUpdated?: () => void;
}

export default function LetterPrintModal({
  type,
  data,
  onClose,
  initialShowWhatsApp = false,
  onToast,
  onUpdated,
}: LetterPrintProps) {
  const isWarning = type === "warning";
  const printableRef = useRef<HTMLDivElement>(null);

  const [downloading, setDownloading] = useState(false);
  const [showWhatsAppPanel, setShowWhatsAppPanel] = useState(Boolean(!isWarning && initialShowWhatsApp));
  const [whatsappPhone, setWhatsappPhone] = useState(() =>
    String(data.phone || data.whatsapp_number || data.mobile_primary || "").trim()
  );
  const [savedPdfUrl, setSavedPdfUrl] = useState(() => String(data.pdf_url || "").trim());
  const [alsoSendDocument, setAlsoSendDocument] = useState(false);
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);
  const [sendingStep, setSendingStep] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);
  const [sentStatus, setSentStatus] = useState(() => String(data.whatsapp_status || ""));

  const candidateName = String(data.candidate_name || data.employee_name || "Candidate").trim();
  const offerMonth = (() => {
    const m = String(data.offer_month || "").trim();
    if (m) return m;
    const rawDate = String(data.offer_date || data.joining_date || "");
    const dt = rawDate ? new Date(`${rawDate.slice(0, 10)}T00:00:00`) : new Date();
    return (isNaN(dt.getTime()) ? new Date() : dt).toLocaleString("en-US", { month: "long" });
  })();
  const offerYear = (() => {
    const y = String(data.offer_year || "").trim();
    if (y) return y;
    const rawDate = String(data.offer_date || data.joining_date || "");
    const dt = rawDate ? new Date(`${rawDate.slice(0, 10)}T00:00:00`) : new Date();
    return String((isNaN(dt.getTime()) ? new Date() : dt).getFullYear());
  })();

  const fileName = `Offer_Letter_${candidateName.replace(/\s+/g, "_")}_${offerMonth}_${offerYear}.pdf`;

  const buildMultiPagePdfBlob = async (): Promise<{ blob: Blob; fileName: string }> => {
    if (!printableRef.current) throw new Error("Offer letter preview element is not mounted");
    const canvas = await html2canvas(printableRef.current, {
      scale: 2,
      useCORS: true,
      backgroundColor: "#ffffff",
      windowWidth: printableRef.current.scrollWidth,
    });
    const imgData = canvas.toDataURL("image/png");
    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
    });

    const pageWidth = 210;
    const pageHeight = 297;
    const margin = 6;
    const imgWidth = pageWidth - margin * 2;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    let heightLeft = imgHeight;
    let position = margin;

    pdf.addImage(imgData, "PNG", margin, position, imgWidth, imgHeight, undefined, "FAST");
    heightLeft -= pageHeight - margin * 2;

    while (heightLeft > 4) {
      position = heightLeft - imgHeight + margin;
      pdf.addPage();
      pdf.addImage(imgData, "PNG", margin, position, imgWidth, imgHeight, undefined, "FAST");
      heightLeft -= pageHeight - margin * 2;
    }

    return { blob: pdf.output("blob"), fileName };
  };

  const persistOfferLetterFields = async (updates: Record<string, unknown>) => {
    const merged: Record<string, unknown> = {
      ...data,
      ...updates,
      updated_at: new Date().toISOString(),
    };
    const res = await saveDocument("offer_letter", "offer_id", merged);
    if (res.success) {
      onUpdated?.();
    }
    return res;
  };

  const ensureSupabasePdfUrl = async (): Promise<{ blob: Blob; publicUrl: string }> => {
    setSendingStep("Generating multi-page Offer Letter PDF...");
    const { blob } = await buildMultiPagePdfBlob();

    if (savedPdfUrl && /^https?:\/\//i.test(savedPdfUrl) && !savedPdfUrl.includes("drive.google.com")) {
      return { blob, publicUrl: savedPdfUrl };
    }

    setSendingStep("Uploading Offer Letter PDF to Supabase Storage...");
    const uploadRes = await uploadOfferLetterPdfToStorage(blob, fileName);
    if (!uploadRes.success || !uploadRes.url) {
      throw new Error(
        uploadRes.error ||
          "Could not upload PDF to Supabase Storage. Please run migration 202612030003_offer_letter_fields.sql or use Direct PDF File."
      );
    }

    setSavedPdfUrl(uploadRes.url);
    await persistOfferLetterFields({
      pdf_url: uploadRes.url,
      phone: whatsappPhone.trim() || data.phone || "",
    });
    return { blob, publicUrl: uploadRes.url };
  };

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      const { blob } = await buildMultiPagePdfBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      if (!isWarning) {
        const uploadRes = await uploadOfferLetterPdfToStorage(blob, fileName);
        if (uploadRes.success && uploadRes.url) {
          setSavedPdfUrl(uploadRes.url);
          await persistOfferLetterFields({ pdf_url: uploadRes.url });
          onToast?.("✓ Downloaded Offer Letter PDF & saved link to Supabase!");
        }
      }
    } catch (err: any) {
      onToast?.(err?.message || "Failed to generate PDF");
    } finally {
      setDownloading(false);
    }
  };

  const handleSendWhatsApp = async () => {
    const formattedPhone = formatWhatsAppPhone(whatsappPhone);
    if (!formattedPhone || formattedPhone.length < 10) {
      setFeedback({ type: "error", text: "Please enter a valid 10-digit mobile / WhatsApp number." });
      return;
    }

    setSendingWhatsApp(true);
    setFeedback(null);
    const waConfig = getWhatsAppConfig();

    try {
      const { blob, publicUrl } = await ensureSupabasePdfUrl();

      setSendingStep(`Sending WhatsApp template (offer_letter) to +${formattedPhone}...`);
      const tplRes = await sendWhatsAppOfferLetterTemplate(
        {
          employeeName: candidateName,
          month: offerMonth,
          year: offerYear,
          link: publicUrl,
          phone: formattedPhone,
        },
        waConfig
      );

      if (!tplRes.success) {
        throw new Error(tplRes.error || "WhatsApp Cloud API returned an error");
      }

      let directDocNote = "";
      if (alsoSendDocument) {
        setSendingStep("Sending direct PDF attachment via WhatsApp Media...");
        const mediaRes = await uploadPdfToWhatsAppMedia(blob, fileName, waConfig);
        if (mediaRes.success && mediaRes.mediaId) {
          const docRes = await sendWhatsAppDocumentMessage(
            {
              phone: formattedPhone,
              mediaId: mediaRes.mediaId,
              fileName,
              caption: `Employment ${String(data.offer_type || "Offer")} Letter - ${candidateName} (${offerMonth} ${offerYear})`,
              employeeName: candidateName,
              moduleLabel: "offer_letter",
            },
            waConfig
          );
          directDocNote = docRes.success
            ? " Direct PDF attachment also sent!"
            : ` (Direct PDF note: ${docRes.error})`;
        }
      }

      const nowIso = new Date().toISOString();
      await persistOfferLetterFields({
        phone: whatsappPhone.trim(),
        pdf_url: publicUrl,
        whatsapp_status: "Sent",
        whatsapp_sent_at: nowIso,
        status: data.status === "draft" ? "issued" : data.status || "issued",
      });
      setSentStatus("Sent");

      const msg = `✓ Offer Letter sent via WhatsApp to +${formattedPhone} & PDF saved in Supabase!${directDocNote}`;
      setFeedback({ type: "success", text: msg });
      onToast?.(msg);
    } catch (err: any) {
      const errMsg = err?.message || "Failed to send Offer Letter via WhatsApp";
      setFeedback({ type: "error", text: errMsg });
      onToast?.(`❌ ${errMsg}`);
    } finally {
      setSendingWhatsApp(false);
      setSendingStep("");
    }
  };

  const handleSendDirectPdf = async () => {
    const formattedPhone = formatWhatsAppPhone(whatsappPhone);
    if (!formattedPhone || formattedPhone.length < 10) {
      setFeedback({ type: "error", text: "Please enter a valid 10-digit WhatsApp number." });
      return;
    }

    setSendingWhatsApp(true);
    setFeedback(null);
    const waConfig = getWhatsAppConfig();

    try {
      setSendingStep("Generating PDF & uploading to WhatsApp Media...");
      const { blob } = await buildMultiPagePdfBlob();

      // Also attempt Supabase upload in background so pdf_url stays updated if bucket exists
      const storageRes = await uploadOfferLetterPdfToStorage(blob, fileName);
      if (storageRes.success && storageRes.url) {
        setSavedPdfUrl(storageRes.url);
      }

      const mediaRes = await uploadPdfToWhatsAppMedia(blob, fileName, waConfig);
      if (!mediaRes.success || !mediaRes.mediaId) {
        throw new Error(mediaRes.error || "WhatsApp Media upload failed");
      }

      setSendingStep("Delivering direct Offer Letter PDF...");
      const docRes = await sendWhatsAppDocumentMessage(
        {
          phone: formattedPhone,
          mediaId: mediaRes.mediaId,
          fileName,
          caption: `Employment ${String(data.offer_type || "Offer")} Letter - ${candidateName} (${offerMonth} ${offerYear})`,
          employeeName: candidateName,
          moduleLabel: "offer_letter",
        },
        waConfig
      );

      if (!docRes.success) {
        throw new Error(docRes.error || "Failed to send direct PDF document");
      }

      await persistOfferLetterFields({
        phone: whatsappPhone.trim(),
        ...(storageRes.url ? { pdf_url: storageRes.url } : {}),
        whatsapp_status: "Sent",
        whatsapp_sent_at: new Date().toISOString(),
      });
      setSentStatus("Sent");

      const msg = `✓ Direct Offer Letter PDF delivered to +${formattedPhone} on WhatsApp!`;
      setFeedback({ type: "success", text: msg });
      onToast?.(msg);
    } catch (err: any) {
      const errMsg = err?.message || "Direct PDF send failed";
      setFeedback({ type: "error", text: errMsg });
      onToast?.(`❌ ${errMsg}`);
    } finally {
      setSendingWhatsApp(false);
      setSendingStep("");
    }
  };

  const formattedPreview = formatWhatsAppPhone(whatsappPhone);
  const waWebUrl = `https://wa.me/${formattedPreview || ""}?text=${encodeURIComponent(
    `Dear ${candidateName}, please find your Employment ${String(data.offer_type || "Offer")} Letter (${offerMonth} ${offerYear}) from St. John's English School.${savedPdfUrl ? ` PDF: ${savedPdfUrl}` : ""}`
  )}`;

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
          maxWidth: isWarning ? "740px" : "860px",
          maxHeight: "94vh",
          overflowY: "auto",
          boxShadow: "0 20px 50px rgba(0,0,0,0.25)",
          display: "flex",
          flexDirection: "column",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div
          className="no-print"
          style={{
            padding: "14px 22px",
            borderBottom: "1px solid #e2e8f0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "10px",
            background: "#f8fafc",
            borderTopLeftRadius: "14px",
            borderTopRightRadius: "14px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "14px", fontWeight: 800, color: "var(--ink)" }}>
              {isWarning ? "Official Warning Letter Preview" : "Employment Offer Letter Preview"}
            </span>
            {!isWarning && sentStatus === "Sent" && (
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 800,
                  padding: "2px 9px",
                  borderRadius: "999px",
                  background: "#dcfce7",
                  color: "#15803d",
                  border: "1px solid #86efac",
                }}
              >
                ✓ WhatsApp: Sent
              </span>
            )}
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {!isWarning && (
              <>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={downloading || sendingWhatsApp}
                  style={{
                    height: "36px",
                    padding: "0 13px",
                    borderRadius: "8px",
                    border: "1px solid #cbd5e1",
                    background: "#fff",
                    color: "#0f172a",
                    fontSize: "12px",
                    fontWeight: 700,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    cursor: "pointer",
                  }}
                >
                  {downloading ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
                  Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => setShowWhatsAppPanel((v) => !v)}
                  style={{
                    height: "36px",
                    padding: "0 14px",
                    borderRadius: "8px",
                    border: "1px solid #16a34a",
                    background: showWhatsAppPanel ? "#15803d" : "#16a34a",
                    color: "#fff",
                    fontSize: "12px",
                    fontWeight: 700,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "7px",
                    cursor: "pointer",
                  }}
                >
                  <WhatsAppLogo size={17} />
                  Send via WhatsApp
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              style={{
                height: "36px",
                padding: "0 14px",
                borderRadius: "8px",
                border: "none",
                background: "var(--blue)",
                color: "#fff",
                fontSize: "12px",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                cursor: "pointer",
              }}
            >
              <Printer size={14} /> Print Document
            </button>
            <button
              type="button"
              onClick={onClose}
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                background: "#fff",
                color: "#64748b",
                display: "grid",
                placeItems: "center",
                cursor: "pointer",
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Interactive WhatsApp Cloud API Dispatch Panel (Offer Letters) */}
        {!isWarning && showWhatsAppPanel && (
          <div
            className="no-print"
            style={{
              padding: "16px 22px",
              background: "#f0fdf4",
              borderBottom: "1px solid #bbf7d0",
              display: "grid",
              gap: "12px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <WhatsAppLogo size={22} />
                <div>
                  <b style={{ fontSize: "13px", color: "#14532d" }}>
                    Send Offer Letter via WhatsApp Cloud API
                  </b>
                  <div style={{ fontSize: "11px", color: "#166534" }}>
                    Template: <b>offer_letter</b> · Candidate: <b>{candidateName}</b> · {offerMonth} {offerYear} · PDF auto-saved to Supabase
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWhatsAppPanel(false)}
                style={{
                  border: "1px solid #86efac",
                  background: "#fff",
                  borderRadius: "6px",
                  padding: "4px 8px",
                  fontSize: "11px",
                  color: "#166534",
                  cursor: "pointer",
                }}
              >
                Hide Panel
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
              <label style={{ display: "grid", gap: "4px", fontSize: "12px", fontWeight: 700, color: "#14532d" }}>
                <span>Candidate WhatsApp Number (auto-adds 91 for 10 digits)</span>
                <input
                  type="tel"
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  placeholder="Enter 10-digit WhatsApp number..."
                  style={{
                    height: "38px",
                    padding: "0 12px",
                    borderRadius: "8px",
                    border: "1px solid #86efac",
                    background: "#fff",
                    fontSize: "13px",
                    color: "#0f172a",
                  }}
                />
                <small style={{ fontSize: "11px", color: "#15803d", fontWeight: 600 }}>
                  Recipient: {formattedPreview ? `+${formattedPreview}` : "Enter number above"}
                </small>
              </label>

              <label style={{ display: "grid", gap: "4px", fontSize: "12px", fontWeight: 700, color: "#14532d" }}>
                <span>Supabase Storage PDF Link (No Google Drive Needed)</span>
                <input
                  type="text"
                  readOnly
                  value={savedPdfUrl}
                  placeholder="Auto-generated & saved to Supabase on Send..."
                  style={{
                    height: "38px",
                    padding: "0 12px",
                    borderRadius: "8px",
                    border: "1px solid #86efac",
                    background: "#f8fafc",
                    fontSize: "12px",
                    color: "#334155",
                  }}
                />
                <small style={{ fontSize: "11px", color: "#15803d", fontWeight: 600 }}>
                  ✓ File ready: {fileName}
                </small>
              </label>
            </div>

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                fontSize: "12px",
                color: "#14532d",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={alsoSendDocument}
                onChange={(e) => setAlsoSendDocument(e.target.checked)}
              />
              <span>Also attach direct PDF file via WhatsApp Media (works within 24h chat window)</span>
            </label>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
              <button
                type="button"
                disabled={sendingWhatsApp}
                onClick={handleSendWhatsApp}
                style={{
                  height: "38px",
                  padding: "0 16px",
                  borderRadius: "8px",
                  border: "none",
                  background: "#15803d",
                  color: "#fff",
                  fontSize: "12px",
                  fontWeight: 800,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "7px",
                  cursor: "pointer",
                }}
              >
                {sendingWhatsApp ? <Loader2 size={15} className="spin" /> : <Send size={14} />}
                {sendingWhatsApp && sendingStep ? sendingStep : "Send PDF via WhatsApp (offer_letter)"}
              </button>

              <button
                type="button"
                disabled={sendingWhatsApp}
                onClick={handleSendDirectPdf}
                style={{
                  height: "38px",
                  padding: "0 14px",
                  borderRadius: "8px",
                  border: "1px solid #16a34a",
                  background: "#fff",
                  color: "#15803d",
                  fontSize: "12px",
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  cursor: "pointer",
                }}
              >
                <WhatsAppLogo size={15} />
                Send Direct PDF File
              </button>

              <a
                href={waWebUrl}
                target="_blank"
                rel="noreferrer"
                style={{
                  height: "38px",
                  padding: "0 13px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  background: "#fff",
                  color: "#334155",
                  fontSize: "12px",
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  textDecoration: "none",
                }}
              >
                WhatsApp Web
              </a>
            </div>

            {feedback && (
              <div
                style={{
                  padding: "10px 14px",
                  borderRadius: "8px",
                  fontSize: "12px",
                  fontWeight: 700,
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  background: feedback.type === "success" ? "#dcfce7" : "#fee2e2",
                  color: feedback.type === "success" ? "#166534" : "#991b1b",
                  border: `1px solid ${feedback.type === "success" ? "#86efac" : "#fca5a5"}`,
                }}
              >
                {feedback.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                <span>{feedback.text}</span>
              </div>
            )}
          </div>
        )}

        {/* Printable Official Document Body */}
        <div ref={printableRef}>
          {isWarning ? (
            <div
              style={{
                padding: "48px 56px",
                fontFamily: "Georgia, 'Times New Roman', serif",
                color: "#1e293b",
                lineHeight: 1.7,
                fontSize: "14px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "20px",
                  borderBottom: "2px solid #0f3661",
                  paddingBottom: "16px",
                  marginBottom: "24px",
                  fontFamily: "system-ui, -apple-system, sans-serif",
                }}
              >
                <img
                  src="https://res.cloudinary.com/oilisvfi/image/upload/v1786000074/logo_final_frchld.jpg"
                  alt="Logo"
                  style={{
                    width: "70px",
                    height: "70px",
                    objectFit: "contain",
                    border: "2px solid #d9ae45",
                    borderRadius: "50%",
                    padding: "2px",
                  }}
                />
                <div style={{ flex: 1 }}>
                  <h1 style={{ fontSize: "22px", fontWeight: 900, margin: 0, color: "#0f3661", letterSpacing: "0.5px" }}>
                    ST. JOHN&apos;S ENGLISH SCHOOL
                  </h1>
                  <div style={{ fontSize: "11px", color: "#475569", marginTop: "2px" }}>
                    Affiliation No: WB/ENG/2012/948 • School Code: SJES-WB-70001
                  </div>
                  <div style={{ fontSize: "11px", color: "#475569" }}>
                    Dankuni, Hooghly, West Bengal • Email: st.jjohnsenglishschool@gmail.com
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  marginBottom: "24px",
                  fontSize: "13px",
                  fontFamily: "system-ui, sans-serif",
                }}
              >
                <div>
                  <b>Ref No:</b> SJES/HR/WL/{String(data.letter_id || "2026-001")}
                </div>
                <div>
                  <b>Date:</b> {String(data.issue_date || new Date().toISOString().slice(0, 10))}
                </div>
              </div>

              <div style={{ textAlign: "center", marginBottom: "30px" }}>
                <span
                  style={{
                    fontSize: "16px",
                    fontWeight: "bold",
                    textTransform: "uppercase",
                    letterSpacing: "1px",
                    color: "#b91c1c",
                    borderBottom: "2px solid #b91c1c",
                    paddingBottom: "4px",
                  }}
                >
                  Official Written Warning Notice
                </span>
              </div>

              <div style={{ marginBottom: "20px" }}>
                To,
                <br />
                <b>{String(data.employee_name || "Recipient")}</b>
                <br />
                {data.designation ? (
                  <span>
                    Designation: <b>{String(data.designation)}</b>
                    <br />
                  </span>
                ) : null}
                <span>St. John&apos;s English School, Dankuni</span>
              </div>

              <div>
                <div style={{ marginBottom: "16px", fontWeight: "bold" }}>
                  Subject: {String(data.subject || "Official Warning regarding conduct / performance")}
                </div>
                <p>Dear {String(data.employee_name || "Colleague")},</p>
                <p>
                  This letter serves as an official formal warning regarding your{" "}
                  <b>{String(data.warning_type || "conduct / attendance / performance")}</b>.
                </p>
                <div
                  style={{
                    background: "#fef2f2",
                    borderLeft: "4px solid #ef4444",
                    padding: "14px 18px",
                    margin: "18px 0",
                    fontFamily: "system-ui, sans-serif",
                    fontSize: "13px",
                  }}
                >
                  <b>Particulars of the Incident / Concern:</b>
                  <div style={{ marginTop: "6px" }}>
                    {String(
                      data.description ||
                        "Failure to adhere to school operating standards and institutional timing expectations."
                    )}
                  </div>
                </div>
                <p>
                  Please note that St. John&apos;s English School values professionalism,
                  punctuality, and dedication. You are hereby advised to rectify the above
                  matter immediately. Failure to demonstrate satisfactory improvement may
                  lead to further disciplinary action under school service rules.
                </p>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-end",
                  marginTop: "56px",
                  fontFamily: "system-ui, sans-serif",
                }}
              >
                <div style={{ textAlign: "center", width: "200px" }}>
                  <div style={{ borderTop: "1px solid #94a3b8", paddingTop: "6px", fontSize: "12px", fontWeight: 700, color: "#475569" }}>
                    Employee Acknowledgement
                  </div>
                </div>
                <div style={{ textAlign: "center", width: "200px" }}>
                  <div style={{ borderTop: "1px solid #94a3b8", paddingTop: "6px", fontSize: "12px", fontWeight: 700, color: "#0f3661" }}>
                    {String(data.issued_by || "Principal / Director")}
                  </div>
                  <div style={{ fontSize: "10px", color: "#64748b" }}>St. John&apos;s English School</div>
                </div>
              </div>
            </div>
          ) : (
            <OfferLetterDocument data={data} />
          )}
        </div>
      </div>
    </div>
  );
}
