import React, { useState, useEffect, useMemo } from "react";
import {
  X,
  CreditCard,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import { DEFAULT_INCOME_HEADS, fetchCollectionData } from "../lib/supabase";
import { getCurrentAcademicYear } from "../lib/academicYear";

import { ACADEMIC_MONTHS, FeeExtraItem, STANDARD_CLASSES } from "./fee-collection/constants";
import { generateReceiptNumber, calculateFine } from "./fee-collection/utils";
import { StudentSelectionSection } from "./fee-collection/StudentSelectionSection";
import { DueMonthTrackerSection } from "./fee-collection/DueMonthTrackerSection";
import { FeeDetailsSection, MergedIncomeHeadOption } from "./fee-collection/FeeDetailsSection";
import { AdditionalChargesSection } from "./fee-collection/AdditionalChargesSection";
import { PreviousDueSection, PreviousDueRecord } from "./fee-collection/PreviousDueSection";
import { LateFineSection } from "./fee-collection/LateFineSection";
import { FineWaiverSection } from "./fee-collection/FineWaiverSection";
import { PaymentSummarySection } from "./fee-collection/PaymentSummarySection";
import { PaymentModeSection } from "./fee-collection/PaymentModeSection";

export interface FeeCollectionModalProps {
  isOpen: boolean;
  mode: "create" | "edit" | "view";
  initialData?: Record<string, any>;
  onClose: () => void;
  onSave: (data: Record<string, any>) => Promise<void>;
  setToast?: (toast: { type: "success" | "error" | "info"; message: string }) => void;
}

function getCleanNotes(data?: Record<string, any>): string {
  if (!data) return "";
  if (typeof data.notes === "string") return data.notes;
  const r = String(data.remarks || "").trim();
  if (!r) return "";
  if (r.startsWith("{")) {
    try {
      const parsed = JSON.parse(r);
      return typeof parsed.notes === "string" ? parsed.notes : "";
    } catch {
      return "";
    }
  }
  return r;
}

export default function FeeCollectionModal({
  isOpen,
  mode,
  initialData,
  onClose,
  onSave,
  setToast,
}: FeeCollectionModalProps) {
  // Unified Scope & Form State
  const [receiptScope, setReceiptScope] = useState<"student" | "general">("student");
  const [receivedFrom, setReceivedFrom] = useState<string>("");
  const [incomeCategory, setIncomeCategory] = useState<string>("Fee Income");

  const [className, setClassName] = useState<string>("");
  const [studentId, setStudentId] = useState<string>("");
  const [studentName, setStudentName] = useState<string>("");
  const [admissionNo, setAdmissionNo] = useState<string>("");
  const [academicYear, setAcademicYear] = useState<string>(getCurrentAcademicYear());
  const [dueMonth, setDueMonth] = useState<string>("");
  const [feeType, setFeeType] = useState<string>("Monthly Tuition Fee");
  const [feesAmount, setFeesAmount] = useState<number>(0);
  const [extraItems, setExtraItems] = useState<FeeExtraItem[]>([]);
  const [previousDueAmount, setPreviousDueAmount] = useState<number>(0);
  const [previousDueReason, setPreviousDueReason] = useState<string>("");
  const [selectedPrevReceiptIds, setSelectedPrevReceiptIds] = useState<string[]>([]);
  const [fineAmount, setFineAmount] = useState<number>(0);
  const [fineWaived, setFineWaived] = useState<boolean>(false);
  const [principalApproval, setPrincipalApproval] = useState<string>("");
  const [waiveApprovedByPrincipal, setWaiveApprovedByPrincipal] = useState<boolean>(false);
  const [fineWaiveReason, setFineWaiveReason] = useState<string>("");
  const [approvedBy, setApprovedBy] = useState<string>("Principal");
  const [amountPaid, setAmountPaid] = useState<number>(0);
  const [hasEditedAmountPaid, setHasEditedAmountPaid] = useState<boolean>(false);
  const [paymentDate, setPaymentDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [paymentMode, setPaymentMode] = useState<string>("Cash");
  const [receiptNumber, setReceiptNumber] = useState<string>("");
  const [remarks, setRemarks] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Background Data
  const [allStudents, setAllStudents] = useState<any[]>([]);
  const [allClasses, setAllClasses] = useState<string[]>(STANDARD_CLASSES);
  const [feeStructures, setFeeStructures] = useState<any[]>([]);
  const [feeHistory, setFeeHistory] = useState<any[]>([]);
  const [incomeHeads, setIncomeHeads] = useState<MergedIncomeHeadOption[]>(
    DEFAULT_INCOME_HEADS.map((h) => ({
      head_name: h.head_name,
      head_category: h.head_category,
      default_amount: Number(h.default_amount || 0),
    }))
  );
  const [autoFetchedFromStruct, setAutoFetchedFromStruct] = useState<boolean>(false);

  // Load external tables on mount and whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    async function loadData() {
      try {
        const [students, classes, structures, collections, dbHeads] = await Promise.all([
          fetchCollectionData("student_master"),
          fetchCollectionData("class_master"),
          fetchCollectionData("fees_structure"),
          fetchCollectionData("fees_collection"),
          fetchCollectionData("income_head_master"),
        ]);
        if (!isMounted) return;

        if (Array.isArray(students)) setAllStudents(students);
        if (Array.isArray(structures)) setFeeStructures(structures);
        if (Array.isArray(collections)) setFeeHistory(collections);

        const mergedHeadMap = new Map<string, MergedIncomeHeadOption>();
        DEFAULT_INCOME_HEADS.forEach((h) => {
          const amt =
            h.head_name === "Transfer Certificate Fee"
              ? 500
              : Number(h.default_amount || 0);
          mergedHeadMap.set(h.head_name.toLowerCase(), {
            head_name: h.head_name,
            head_category: h.head_category,
            default_amount: amt,
          });
        });
        if (Array.isArray(dbHeads)) {
          dbHeads.forEach((h: any) => {
            if (!h?.head_name) return;
            mergedHeadMap.set(String(h.head_name).toLowerCase(), {
              head_name: String(h.head_name),
              head_category: String(h.head_category || "Fee Income"),
              default_amount: Number(h.default_amount || 0),
            });
          });
        }
        setIncomeHeads(Array.from(mergedHeadMap.values()));

        if (Array.isArray(classes) && classes.length > 0) {
          const classNames = Array.from(
            new Set([
              ...STANDARD_CLASSES,
              ...classes.map((c) => String(c.class_name || "").trim()).filter(Boolean),
            ])
          );
          setAllClasses(classNames);
        }
      } catch (err) {
        console.error("Error loading fee collection metadata:", err);
      }
    }
    loadData();
    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  // Initialize form when opened or initialData changes
  useEffect(() => {
    if (!isOpen) return;
    const curMonthIdx = new Date().getMonth();
    const academicIdx = curMonthIdx >= 3 ? curMonthIdx - 3 : curMonthIdx + 9;
    const defaultMonth = ACADEMIC_MONTHS[academicIdx] || "September";

    if (initialData && Object.keys(initialData).length > 0) {
      const initScope =
        initialData.receipt_scope === "general" ||
        initialData.admission_no === "INC-COUNTER"
          ? "general"
          : "student";
      setReceiptScope(initScope);
      setReceivedFrom(
        String(
          initialData.received_from ||
            (initScope === "general" ? initialData.student_name || "" : "")
        )
      );
      setIncomeCategory(String(initialData.income_category || "Fee Income"));

      setClassName(initialData.class_name || "");
      setStudentId(initialData.student_id || "");
      setStudentName(initialData.student_name || "");
      setAdmissionNo(initialData.admission_no || "");
      setAcademicYear(initialData.academic_year || getCurrentAcademicYear());
      setDueMonth(initialData.due_month || defaultMonth);
      setFeeType(initialData.fee_type || "Monthly Tuition Fee");
      setFeesAmount(Number(initialData.fees_amount ?? initialData.amount_due ?? 0));
      setExtraItems(Array.isArray(initialData.extra_items) ? initialData.extra_items : []);
      setPreviousDueAmount(Number(initialData.previous_due_amount ?? 0));
      setPreviousDueReason(String(initialData.previous_due_reason || ""));
      setSelectedPrevReceiptIds(
        Array.isArray(initialData.settled_receipt_ids) ? initialData.settled_receipt_ids : []
      );
      setFineAmount(Number(initialData.fine_amount ?? 0));
      setFineWaived(Boolean(initialData.fine_waived));
      const initPrincipalApproval = String(
        initialData.principal_approval ||
          (initialData.waive_approved_by_principal ? initialData.approved_by || "Approved by Principal" : "")
      );
      setPrincipalApproval(initPrincipalApproval);
      setWaiveApprovedByPrincipal(Boolean(initPrincipalApproval.trim().length > 0));
      setFineWaiveReason(initialData.fine_waive_reason || "");
      setApprovedBy(initialData.approved_by || "Principal");
      setAmountPaid(Number(initialData.amount_paid ?? 0));
      setHasEditedAmountPaid(true);
      setPaymentDate(initialData.payment_date || new Date().toISOString().slice(0, 10));
      setPaymentMode(initialData.payment_mode || "Cash");
      setReceiptNumber(initialData.receipt_number || generateReceiptNumber());
      setRemarks(getCleanNotes(initialData));
    } else {
      setReceiptScope("student");
      setReceivedFrom("");
      setIncomeCategory("Fee Income");
      setClassName("UKG");
      setStudentId("");
      setStudentName("");
      setAdmissionNo("");
      setAcademicYear(getCurrentAcademicYear());
      setDueMonth(defaultMonth);
      setFeeType("Monthly Tuition Fee");
      setFeesAmount(1000);
      setExtraItems([]);
      setPreviousDueAmount(0);
      setPreviousDueReason("");
      setSelectedPrevReceiptIds([]);
      setFineAmount(0);
      setFineWaived(false);
      setPrincipalApproval("");
      setWaiveApprovedByPrincipal(false);
      setFineWaiveReason("");
      setApprovedBy("Principal");
      setAmountPaid(1000);
      setHasEditedAmountPaid(false);
      setPaymentDate(new Date().toISOString().slice(0, 10));
      setPaymentMode("Cash");
      setReceiptNumber(generateReceiptNumber());
      setRemarks("");
    }
  }, [isOpen, initialData]);

  // Filter students based on selected Class
  const classStudents = useMemo(() => {
    if (!className) return allStudents;
    const target = className.trim().toUpperCase();
    return allStudents.filter((s) => {
      const sClass = String(s.class_name || "").trim().toUpperCase();
      return sClass === target;
    });
  }, [allStudents, className]);

  // Set of all receipt IDs/numbers already settled/rolled into a subsequent bill
  const alreadySettledReceiptKeys = useMemo(() => {
    const settled = new Set<string>();
    feeHistory.forEach((f) => {
      if (initialData && (f.fee_id === initialData.fee_id || f.receipt_number === initialData.receipt_number)) {
        return;
      }
      if (Array.isArray(f.settled_receipt_ids)) {
        f.settled_receipt_ids.forEach((id: string) => settled.add(String(id)));
      }
    });
    return settled;
  }, [feeHistory, initialData]);

  // Compute student paid months, due months, and unsettled previous carry-forward receipts
  const studentFeeStatus = useMemo(() => {
    if (receiptScope === "general" || (!admissionNo && !studentId)) {
      return {
        paidMonths: new Set<string>(),
        dueMonths: [] as string[],
        unsettledReceipts: [] as PreviousDueRecord[],
      };
    }

    const paid = new Set<string>();
    const unsettledReceipts: PreviousDueRecord[] = [];

    const matches = feeHistory.filter(
      (f) =>
        f.receipt_scope !== "general" &&
        ((admissionNo && f.admission_no === admissionNo) ||
          (studentId && f.student_id === studentId))
    );

    matches.forEach((f) => {
      const recKey = String(f.fee_id || f.receipt_number || "");
      const isCurrentEdit =
        Boolean(initialData) &&
        ((initialData?.fee_id && f.fee_id === initialData.fee_id) ||
          (initialData?.receipt_number && f.receipt_number === initialData.receipt_number));

      if (f.due_month && (f.status === "paid" || Number(f.amount_due || 0) <= 0)) {
        paid.add(f.due_month);
      }

      const bal = Number(f.amount_due ?? f.carry_forward_amount ?? 0);
      if (
        !isCurrentEdit &&
        bal > 0 &&
        !alreadySettledReceiptKeys.has(recKey) &&
        !alreadySettledReceiptKeys.has(String(f.receipt_number || ""))
      ) {
        unsettledReceipts.push({
          id: recKey || `prev_${unsettledReceipts.length}`,
          receiptNumber: String(f.receipt_number || "PREV-BILL"),
          dueMonth: String(f.due_month || ""),
          feeType: String(f.fee_type || "Tuition Fee"),
          paymentDate: String(f.payment_date || ""),
          academicYear: String(f.academic_year || ""),
          balance: bal,
        });
      }
    });

    const dueMonths = ACADEMIC_MONTHS.filter((m) => !paid.has(m));
    return { paidMonths: paid, dueMonths, unsettledReceipts };
  }, [feeHistory, admissionNo, studentId, alreadySettledReceiptKeys, initialData, receiptScope]);

  // Handle Fee / Income Head selection
  const handleFeeTypeChange = (nextType: string) => {
    setFeeType(nextType);
    if (mode !== "create") return;

    const matchedStruct = feeStructures.find(
      (fs) =>
        String(fs.class_name || "").trim().toUpperCase() === className.trim().toUpperCase() &&
        String(fs.fee_type || "").trim().toLowerCase() === nextType.trim().toLowerCase()
    );

    if (matchedStruct && matchedStruct.amount !== undefined && matchedStruct.amount !== null) {
      setFeesAmount(Number(matchedStruct.amount));
      setAutoFetchedFromStruct(true);
      setIncomeCategory("Fee Income");
      return;
    }

    setAutoFetchedFromStruct(false);
    if (nextType === "Transfer Certificate Fee") {
      setFeesAmount(500);
      setIncomeCategory("Fee Income");
      return;
    }
    if (nextType === "Previous Due / Carry Forward") {
      setFeesAmount(0);
      setIncomeCategory("Fee Income");
      return;
    }

    const headMatch = incomeHeads.find(
      (h) => h.head_name.toLowerCase() === nextType.trim().toLowerCase()
    );
    if (headMatch) {
      setIncomeCategory(headMatch.head_category);
      if (headMatch.default_amount > 0) {
        setFeesAmount(headMatch.default_amount);
      }
    }
  };

  // Lookup fee amount from fees_structure whenever class changes in create mode
  useEffect(() => {
    if (mode !== "create" || receiptScope === "general" || !className || !feeType) return;

    const targetClass = className.trim().toUpperCase();
    const targetFeeType = feeType.trim().toLowerCase();

    const matched = feeStructures.find(
      (fs) =>
        String(fs.class_name || "").trim().toUpperCase() === targetClass &&
        String(fs.fee_type || "").trim().toLowerCase() === targetFeeType
    );

    if (matched && matched.amount !== undefined && matched.amount !== null) {
      setFeesAmount(Number(matched.amount));
      setAutoFetchedFromStruct(true);
    }
  }, [className, feeType, feeStructures, mode, receiptScope]);

  // Recalculate fine when payment date or due month changes in create mode (zero fine for General Counter Income or non-monthly one-time receipts unless applied)
  useEffect(() => {
    if (mode === "view" || mode === "edit") return;
    if (receiptScope === "general" || feeType !== "Monthly Tuition Fee") {
      setFineAmount(0);
      return;
    }
    const { fine } = calculateFine(paymentDate, dueMonth, academicYear);
    setFineAmount(fine);
  }, [paymentDate, dueMonth, academicYear, mode, receiptScope, feeType]);

  // Sum of additional items
  const extraChargesTotal = useMemo(
    () =>
      Math.round(
        extraItems.reduce((sum, item) => sum + Number(item.amount || 0), 0) * 100
      ) / 100,
    [extraItems]
  );

  const isFineWaivedAndApproved =
    fineWaived && Boolean(principalApproval && principalApproval.trim().length > 0);
  const effectiveFine = isFineWaivedAndApproved ? 0 : Number(fineAmount || 0);

  const totalPayable =
    Number(feesAmount || 0) +
    extraChargesTotal +
    Number(previousDueAmount || 0) +
    effectiveFine;
  const amountDue = Math.max(0, totalPayable - Number(amountPaid || 0));

  useEffect(() => {
    if (mode === "create" && !hasEditedAmountPaid) {
      setAmountPaid(totalPayable);
    }
  }, [totalPayable, mode, hasEditedAmountPaid]);

  const currentStatus =
    amountDue === 0 && totalPayable > 0
      ? "paid"
      : amountPaid > 0 && amountDue > 0
      ? "partial"
      : "pending";

  const applyUnsettledReceiptsToPreviousDue = (
    receipts: PreviousDueRecord[],
    selectedIds: string[]
  ) => {
    const chosen = receipts.filter((r) => selectedIds.includes(r.id));
    const sum = chosen.reduce((acc, r) => acc + r.balance, 0);
    setPreviousDueAmount(sum);
    if (chosen.length > 0) {
      setPreviousDueReason(
        `Carry-forward from ${chosen.map((c) => `${c.receiptNumber} (${c.dueMonth || c.feeType})`).join(", ")}`
      );
    }
  };

  const handleStudentSelect = (selectedId: string) => {
    setStudentId(selectedId);
    const stu = allStudents.find((s) => s.student_id === selectedId);
    if (stu) {
      setStudentName(stu.full_name || stu.student_name || "");
      setAdmissionNo(stu.admission_no || "");
      if (stu.class_name && stu.class_name !== className) {
        setClassName(stu.class_name);
      }

      const matches = feeHistory.filter(
        (f) =>
          f.receipt_scope !== "general" &&
          ((stu.admission_no && f.admission_no === stu.admission_no) ||
            (selectedId && f.student_id === selectedId))
      );

      const paidMonths = new Set(
        matches
          .filter((f) => f.status === "paid" || Number(f.amount_due || 0) <= 0)
          .map((f) => f.due_month)
          .filter(Boolean)
      );
      const firstUnpaid = ACADEMIC_MONTHS.find((m) => !paidMonths.has(m));
      if (firstUnpaid) {
        setDueMonth(firstUnpaid);
      }

      const pendingRecs: PreviousDueRecord[] = [];
      matches.forEach((f) => {
        const recKey = String(f.fee_id || f.receipt_number || "");
        const bal = Number(f.amount_due ?? f.carry_forward_amount ?? 0);
        if (
          bal > 0 &&
          !alreadySettledReceiptKeys.has(recKey) &&
          !alreadySettledReceiptKeys.has(String(f.receipt_number || ""))
        ) {
          pendingRecs.push({
            id: recKey,
            receiptNumber: String(f.receipt_number || "PREV-BILL"),
            dueMonth: String(f.due_month || ""),
            feeType: String(f.fee_type || "Tuition Fee"),
            paymentDate: String(f.payment_date || ""),
            academicYear: String(f.academic_year || ""),
            balance: bal,
          });
        }
      });

      const allIds = pendingRecs.map((r) => r.id);
      setSelectedPrevReceiptIds(allIds);
      if (pendingRecs.length > 0) {
        applyUnsettledReceiptsToPreviousDue(pendingRecs, allIds);
      } else {
        setPreviousDueAmount(0);
        setPreviousDueReason("");
      }
      setHasEditedAmountPaid(false);
    }
  };

  const handleTogglePrevReceipt = (id: string) => {
    const nextIds = selectedPrevReceiptIds.includes(id)
      ? selectedPrevReceiptIds.filter((x) => x !== id)
      : [...selectedPrevReceiptIds, id];
    setSelectedPrevReceiptIds(nextIds);
    applyUnsettledReceiptsToPreviousDue(studentFeeStatus.unsettledReceipts, nextIds);
  };

  const handleSyncAutoPreviousDues = () => {
    const allIds = studentFeeStatus.unsettledReceipts.map((r) => r.id);
    setSelectedPrevReceiptIds(allIds);
    applyUnsettledReceiptsToPreviousDue(studentFeeStatus.unsettledReceipts, allIds);
  };

  const handleClassChange = (newClass: string) => {
    setClassName(newClass);
    const stu = allStudents.find((s) => s.student_id === studentId);
    if (stu && String(stu.class_name || "").toUpperCase() !== newClass.toUpperCase()) {
      setStudentId("");
      setStudentName("");
      setAdmissionNo("");
      setPreviousDueAmount(0);
      setPreviousDueReason("");
      setSelectedPrevReceiptIds([]);
    }
  };

  const handleScopeChange = (nextScope: "student" | "general") => {
    setReceiptScope(nextScope);
    if (nextScope === "general") {
      setIncomeCategory("Uniform and Educational Materials");
      if (feeType === "Monthly Tuition Fee") {
        setFeeType("Donation / Charity");
        setFeesAmount(0);
      }
      setFineAmount(0);
      setPreviousDueAmount(0);
      setPreviousDueReason("");
      setSelectedPrevReceiptIds([]);
    } else {
      setIncomeCategory("Fee Income");
      setFeeType("Monthly Tuition Fee");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (receiptScope === "student" && !studentName.trim()) {
      setToast?.({ type: "error", message: "Please select or enter a student." });
      return;
    }
    if (receiptScope === "general" && !receivedFrom.trim()) {
      setToast?.({ type: "error", message: "Please enter Payer / Received From name." });
      return;
    }
    if (receiptScope === "student" && !dueMonth) {
      setToast?.({ type: "error", message: "Please select a due month." });
      return;
    }
    if (totalPayable <= 0) {
      setToast?.({
        type: "error",
        message: "Total billable amount must be greater than 0.",
      });
      return;
    }

    const effectiveMonth =
      dueMonth ||
      ACADEMIC_MONTHS[
        new Date(paymentDate).getMonth() >= 3
          ? new Date(paymentDate).getMonth() - 3
          : new Date(paymentDate).getMonth() + 9
      ] ||
      "April";

    setIsSubmitting(true);
    try {
      const payload: Record<string, any> = {
        ...(initialData || {}),
        receipt_scope: receiptScope,
        income_category: incomeCategory,
        received_from: receiptScope === "general" ? receivedFrom.trim() : studentName,
        class_name: receiptScope === "general" ? incomeCategory : className,
        student_id: receiptScope === "general" ? undefined : studentId || initialData?.student_id,
        admission_no: receiptScope === "general" ? "INC-COUNTER" : admissionNo,
        student_name: receiptScope === "general" ? receivedFrom.trim() : studentName,
        academic_year: academicYear,
        due_month: effectiveMonth,
        fee_type: feeType,
        fees_amount: Number(feesAmount),
        extra_items: extraItems,
        extra_charges_total: extraChargesTotal,
        previous_due_amount: Number(previousDueAmount),
        previous_due_reason: previousDueReason,
        settled_receipt_ids: selectedPrevReceiptIds,
        fine_amount: Number(fineAmount),
        fine_waived: Boolean(fineWaived),
        principal_approval: principalApproval,
        waive_approved_by_principal: Boolean(isFineWaivedAndApproved),
        fine_waive_reason: fineWaiveReason,
        approved_by: approvedBy,
        total_payable: totalPayable,
        carry_forward_amount: Number(amountDue),
        amount_due: Number(amountDue),
        amount_paid: Number(amountPaid),
        payment_date: paymentDate,
        payment_mode: paymentMode,
        receipt_number: receiptNumber || generateReceiptNumber(),
        status: currentStatus,
        notes: remarks,
        remarks: remarks,
      };

      await onSave(payload);
      setToast?.({
        type: "success",
        message: `Receipt saved for ${payload.student_name}!`,
      });
      onClose();
    } catch (err: any) {
      console.error("Failed to save fee collection record:", err);
      setToast?.({
        type: "error",
        message: err?.message || "Failed to save fee collection record.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const fineAnalysis = calculateFine(paymentDate, dueMonth, academicYear);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15, 23, 42, 0.7)",
        backdropFilter: "blur(6px)",
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "#ffffff",
          borderRadius: "16px",
          width: "100%",
          maxWidth: "920px",
          maxHeight: "94vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
          border: "1px solid #e2e8f0",
          overflow: "hidden",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 20px",
            background: "linear-gradient(135deg, #0f3661 0%, #1e40af 100%)",
            color: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <CreditCard size={20} style={{ color: "#93c5fd" }} />
            <h2 style={{ margin: 0, fontSize: "17px", fontWeight: 700 }}>
              {mode === "create"
                ? "Collect Student Fees & School Income"
                : mode === "edit"
                ? "Edit Fee / Income Receipt"
                : "View Fee / Income Receipt"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "rgba(255, 255, 255, 0.15)",
              border: "none",
              borderRadius: "8px",
              color: "#ffffff",
              padding: "6px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form
          onSubmit={handleSubmit}
          style={{
            overflowY: "auto",
            padding: "20px",
            display: "flex",
            flexDirection: "column",
            gap: "16px",
            flex: 1,
          }}
        >
          <StudentSelectionSection
            receiptScope={receiptScope}
            setReceiptScope={handleScopeChange}
            receivedFrom={receivedFrom}
            setReceivedFrom={setReceivedFrom}
            incomeCategory={incomeCategory}
            setIncomeCategory={setIncomeCategory}
            className={className}
            allClasses={allClasses}
            allStudents={allStudents}
            handleClassChange={handleClassChange}
            studentId={studentId}
            handleStudentSelect={handleStudentSelect}
            classStudents={classStudents}
            admissionNo={admissionNo}
            setAdmissionNo={setAdmissionNo}
            academicYear={academicYear}
            setAcademicYear={setAcademicYear}
            studentName={studentName}
            studentFeeStatus={studentFeeStatus}
            mode={mode}
          />

          {receiptScope === "student" && (
            <DueMonthTrackerSection
              dueMonth={dueMonth}
              setDueMonth={setDueMonth}
              studentFeeStatus={studentFeeStatus}
              mode={mode}
            />
          )}

          <FeeDetailsSection
            incomeCategory={incomeCategory}
            setIncomeCategory={setIncomeCategory}
            feeType={feeType}
            onFeeTypeChange={handleFeeTypeChange}
            feesAmount={feesAmount}
            setFeesAmount={setFeesAmount}
            setAutoFetchedFromStruct={setAutoFetchedFromStruct}
            paymentDate={paymentDate}
            setPaymentDate={setPaymentDate}
            incomeHeads={incomeHeads}
            mode={mode}
          />
          {autoFetchedFromStruct && mode !== "view" && (
            <div style={{ fontSize: "11px", color: "#0369a1", marginTop: "-10px", paddingLeft: "4px" }}>
              Auto-filled ₹{feesAmount.toLocaleString("en-IN")} from Fee Structure for {className}.
            </div>
          )}

          <AdditionalChargesSection
            extraItems={extraItems}
            setExtraItems={setExtraItems}
            incomeHeads={incomeHeads}
            mode={mode}
          />

          {receiptScope === "student" && (
            <PreviousDueSection
              unsettledPreviousReceipts={studentFeeStatus.unsettledReceipts}
              selectedPrevReceiptIds={selectedPrevReceiptIds}
              onTogglePrevReceipt={handleTogglePrevReceipt}
              previousDueAmount={previousDueAmount}
              setPreviousDueAmount={setPreviousDueAmount}
              previousDueReason={previousDueReason}
              setPreviousDueReason={setPreviousDueReason}
              onSyncAutoPreviousDues={handleSyncAutoPreviousDues}
              carryForwardBalance={amountDue}
              studentName={studentName}
              dueMonthsCount={studentFeeStatus.dueMonths.length}
              mode={mode}
            />
          )}

          {receiptScope === "student" && (
            <>
              <LateFineSection
                fineAmount={fineAmount}
                setFineAmount={setFineAmount}
                fineAnalysisReason={fineAnalysis.reason}
                onResetAutoFine={() => setFineAmount(fineAnalysis.fine)}
                mode={mode}
              />

              <FineWaiverSection
                fineWaived={fineWaived}
                setFineWaived={setFineWaived}
                principalApproval={principalApproval}
                setPrincipalApproval={setPrincipalApproval}
                setWaiveApprovedByPrincipal={setWaiveApprovedByPrincipal}
                fineWaiveReason={fineWaiveReason}
                setFineWaiveReason={setFineWaiveReason}
                approvedBy={approvedBy}
                setApprovedBy={setApprovedBy}
                isFineWaivedAndApproved={isFineWaivedAndApproved}
                mode={mode}
              />
            </>
          )}

          <PaymentSummarySection
            feesAmount={feesAmount}
            extraChargesTotal={extraChargesTotal}
            previousDueAmount={previousDueAmount}
            fineAmount={fineAmount}
            isFineWaivedAndApproved={isFineWaivedAndApproved}
            amountPaid={amountPaid}
            setAmountPaid={(amt) => {
              setHasEditedAmountPaid(true);
              setAmountPaid(amt);
            }}
            amountDue={amountDue}
            totalPayable={totalPayable}
            mode={mode}
          />

          <PaymentModeSection
            paymentMode={paymentMode}
            setPaymentMode={setPaymentMode}
            receiptNumber={receiptNumber}
            setReceiptNumber={setReceiptNumber}
            generateReceiptNumber={generateReceiptNumber}
            remarks={remarks}
            setRemarks={setRemarks}
            mode={mode}
          />

          <div
            style={{
              paddingTop: "12px",
              borderTop: "1px solid #e2e8f0",
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: "10px",
            }}
          >
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: "8px 16px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                color: "#475569",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>

            {mode !== "view" && (
              <button
                type="submit"
                disabled={isSubmitting}
                style={{
                  padding: "8px 20px",
                  borderRadius: "6px",
                  border: "none",
                  background: "linear-gradient(135deg, #0f3661 0%, #1e40af 100%)",
                  color: "#ffffff",
                  fontSize: "13px",
                  fontWeight: 700,
                  cursor: isSubmitting ? "not-allowed" : "pointer",
                  opacity: isSubmitting ? 0.7 : 1,
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  boxShadow: "0 2px 4px rgba(15, 54, 97, 0.2)",
                }}
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" /> Saving...
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} /> Save &amp; Generate Receipt
                  </>
                )}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
