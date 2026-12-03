import React, { useState, useEffect, useRef } from "react";
import {
  Printer,
  Download,
  X,
  MessageCircle,
  Send,
  Settings,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  FileText,
  Loader2,
  RotateCcw,
} from "lucide-react";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import { fetchCollectionData, isUUID } from "../lib/supabase";
import { calculateEmployeeLeaveSummary, EmployeeLeaveSummary } from "../lib/leaveSalaryRules";
import { AuthorisedSignatureSvg } from "../lib/signatureData";
import {
  WhatsAppConfig,
  SalarySlipWhatsAppStatus,
  getWhatsAppConfig,
  saveWhatsAppConfig,
  resetWhatsAppConfig,
  formatWhatsAppPhone,
  getSalarySlipWhatsAppStatus,
  saveSalarySlipWhatsAppStatus,
  uploadSalarySlipPdfToStorage,
  uploadPdfToWhatsAppMedia,
  sendWhatsAppSalaryTemplate,
  sendWhatsAppDocumentMessage,
  buildWhatsAppWebFallbackUrl,
} from "../lib/whatsappSalarySlip";

interface SalarySlipProps {
  slip: Record<string, unknown>;
  onClose: () => void;
  initialShowWhatsApp?: boolean;
  onToast?: (msg: string) => void;
}

