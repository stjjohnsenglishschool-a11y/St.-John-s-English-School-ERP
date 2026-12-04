import React from "react";
import { createRoot } from "react-dom/client";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import OfferLetterDocument from "../components/OfferLetterDocument";

export function buildOfferLetterFileName(data: Record<string, unknown>): string {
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
  return `Offer_Letter_${candidateName.replace(/\s+/g, "_")}_${offerMonth}_${offerYear}.pdf`;
}

/**
 * Captures each structured `.offer-pdf-page` section independently onto its own A4 page
 * with crisp margins and zero duplicated or clipped lines across page breaks.
 */
export async function generateElementMultiPagePdfBlob(element: HTMLElement): Promise<Blob> {
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 8;
  const marginY = 8;
  const usableW = pageWidth - marginX * 2;
  const usableH = pageHeight - marginY * 2;

  const pageNodes = Array.from(element.querySelectorAll<HTMLElement>(".offer-pdf-page"));
  const targets = pageNodes.length > 0 ? pageNodes : [element];

  for (let i = 0; i < targets.length; i++) {
    const node = targets[i];
    const canvas = await html2canvas(node, {
      scale: 2,
      useCORS: true,
      backgroundColor: "#ffffff",
      windowWidth: node.scrollWidth || 794,
    });
    const imgData = canvas.toDataURL("image/png");

    let drawW = usableW;
    let drawH = (canvas.height * drawW) / canvas.width;
    if (drawH > usableH) {
      drawH = usableH;
      drawW = (canvas.width * drawH) / canvas.height;
    }
    const offsetX = marginX + (usableW - drawW) / 2;

    if (i > 0) pdf.addPage();
    pdf.addImage(imgData, "PNG", offsetX, marginY, drawW, drawH, undefined, "FAST");
  }

  return pdf.output("blob");
}

/**
 * Renders OfferLetterDocument off-screen and generates its multi-page A4 PDF Blob
 * so Offer Letters can be auto-uploaded to Supabase Storage directly on save.
 */
export async function renderOfferLetterPdfBlob(
  data: Record<string, unknown>
): Promise<{ blob: Blob; fileName: string }> {
  const container = document.createElement("div");
  container.style.position = "fixed";
  container.style.left = "-12000px";
  container.style.top = "0";
  container.style.width = "794px";
  container.style.background = "#ffffff";
  container.style.zIndex = "-1";
  document.body.appendChild(container);

  const root = createRoot(container);
  try {
    root.render(React.createElement(OfferLetterDocument, { data }));
    await new Promise((resolve) => setTimeout(resolve, 120));
    const blob = await generateElementMultiPagePdfBlob(container);
    return { blob, fileName: buildOfferLetterFileName(data) };
  } finally {
    root.unmount();
    if (container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }
}