export default function SalarySlipModal({
  slip,
  onClose,
  initialShowWhatsApp = false,
  onToast,
}: SalarySlipProps) {
  const [downloading, setDownloading] = useState(false);
  const [employeeData, setEmployeeData] = useState<Record<string, any>>({});
  const [allLeaves, setAllLeaves] = useState<Record<string, any>[]>([]);
  const [leaveSummary, setLeaveSummary] = useState<EmployeeLeaveSummary | null>(null);
  const printableRef = useRef<HTMLDivElement>(null);

  // WhatsApp & PDF Dispatch State
  const [showWhatsAppPanel, setShowWhatsAppPanel] = useState(Boolean(initialShowWhatsApp));
  const [whatsappPhone, setWhatsappPhone] = useState("");
  const [generatedPdfBlob, setGeneratedPdfBlob] = useState<Blob | null>(null);
  const [generatedPdfFileName, setGeneratedPdfFileName] = useState("");
  const [pdfReadyBanner, setPdfReadyBanner] = useState(false);
  const [uploadedPdfUrl, setUploadedPdfUrl] = useState("");
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);
  const [sendingStep, setSendingStep] = useState("");
  const [alsoSendDocument, setAlsoSendDocument] = useState(false);
  const [whatsappFeedback, setWhatsappFeedback] = useState<{
    type: "success" | "error" | "info";
    text: string;
    messageId?: string;
  } | null>(null);
  const [lastSendStatus, setLastSendStatus] = useState<SalarySlipWhatsAppStatus | null>(null);
  const [showApiSettings, setShowApiSettings] = useState(false);
  const [waConfig, setWaConfig] = useState<WhatsAppConfig>(() => getWhatsAppConfig());

  // Month & Year parsing
  const slipMonth = String(slip.month || "August");
  const slipYear = Number(slip.year || new Date().getFullYear());

  // Load employee details and leave records to ensure up-to-date calculation
  useEffect(() => {
    let isMounted = true;
    async function loadData() {
      try {
        const empId = slip.emp_id || slip.emp_code || slip.id;
        const [empRecords, leaveRecords, balanceRecords] = await Promise.all([
          fetchCollectionData("employee_master"),
          fetchCollectionData("leave_application"),
          fetchCollectionData("leave_balance"),
        ]);

        if (!isMounted) return;

        let matchedEmp: Record<string, any> = { ...slip };
        if (empRecords && empRecords.length > 0) {
          const found = empRecords.find(
            (e: any) =>
              (empId && (e.emp_id === empId || e.emp_code === empId)) ||
              (slip.employee_name &&
                `${e.first_name || ""} ${e.last_name || ""}`.trim().toLowerCase() ===
                  String(slip.employee_name).trim().toLowerCase())
          );
          if (found) {
            matchedEmp = { ...found, ...slip };
          }
        }

        const matchedBal = balanceRecords?.find(
          (b: any) =>
            (matchedEmp.emp_id && b.emp_id === matchedEmp.emp_id) ||
            (empId && b.emp_id === empId) ||
            (slip.employee_name && String(b.employee_name || "").toLowerCase() === String(slip.employee_name).toLowerCase())
        );

        setEmployeeData(matchedEmp);
        setAllLeaves(leaveRecords || []);

        const resolvedPhone = String(
          matchedEmp.whatsapp_number ||
            matchedEmp.mobile_primary ||
            slip.whatsapp_number ||
            slip.mobile_primary ||
            slip.phone ||
            ""
        ).trim();
        if (resolvedPhone) {
          setWhatsappPhone((prev) => prev || resolvedPhone);
        }

        // Calculate leave summary with Supabase balance record
        const summary = calculateEmployeeLeaveSummary(matchedEmp, leaveRecords || [], slipMonth, slipYear, matchedBal);
        setLeaveSummary(summary);
      } catch (err) {
        console.warn("Failed to load employee/leave data for salary slip:", err);
        const fallbackSummary = calculateEmployeeLeaveSummary(slip, [], slipMonth, slipYear);
        setLeaveSummary(fallbackSummary);
      }
    }
    loadData();
    return () => {
      isMounted = false;
    };
  }, [slip, slipMonth, slipYear]);

  // Earnings calculations
  const basic = Number(slip.basic_salary || employeeData.basic_salary || 0);
  const hra = Number(slip.hra || 0);
  const da = Number(slip.da || 0);
  const otherAllow = Number(slip.other_allowances || 0);
  const gross = Number(slip.gross_salary || basic + hra + da + otherAllow);

  // Leave Without Pay (LWP) calculation
  const lwpDays = Number(slip.lwp_days ?? leaveSummary?.lwpDays ?? 0);
  const lwpDeduction = Number(
    slip.lwp_deduction ??
      (leaveSummary?.lwpSalaryDeduction !== undefined
        ? leaveSummary.lwpSalaryDeduction
        : Math.round(lwpDays * (basic > 0 ? basic / 30 : 0)))
  );

  // Deductions calculations
  const otherDed = Number(slip.other_deductions || 0);
  const totalDed = Number(
    slip.total_deductions || lwpDeduction + otherDed
  );

  // Net Take-Home Salary
  const netSalary = Number(slip.net_salary || Math.max(0, gross - totalDed));

  // Employee meta details
  const empName = String(
    slip.employee_name ||
      `${employeeData.first_name || ""} ${employeeData.last_name || ""}`.trim() ||
      "Staff Member"
  );
  const nonUuidCode = (val: unknown) => {
    const s = String(val || "").trim();
    return s && !isUUID(s) ? s : "";
  };
  const empCode =
    nonUuidCode(slip.emp_code) ||
    nonUuidCode(employeeData.emp_code) ||
    nonUuidCode(slip.emp_id) ||
    nonUuidCode(employeeData.emp_id) ||
    "EMP-001";
  const designation = String(
    slip.designation || employeeData.designation || "Teaching Staff"
  );
  const department = String(
    slip.department || employeeData.department || "Academic Faculty"
  );
  const joiningDate = String(
    employeeData.date_of_joining || employeeData.joining_date || slip.date_of_joining || "—"
  );
  const employmentStatus =
    leaveSummary?.employmentStatus ||
    String(employeeData.employment_status || slip.employment_status || "Permanent");
  const isProbationary = employmentStatus === "Probationary";

  const paymentMode = String(slip.payment_mode || "Bank Transfer");
  const disbursementDate = String(
    slip.payment_date ||
      slip.disbursement_date ||
      new Date().toISOString().split("T")[0]
  );
  const status = String(slip.status || "PAID").toUpperCase();

  useEffect(() => {
    setLastSendStatus(getSalarySlipWhatsAppStatus(empCode, slipMonth, slipYear));
  }, [empCode, slipMonth, slipYear]);

  // Print Payslip handler
  const handlePrint = () => {
    window.print();
  };

  // Shared PDF generator returning jsPDF instance + Blob + filename
  const generatePayslipPdf = async (): Promise<{
    pdf: jsPDF;
    blob: Blob;
    fileName: string;
  } | null> => {
    const el = printableRef.current;
    if (!el) return null;

    const canvas = await html2canvas(el, {
      scale: 2.5,
      useCORS: true,
      logging: false,
      backgroundColor: "#ffffff",
    });

    const imgData = canvas.toDataURL("image/png");
    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
    });

    const pdfWidth = 210;
    const pdfHeight = 297;
    const imgHeight = (canvas.height * pdfWidth) / canvas.width;

    // Fit gracefully onto the single A4 sheet
    pdf.addImage(imgData, "PNG", 0, 0, pdfWidth, Math.min(pdfHeight, imgHeight));
    const fileName = `Payslip_${empCode}_${slipMonth}_${slipYear}.pdf`.replace(/\s+/g, "_");
    const blob = pdf.output("blob");
    setGeneratedPdfBlob(blob);
    setGeneratedPdfFileName(fileName);
    return { pdf, blob, fileName };
  };

  // Direct Download PDF handler using jsPDF + html2canvas
  const handleDownloadPdf = async () => {
    try {
      setDownloading(true);
      const res = await generatePayslipPdf();
      if (!res) return;
      res.pdf.save(res.fileName);
      setPdfReadyBanner(true);
      setWhatsappFeedback({
        type: "info",
        text: `PDF generated (${res.fileName}). Click "Send via WhatsApp" to send it to ${empName}.`,
      });
    } catch (err) {
      console.warn("Failed to generate direct PDF, using browser print:", err);
      window.print();
    } finally {
      setDownloading(false);
    }
  };

  const ensurePdfBlob = async (): Promise<{ blob: Blob; fileName: string }> => {
    if (generatedPdfBlob && generatedPdfFileName) {
      return { blob: generatedPdfBlob, fileName: generatedPdfFileName };
    }
    setSendingStep("Generating Salary Slip PDF...");
    const res = await generatePayslipPdf();
    if (!res) {
      throw new Error("Could not render Salary Slip PDF.");
    }
    return { blob: res.blob, fileName: res.fileName };
  };

  // Send via WhatsApp using the school's 'salary_ai' Meta Cloud API template
  const handleSendWhatsAppTemplate = async () => {
    const formattedPhone = formatWhatsAppPhone(whatsappPhone);
    if (!formattedPhone || formattedPhone.length < 10) {
      setWhatsappFeedback({
        type: "error",
        text: "Please enter a valid 10-digit or international employee WhatsApp number.",
      });
      return;
    }

    setSendingWhatsApp(true);
    setWhatsappFeedback(null);

    try {
      const { blob, fileName } = await ensurePdfBlob();

      let pdfLink = uploadedPdfUrl.trim();
      if (!pdfLink || !/^https?:\/\//i.test(pdfLink)) {
        setSendingStep("Uploading PDF to get shareable link...");
        const uploadRes = await uploadSalarySlipPdfToStorage(blob, fileName);
        if (uploadRes.success && uploadRes.url) {
          pdfLink = uploadRes.url;
          setUploadedPdfUrl(uploadRes.url);
        } else {
          const errText = `Cloud PDF link upload failed (${uploadRes.error || "Storage bucket unavailable"}). Use "Send Direct PDF File" below or paste a Google Drive PDF link.`;
          setWhatsappFeedback({ type: "error", text: errText });
          setSendingWhatsApp(false);
          setSendingStep("");
          return;
        }
      }

      setSendingStep(`Sending '${waConfig.templateName}' WhatsApp template to +${formattedPhone}...`);
      const sendRes = await sendWhatsAppSalaryTemplate(
        {
          employeeName: empName,
          month: slipMonth,
          year: slipYear,
          link: pdfLink,
          phone: formattedPhone,
        },
        waConfig
      );

      if (!sendRes.success) {
        const failRecord: SalarySlipWhatsAppStatus = {
          status: "Failed",
          timestamp: new Date().toISOString(),
          phone: formattedPhone,
          link: pdfLink,
          error: sendRes.error,
          mode: "template",
        };
        saveSalarySlipWhatsAppStatus(empCode, slipMonth, slipYear, failRecord);
        setLastSendStatus(failRecord);
        setWhatsappFeedback({
          type: "error",
          text: sendRes.error || "Failed to send WhatsApp message.",
        });
        onToast?.(`WhatsApp send failed: ${sendRes.error}`);
        return;
      }

      let finalMode: SalarySlipWhatsAppStatus["mode"] = "template";
      let docNote = "";

      if (alsoSendDocument) {
        setSendingStep("Uploading & attaching direct PDF file to WhatsApp...");
        const mediaRes = await uploadPdfToWhatsAppMedia(blob, fileName, waConfig);
        if (mediaRes.success && mediaRes.mediaId) {
          const docRes = await sendWhatsAppDocumentMessage(
            {
              phone: formattedPhone,
              mediaId: mediaRes.mediaId,
              fileName,
              caption: `Salary Slip - ${empName} (${slipMonth} ${slipYear}) | Net Payable: ₹${netSalary.toLocaleString("en-IN")}`,
              employeeName: empName,
            },
            waConfig
          );
          if (docRes.success) {
            finalMode = "template+document";
            docNote = " + Direct PDF attached";
          }
        }
      }

      const successRecord: SalarySlipWhatsAppStatus = {
        status: "Sent",
        timestamp: new Date().toISOString(),
        phone: formattedPhone,
        link: pdfLink,
        messageId: sendRes.messageId,
        mode: finalMode,
      };
      saveSalarySlipWhatsAppStatus(empCode, slipMonth, slipYear, successRecord);
      setLastSendStatus(successRecord);
      setPdfReadyBanner(false);
      setWhatsappFeedback({
        type: "success",
        text: `Salary slip sent to ${empName} (+${formattedPhone}) via '${waConfig.templateName}'${docNote}!`,
        messageId: sendRes.messageId,
      });
      onToast?.(`✓ Salary Slip sent via WhatsApp to ${empName} (+${formattedPhone})`);
    } catch (err: any) {
      setWhatsappFeedback({
        type: "error",
        text: err?.message || "Unexpected error while sending via WhatsApp.",
      });
    } finally {
      setSendingWhatsApp(false);
      setSendingStep("");
    }
  };

  // Send PDF directly as a WhatsApp Document attachment via Meta /media API
  const handleSendDirectPdfDocument = async () => {
    const formattedPhone = formatWhatsAppPhone(whatsappPhone);
    if (!formattedPhone || formattedPhone.length < 10) {
      setWhatsappFeedback({
        type: "error",
        text: "Please enter a valid 10-digit or international employee WhatsApp number.",
      });
      return;
    }

    setSendingWhatsApp(true);
    setWhatsappFeedback(null);

    try {
      const { blob, fileName } = await ensurePdfBlob();
      setSendingStep("Uploading PDF file to WhatsApp Media API...");
      const mediaRes = await uploadPdfToWhatsAppMedia(blob, fileName, waConfig);

      if (!mediaRes.success || !mediaRes.mediaId) {
        setWhatsappFeedback({
          type: "error",
          text: mediaRes.error || "Failed to upload PDF to WhatsApp Media API.",
        });
        return;
      }

      setSendingStep(`Sending PDF document to +${formattedPhone}...`);
      const docRes = await sendWhatsAppDocumentMessage(
        {
          phone: formattedPhone,
          mediaId: mediaRes.mediaId,
          fileName,
          caption: `Salary Slip for ${slipMonth} ${slipYear} - ${empName} (Net Payable: ₹${netSalary.toLocaleString("en-IN")})`,
          employeeName: empName,
        },
        waConfig
      );

      if (docRes.success) {
        const successRecord: SalarySlipWhatsAppStatus = {
          status: "Sent",
          timestamp: new Date().toISOString(),
          phone: formattedPhone,
          messageId: docRes.messageId,
          mode: "document",
        };
        saveSalarySlipWhatsAppStatus(empCode, slipMonth, slipYear, successRecord);
        setLastSendStatus(successRecord);
        setPdfReadyBanner(false);
        setWhatsappFeedback({
          type: "success",
          text: `PDF file (${fileName}) sent directly to ${empName} (+${formattedPhone}) on WhatsApp!`,
          messageId: docRes.messageId,
        });
        onToast?.(`✓ Salary Slip PDF sent directly to ${empName} on WhatsApp`);
      } else {
        const failRecord: SalarySlipWhatsAppStatus = {
          status: "Failed",
          timestamp: new Date().toISOString(),
          phone: formattedPhone,
          error: docRes.error,
          mode: "document",
        };
        saveSalarySlipWhatsAppStatus(empCode, slipMonth, slipYear, failRecord);
        setLastSendStatus(failRecord);
        setWhatsappFeedback({
          type: "error",
          text: docRes.error || "Failed to send PDF document via WhatsApp.",
        });
      }
    } catch (err: any) {
      setWhatsappFeedback({
        type: "error",
        text: err?.message || "Unexpected error sending PDF document.",
      });
    } finally {
      setSendingWhatsApp(false);
      setSendingStep("");
    }
  };

  const handleSaveApiConfig = () => {
    const saved = saveWhatsAppConfig(waConfig);
    setWaConfig(saved);
    setShowApiSettings(false);
    setWhatsappFeedback({
      type: "info",
      text: "WhatsApp API credentials saved for this browser.",
    });
  };

  const handleResetApiConfig = () => {
    const defaults = resetWhatsAppConfig();
    setWaConfig(defaults);
    setWhatsappFeedback({
      type: "info",
      text: "WhatsApp API credentials restored to school defaults.",
    });
  };

  const formattedPreviewPhone = formatWhatsAppPhone(whatsappPhone);

  return (
    <div
      className="printable-modal-overlay"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(6, 23, 44, 0.72)",
        backdropFilter: "blur(4px)",
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
      onClick={onClose}
    >
      <div
        className="printable-modal-card"
        style={{
          background: "#fff",
          borderRadius: "14px",
          width: "100%",
          maxWidth: "840px",
          maxHeight: "94vh",
          overflowY: "auto",
          boxShadow: "0 25px 50px rgba(0,0,0,0.3)",
          display: "flex",
          flexDirection: "column",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Top Actions Toolbar (Hidden during print) */}
        <div
          className="no-print"
          style={{
            padding: "14px 24px",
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
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "15px", fontWeight: 800, color: "#0f3661" }}>
              Monthly Payslip Preview
            </span>
            <span
              style={{
                fontSize: "12px",
                padding: "2px 8px",
                borderRadius: "12px",
                background: isProbationary ? "#fef3c7" : "#dcfce7",
                color: isProbationary ? "#92400e" : "#166534",
                fontWeight: 700,
              }}
            >
              {employmentStatus}
            </span>
            {lastSendStatus && (
              <span
                title={`Last attempt: ${new Date(lastSendStatus.timestamp).toLocaleString("en-IN")} (${lastSendStatus.phone})`}
                style={{
                  fontSize: "11px",
                  padding: "2px 8px",
                  borderRadius: "12px",
                  background: lastSendStatus.status === "Sent" ? "#dcfce7" : "#fee2e2",
                  color: lastSendStatus.status === "Sent" ? "#15803d" : "#b91c1c",
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                {lastSendStatus.status === "Sent" ? (
                  <CheckCircle2 size={12} />
                ) : (
                  <AlertCircle size={12} />
                )}
                WhatsApp: {lastSendStatus.status}
              </span>
            )}
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              onClick={handleDownloadPdf}
              disabled={downloading || sendingWhatsApp}
              title="Generate and download official PDF file"
              style={{
                padding: "8px 14px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                background: "#fff",
                color: "#0f3661",
                fontSize: "13px",
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                gap: "6px",
                cursor: "pointer",
              }}
            >
              <Download size={15} /> {downloading ? "Generating..." : "Download PDF"}
            </button>

            <button
              onClick={() => setShowWhatsAppPanel((prev) => !prev)}
              disabled={downloading}
              title="Send generated Salary Slip PDF to employee WhatsApp number"
              style={{
                padding: "8px 15px",
                borderRadius: "6px",
                border: "none",
                background: showWhatsAppPanel ? "#15803d" : "#16a34a",
                color: "#fff",
                fontSize: "13px",
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                gap: "6px",
                cursor: "pointer",
                boxShadow: "0 2px 4px rgba(22, 163, 74, 0.25)",
              }}
            >
              <MessageCircle size={15} /> Send via WhatsApp
            </button>

            <button
              onClick={handlePrint}
              style={{
                padding: "8px 16px",
                borderRadius: "6px",
                border: "none",
                background: "#0f3661",
                color: "#fff",
                fontSize: "13px",
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                gap: "6px",
                cursor: "pointer",
                boxShadow: "0 2px 4px rgba(15, 54, 97, 0.25)",
              }}
            >
              <Printer size={15} /> Print Payslip
            </button>

            <button
              onClick={onClose}
              title="Close window"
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

        {/* Post-PDF Generation Prompt Banner */}
        {pdfReadyBanner && !showWhatsAppPanel && (
          <div
            className="no-print"
            style={{
              padding: "10px 24px",
              background: "#f0fdf4",
              borderBottom: "1px solid #bbf7d0",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", color: "#166534", fontWeight: 600 }}>
              <CheckCircle2 size={16} color="#16a34a" />
              <span>
                PDF generated (<b>{generatedPdfFileName}</b>). Ready to send to <b>{empName}</b> on WhatsApp
                {formattedPreviewPhone ? ` (+${formattedPreviewPhone})` : ""}.
              </span>
            </div>
            <button
              onClick={() => setShowWhatsAppPanel(true)}
              style={{
                padding: "6px 14px",
                borderRadius: "6px",
                border: "none",
                background: "#16a34a",
                color: "#fff",
                fontSize: "12px",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                cursor: "pointer",
              }}
            >
              <Send size={13} /> Open WhatsApp Send
            </button>
          </div>
        )}

        {/* WhatsApp Dispatch Panel (Hidden during print) */}
        {showWhatsAppPanel && (
          <div
            className="no-print"
            style={{
              padding: "16px 24px",
              background: "#f0fdf4",
              borderBottom: "1px solid #bbf7d0",
              display: "flex",
              flexDirection: "column",
              gap: "12px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <MessageCircle size={18} color="#15803d" />
                <div>
                  <div style={{ fontSize: "14px", fontWeight: 800, color: "#14532d" }}>
                    Send Salary Slip PDF via WhatsApp Cloud API
                  </div>
                  <div style={{ fontSize: "11px", color: "#166534" }}>
                    Template: <b>{waConfig.templateName}</b> • {empName} ({slipMonth} {slipYear}) • Net: ₹{netSalary.toLocaleString("en-IN")}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <button
                  type="button"
                  onClick={() => setShowApiSettings((prev) => !prev)}
                  style={{
                    padding: "5px 10px",
                    borderRadius: "6px",
                    border: "1px solid #86efac",
                    background: "#fff",
                    color: "#166534",
                    fontSize: "11px",
                    fontWeight: 700,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                    cursor: "pointer",
                  }}
                >
                  <Settings size={13} /> {showApiSettings ? "Hide API Settings" : "API Settings"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowWhatsAppPanel(false)}
                  title="Collapse WhatsApp panel"
                  style={{
                    padding: "5px",
                    borderRadius: "6px",
                    border: "1px solid #86efac",
                    background: "#fff",
                    color: "#166534",
                    cursor: "pointer",
                  }}
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            {/* Phone + Optional Link Row */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: "12px",
                alignItems: "end",
              }}
            >
              <div>
                <label style={{ display: "block", fontSize: "11px", fontWeight: 700, color: "#14532d", marginBottom: "4px" }}>
                  Employee WhatsApp Number (auto-adds 91 for 10 digits)
                </label>
                <input
                  type="tel"
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  placeholder="e.g. 9876543210 or 919876543210"
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: "6px",
                    border: "1px solid #86efac",
                    background: "#fff",
                    fontSize: "13px",
                    fontWeight: 600,
                    color: "#0f172a",
                    boxSizing: "border-box",
                  }}
                />
                {formattedPreviewPhone && (
                  <div style={{ fontSize: "10px", color: "#15803d", marginTop: "3px" }}>
                    Formatted Recipient: <b>+{formattedPreviewPhone}</b>
                  </div>
                )}
              </div>

              <div>
                <label style={{ display: "block", fontSize: "11px", fontWeight: 700, color: "#14532d", marginBottom: "4px" }}>
                  PDF Link (auto-uploaded on send, or paste Drive URL)
                </label>
                <input
                  type="url"
                  value={uploadedPdfUrl}
                  onChange={(e) => setUploadedPdfUrl(e.target.value)}
                  placeholder="Auto-generated after PDF upload..."
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: "6px",
                    border: "1px solid #86efac",
                    background: "#fff",
                    fontSize: "12px",
                    color: "#0f172a",
                    boxSizing: "border-box",
                  }}
                />
                <div style={{ fontSize: "10px", color: "#15803d", marginTop: "3px" }}>
                  {generatedPdfBlob
                    ? `✓ PDF Ready: ${generatedPdfFileName}`
                    : "PDF will be generated automatically when you click Send"}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", justifyContent: "space-between" }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "#14532d", fontWeight: 600, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={alsoSendDocument}
                  onChange={(e) => setAlsoSendDocument(e.target.checked)}
                />
                Also attach direct PDF file via WhatsApp Media (works within 24h chat window)
              </label>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={handleSendWhatsAppTemplate}
                  disabled={sendingWhatsApp}
                  style={{
                    padding: "8px 16px",
                    borderRadius: "6px",
                    border: "none",
                    background: sendingWhatsApp ? "#86efac" : "#15803d",
                    color: "#fff",
                    fontSize: "13px",
                    fontWeight: 700,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    cursor: sendingWhatsApp ? "not-allowed" : "pointer",
                  }}
                >
                  {sendingWhatsApp ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                  {sendingWhatsApp
                    ? sendingStep || "Sending..."
                    : generatedPdfBlob
                    ? "Send PDF via WhatsApp (salary_ai)"
                    : "Generate PDF & Send via WhatsApp"}
                </button>

                <button
                  type="button"
                  onClick={handleSendDirectPdfDocument}
                  disabled={sendingWhatsApp}
                  title="Upload generated PDF to Meta WhatsApp Media API and send as a document attachment"
                  style={{
                    padding: "8px 13px",
                    borderRadius: "6px",
                    border: "1px solid #16a34a",
                    background: "#fff",
                    color: "#15803d",
                    fontSize: "12px",
                    fontWeight: 700,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    cursor: sendingWhatsApp ? "not-allowed" : "pointer",
                  }}
                >
                  <FileText size={14} /> Send Direct PDF File
                </button>

                {formattedPreviewPhone && (
                  <a
                    href={buildWhatsAppWebFallbackUrl({
                      phone: formattedPreviewPhone,
                      employeeName: empName,
                      month: slipMonth,
                      year: slipYear,
                      netSalary,
                      link: uploadedPdfUrl || undefined,
                    })}
                    target="_blank"
                    rel="noreferrer"
                    title="Open WhatsApp Web chat with pre-filled salary message"
                    style={{
                      padding: "8px 12px",
                      borderRadius: "6px",
                      border: "1px solid #cbd5e1",
                      background: "#fff",
                      color: "#334155",
                      fontSize: "12px",
                      fontWeight: 600,
                      textDecoration: "none",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                    }}
                  >
                    <ExternalLink size={13} /> WhatsApp Web
                  </a>
                )}
              </div>
            </div>

            {/* Editable Meta WhatsApp Cloud API Settings */}
            {showApiSettings && (
              <div
                style={{
                  background: "#fff",
                  border: "1px solid #bbf7d0",
                  borderRadius: "8px",
                  padding: "12px",
                  display: "grid",
                  gap: "10px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: "12px", fontWeight: 800, color: "#0f3661" }}>
                    Meta WhatsApp Cloud API Credentials
                  </span>
                  <button
                    type="button"
                    onClick={handleResetApiConfig}
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "#64748b",
                      fontSize: "11px",
                      fontWeight: 600,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      cursor: "pointer",
                    }}
                  >
                    <RotateCcw size={12} /> Reset Defaults
                  </button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "10px", fontWeight: 700, color: "#475569" }}>
                      Phone Number ID
                    </label>
                    <input
                      type="text"
                      value={waConfig.phoneNumberId}
                      onChange={(e) => setWaConfig({ ...waConfig, phoneNumberId: e.target.value })}
                      style={{ width: "100%", padding: "6px 8px", borderRadius: "5px", border: "1px solid #cbd5e1", fontSize: "12px", boxSizing: "border-box" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "10px", fontWeight: 700, color: "#475569" }}>
                      Template Name
                    </label>
                    <input
                      type="text"
                      value={waConfig.templateName}
                      onChange={(e) => setWaConfig({ ...waConfig, templateName: e.target.value })}
                      style={{ width: "100%", padding: "6px 8px", borderRadius: "5px", border: "1px solid #cbd5e1", fontSize: "12px", boxSizing: "border-box" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "10px", fontWeight: 700, color: "#475569" }}>
                      API Version / Lang
                    </label>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <input
                        type="text"
                        value={waConfig.apiVersion}
                        onChange={(e) => setWaConfig({ ...waConfig, apiVersion: e.target.value })}
                        style={{ width: "55%", padding: "6px 8px", borderRadius: "5px", border: "1px solid #cbd5e1", fontSize: "12px", boxSizing: "border-box" }}
                      />
                      <input
                        type="text"
                        value={waConfig.templateLang}
                        onChange={(e) => setWaConfig({ ...waConfig, templateLang: e.target.value })}
                        style={{ width: "45%", padding: "6px 8px", borderRadius: "5px", border: "1px solid #cbd5e1", fontSize: "12px", boxSizing: "border-box" }}
                      />
                    </div>
                  </div>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "10px", fontWeight: 700, color: "#475569" }}>
                    Meta Access Token
                  </label>
                  <input
                    type="password"
                    value={waConfig.accessToken}
                    onChange={(e) => setWaConfig({ ...waConfig, accessToken: e.target.value })}
                    style={{ width: "100%", padding: "6px 8px", borderRadius: "5px", border: "1px solid #cbd5e1", fontSize: "12px", boxSizing: "border-box" }}
                  />
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    onClick={handleSaveApiConfig}
                    style={{
                      padding: "6px 14px",
                      borderRadius: "6px",
                      border: "none",
                      background: "#0f3661",
                      color: "#fff",
                      fontSize: "12px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Save API Settings
                  </button>
                </div>
              </div>
            )}

            {/* Status / Feedback Message */}
            {whatsappFeedback && (
              <div
                style={{
                  padding: "8px 12px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  fontWeight: 600,
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  background:
                    whatsappFeedback.type === "success"
                      ? "#dcfce7"
                      : whatsappFeedback.type === "error"
                      ? "#fee2e2"
                      : "#e0f2fe",
                  color:
                    whatsappFeedback.type === "success"
                      ? "#166534"
                      : whatsappFeedback.type === "error"
                      ? "#b91c1c"
                      : "#0369a1",
                  border: `1px solid ${
                    whatsappFeedback.type === "success"
                      ? "#86efac"
                      : whatsappFeedback.type === "error"
                      ? "#fca5a5"
                      : "#bae6fd"
                  }`,
                }}
              >
                {whatsappFeedback.type === "success" ? (
                  <CheckCircle2 size={15} />
                ) : (
                  <AlertCircle size={15} />
                )}
                <span>
                  {whatsappFeedback.text}
                  {whatsappFeedback.messageId && (
                    <span style={{ opacity: 0.8, marginLeft: "6px", fontSize: "11px" }}>
                      (ID: {whatsappFeedback.messageId})
                    </span>
                  )}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Printable Official A4 Payslip Sheet */}
        <div
          id="printable-salary-slip"
          ref={printableRef}
          style={{
            padding: "32px 36px",
            fontFamily: "system-ui, -apple-system, sans-serif",
            color: "#1e293b",
            background: "#ffffff",
            boxSizing: "border-box",
            lineHeight: 1.4,
          }}
        >
          {/* Print specific stylesheet inline to guarantee perfect single-page A4 printing */}
          <style>{`
            @media print {
              @page {
                size: A4 portrait;
                margin: 8mm 10mm;
              }
              body * {
                visibility: hidden;
              }
              #printable-salary-slip, #printable-salary-slip * {
                visibility: visible;
              }
              #printable-salary-slip {
                position: absolute;
                left: 0;
                top: 0;
                width: 100% !important;
                padding: 0 !important;
                margin: 0 !important;
              }
              .no-print {
                display: none !important;
              }
            }
          `}</style>

          {/* School Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "18px",
              borderBottom: "2px solid #0f3661",
              paddingBottom: "14px",
              marginBottom: "16px",
            }}
          >
            <img
              src="https://res.cloudinary.com/oilisvfi/image/upload/v1786000074/logo_final_frchld.jpg"
              alt="School Emblem"
              style={{
                width: "72px",
                height: "72px",
                objectFit: "contain",
                border: "2px solid #d9ae45",
                borderRadius: "50%",
                padding: "2px",
                flexShrink: 0,
              }}
            />
            <div style={{ flex: 1 }}>
              <h1
                style={{
                  fontSize: "23px",
                  fontWeight: 900,
                  margin: 0,
                  color: "#0f3661",
                  letterSpacing: "0.5px",
                  textTransform: "uppercase",
                }}
              >
                ST. JOHN&apos;S ENGLISH SCHOOL
              </h1>
            </div>
          </div>

          {/* Statement of Earnings & Month Row */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "16px",
            }}
          >
            <div>
              <span
                style={{
                  fontSize: "15px",
                  fontWeight: 900,
                  textTransform: "uppercase",
                  color: "#0f3661",
                  letterSpacing: "0.8px",
                  borderBottom: "3px solid #f59e0b",
                  paddingBottom: "3px",
                }}
              >
                SALARY SLIP & STATEMENT OF EARNINGS
              </span>
            </div>
            <div style={{ textAlign: "right", fontSize: "13px" }}>
              <span style={{ color: "#64748b" }}>Month & Year:</span>{" "}
              <span style={{ color: "#0f3661", fontWeight: 800, fontSize: "14px" }}>
                {slipMonth} {slipYear}
              </span>
            </div>
          </div>

          {/* Employee Details Card */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "8px 24px",
              background: "#f8fafc",
              padding: "12px 18px",
              borderRadius: "8px",
              border: "1px solid #e2e8f0",
              fontSize: "12px",
              marginBottom: "16px",
            }}
          >
            <div>
              <span style={{ color: "#64748b" }}>Employee Name:</span>{" "}
              <b style={{ color: "#0f3661", fontSize: "13px" }}>{empName}</b>
            </div>
            <div>
              <span style={{ color: "#64748b" }}>Employee ID:</span>{" "}
              <b style={{ color: "#0f3661" }}>{empCode}</b>
            </div>

            <div>
              <span style={{ color: "#64748b" }}>Designation:</span>{" "}
              <b>{designation}</b>
            </div>
            <div>
              <span style={{ color: "#64748b" }}>Department:</span>{" "}
              <b>{department}</b>
            </div>

            <div>
              <span style={{ color: "#64748b" }}>Joining Date:</span>{" "}
              <b>{joiningDate}</b>
            </div>
            <div>
              <span style={{ color: "#64748b" }}>Employment Status:</span>{" "}
              <span
                style={{
                  display: "inline-block",
                  padding: "1px 8px",
                  borderRadius: "10px",
                  fontSize: "11px",
                  fontWeight: 700,
                  background: isProbationary ? "#fef3c7" : "#dcfce7",
                  color: isProbationary ? "#92400e" : "#166534",
                  border: `1px solid ${isProbationary ? "#fde68a" : "#bbf7d0"}`,
                }}
              >
                {employmentStatus}
              </span>
            </div>

            <div>
              <span style={{ color: "#64748b" }}>Payment Mode:</span>{" "}
              <b>{paymentMode}</b>
            </div>
            <div>
              <span style={{ color: "#64748b" }}>Disbursement Date:</span>{" "}
              <b>{disbursementDate}</b>
            </div>
          </div>

          {/* Earnings & Deductions 2-Column Grid */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "14px",
              marginBottom: "16px",
            }}
          >
            {/* Earnings Column */}
            <div
              style={{
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  background: "#0f3661",
                  color: "#fff",
                  padding: "8px 14px",
                  fontWeight: 800,
                  fontSize: "12px",
                  textTransform: "uppercase",
                  letterSpacing: "0.5px",
                }}
              >
                Earnings
              </div>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "12px",
                }}
              >
                <tbody>
                  <tr style={{ borderBottom: "1px solid #f1f5f9" }}>
                    <td style={{ padding: "6px 14px", color: "#475569" }}>Basic Salary</td>
                    <td style={{ padding: "6px 14px", textAlign: "right", fontWeight: 600 }}>
                      ₹{basic.toLocaleString("en-IN")}
                    </td>
                  </tr>
                  <tr style={{ borderBottom: "1px solid #f1f5f9" }}>
                    <td style={{ padding: "6px 14px", color: "#475569" }}>House Rent (HRA)</td>
                    <td style={{ padding: "6px 14px", textAlign: "right", fontWeight: 600 }}>
                      ₹{hra.toLocaleString("en-IN")}
                    </td>
                  </tr>
                  <tr style={{ borderBottom: "1px solid #f1f5f9" }}>
                    <td style={{ padding: "6px 14px", color: "#475569" }}>Dearness Allowance (DA)</td>
                    <td style={{ padding: "6px 14px", textAlign: "right", fontWeight: 600 }}>
                      ₹{da.toLocaleString("en-IN")}
                    </td>
                  </tr>
                  <tr style={{ borderBottom: "1px solid #f1f5f9" }}>
                    <td style={{ padding: "6px 14px", color: "#475569" }}>Other Allowances</td>
                    <td style={{ padding: "6px 14px", textAlign: "right", fontWeight: 600 }}>
                      ₹{otherAllow.toLocaleString("en-IN")}
                    </td>
                  </tr>
                  <tr
                    style={{
                      background: "#f8fafc",
                      fontWeight: 800,
                      borderTop: "1px solid #e2e8f0",
                    }}
                  >
                    <td style={{ padding: "8px 14px", color: "#0f3661" }}>Gross Earnings</td>
                    <td
                      style={{
                        padding: "8px 14px",
                        textAlign: "right",
                        color: "#0f3661",
                        fontSize: "13px",
                      }}
                    >
                      ₹{gross.toLocaleString("en-IN")}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Deductions Column */}
            <div
              style={{
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  background: "#dc2626",
                  color: "#fff",
                  padding: "8px 14px",
                  fontWeight: 800,
                  fontSize: "12px",
                  textTransform: "uppercase",
                  letterSpacing: "0.5px",
                }}
              >
                Deductions
              </div>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "12px",
                }}
              >
                <tbody>
                  <tr style={{ borderBottom: "1px solid #f1f5f9" }}>
                    <td style={{ padding: "6px 14px", color: lwpDeduction > 0 ? "#b91c1c" : "#475569" }}>
                      Leave Without Pay (LWP)
                      {lwpDays > 0 && (
                        <span style={{ fontSize: "10px", color: "#b91c1c", marginLeft: "4px" }}>
                          ({lwpDays}d)
                        </span>
                      )}
                    </td>
                    <td
                      style={{
                        padding: "6px 14px",
                        textAlign: "right",
                        fontWeight: 600,
                        color: lwpDeduction > 0 ? "#b91c1c" : "inherit",
                      }}
                    >
                      ₹{lwpDeduction.toLocaleString("en-IN")}
                    </td>
                  </tr>
                  <tr style={{ borderBottom: "1px solid #f1f5f9" }}>
                    <td style={{ padding: "6px 14px", color: "#475569" }}>Other Deductions</td>
                    <td style={{ padding: "6px 14px", textAlign: "right", fontWeight: 600 }}>
                      ₹{otherDed.toLocaleString("en-IN")}
                    </td>
                  </tr>
                  <tr
                    style={{
                      background: "#fef2f2",
                      fontWeight: 800,
                      borderTop: "1px solid #e2e8f0",
                    }}
                  >
                    <td style={{ padding: "8px 14px", color: "#dc2626" }}>Total Deductions</td>
                    <td
                      style={{
                        padding: "8px 14px",
                        textAlign: "right",
                        color: "#dc2626",
                        fontSize: "13px",
                      }}
                    >
                      ₹{totalDed.toLocaleString("en-IN")}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Net Salary Highlight Banner */}
          <div
            style={{
              background: "linear-gradient(135deg, #0f3661 0%, #1e4b85 100%)",
              color: "#fff",
              padding: "14px 22px",
              borderRadius: "8px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "16px",
            }}
          >
            <div>
              <div
                style={{
                  fontSize: "12px",
                  color: "#cbd5e1",
                  textTransform: "uppercase",
                  letterSpacing: "0.8px",
                  fontWeight: 700,
                }}
              >
                NET TAKE-HOME SALARY
              </div>
              <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>
                Status: <span style={{ color: "#86efac", fontWeight: 700 }}>{status}</span>
              </div>
            </div>
            <div style={{ fontSize: "25px", fontWeight: 900, color: "#4ade80" }}>
              ₹{netSalary.toLocaleString("en-IN")}
            </div>
          </div>

          {/* DEDICATED LEAVE SUMMARY SECTION (Requirements 1, 5, 6) */}
          <div
            style={{
              border: "1px solid #e2e8f0",
              borderRadius: "8px",
              overflow: "hidden",
              marginBottom: "24px",
              background: "#fafafa",
            }}
          >
            <div
              style={{
                background: "#f1f5f9",
                borderBottom: "1px solid #e2e8f0",
                padding: "8px 16px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ fontSize: "12px", fontWeight: 800, color: "#0f3661", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                Leave Summary (Session: {leaveSummary?.sessionName || "1 April to 31 March"})
              </div>
              <div style={{ fontSize: "11px", color: "#64748b" }}>
                PL Rule: Max 2 PL / Month
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(5, 1fr)",
                gap: "1px",
                background: "#e2e8f0",
              }}
            >
              <div style={{ background: "#fff", padding: "8px 12px", textAlign: "center" }}>
                <div style={{ fontSize: "10px", color: "#64748b", fontWeight: 600 }}>PL Opening</div>
                <div style={{ fontSize: "14px", fontWeight: 800, color: "#0f3661", marginTop: "2px" }}>
                  {leaveSummary?.plOpeningBalance || 0}
                </div>
              </div>

              <div style={{ background: "#fff", padding: "8px 12px", textAlign: "center" }}>
                <div style={{ fontSize: "10px", color: "#64748b", fontWeight: 600 }}>PL Credited</div>
                <div style={{ fontSize: "14px", fontWeight: 800, color: "#0f3661", marginTop: "2px" }}>
                  {leaveSummary?.plCreditedThisSession || 0}
                </div>
              </div>

              <div style={{ background: "#fff", padding: "8px 12px", textAlign: "center" }}>
                <div style={{ fontSize: "10px", color: "#64748b", fontWeight: 600 }}>PL Taken (Month)</div>
                <div style={{ fontSize: "14px", fontWeight: 800, color: "#0f3661", marginTop: "2px" }}>
                  {leaveSummary?.plTakenThisMonth || 0}
                </div>
              </div>

              <div style={{ background: "#fff", padding: "8px 12px", textAlign: "center" }}>
                <div style={{ fontSize: "10px", color: "#64748b", fontWeight: 600 }}>PL Taken (Session)</div>
                <div style={{ fontSize: "14px", fontWeight: 800, color: "#0f3661", marginTop: "2px" }}>
                  {leaveSummary?.plTakenThisSession || 0}
                </div>
              </div>

              <div style={{ background: "#eff6ff", padding: "8px 12px", textAlign: "center" }}>
                <div style={{ fontSize: "10px", color: "#1d4ed8", fontWeight: 700 }}>PL Balance</div>
                <div style={{ fontSize: "15px", fontWeight: 900, color: "#1e40af", marginTop: "2px" }}>
                  {leaveSummary?.plBalance || 0}
                </div>
              </div>
            </div>

            {/* Sub-row for Approved, Rejected, LWP Days & LWP Deduction */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, 1fr)",
                gap: "1px",
                background: "#e2e8f0",
                borderTop: "1px solid #e2e8f0",
              }}
            >
              <div style={{ background: "#fff", padding: "6px 12px", textAlign: "center" }}>
                <div style={{ fontSize: "10px", color: "#64748b" }}>Approved Leave Days</div>
                <div style={{ fontSize: "13px", fontWeight: 700, color: "#166534", marginTop: "1px" }}>
                  {leaveSummary?.approvedLeaveDaysThisMonth || 0} Days
                </div>
              </div>

              <div style={{ background: "#fff", padding: "6px 12px", textAlign: "center" }}>
                <div style={{ fontSize: "10px", color: "#64748b" }}>Rejected Leave Days</div>
                <div style={{ fontSize: "13px", fontWeight: 700, color: "#dc2626", marginTop: "1px" }}>
                  {leaveSummary?.rejectedLeaveDaysThisMonth || 0} Days
                </div>
              </div>

              <div style={{ background: "#fff", padding: "6px 12px", textAlign: "center" }}>
                <div style={{ fontSize: "10px", color: "#64748b" }}>Leave Without Pay (LWP)</div>
                <div style={{ fontSize: "13px", fontWeight: 700, color: lwpDays > 0 ? "#dc2626" : "#475569", marginTop: "1px" }}>
                  {lwpDays} Day{lwpDays === 1 ? "" : "s"}
                </div>
              </div>

              <div style={{ background: "#fef2f2", padding: "6px 12px", textAlign: "center" }}>
                <div style={{ fontSize: "10px", color: "#991b1b", fontWeight: 600 }}>LWP Salary Deduction</div>
                <div style={{ fontSize: "13px", fontWeight: 800, color: "#dc2626", marginTop: "1px" }}>
                  ₹{lwpDeduction.toLocaleString("en-IN")}
                </div>
              </div>
            </div>
          </div>

          {/* Authorised Signatures */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              paddingTop: "24px",
            }}
          >
            <div style={{ textAlign: "center", width: "170px" }}>
              <div
                style={{
                  borderTop: "1px solid #94a3b8",
                  paddingTop: "6px",
                  fontSize: "11px",
                  fontWeight: 700,
                  color: "#475569",
                }}
              >
                Employee Signature
              </div>
            </div>

            <div style={{ textAlign: "center", width: "200px" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "flex-end",
                  height: "46px",
                  marginBottom: "4px",
                }}
              >
                <AuthorisedSignatureSvg
                  color="#0f3661"
                  strokeWidth={15}
                  style={{ maxWidth: "120px", maxHeight: "44px" }}
                />
              </div>
              <div
                style={{
                  borderTop: "1px solid #94a3b8",
                  paddingTop: "6px",
                  fontSize: "11px",
                  fontWeight: 700,
                  color: "#0f3661",
                }}
              >
                Principal / Authorised Signatory
              </div>
              <div style={{ fontSize: "10px", color: "#64748b", marginTop: "1px" }}>
                St. John&apos;s English School
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
