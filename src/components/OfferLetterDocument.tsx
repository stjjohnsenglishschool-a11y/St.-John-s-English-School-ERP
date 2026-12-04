import React from "react";
import { AuthorisedSignatureSvg } from "../lib/signatureData";

interface OfferLetterDocumentProps {
  data: Record<string, unknown>;
}

const ANNEXURE_C_DOCS = [
  "Educational certificates with mark sheets (10th, 12th, Graduation, Post-Graduation, Course Certifications)",
  "Latest salary slip from previous employer and salary certificate",
  "Relieving letter from previous employer",
  "Experience certificates from all previous employers",
  "Updated resume / curriculum vitae",
  "Valid Passport and Work Permit (for foreign citizens only)",
  "Proof of Date of Birth (Birth Certificate / 10th Marksheet)",
  "Proof of current residential address (Aadhaar Card / Utility Bill / Rent Agreement)",
  "Copy of PAN Card",
  "Copy of Aadhaar Card",
  "2 recent passport-size photographs",
  "Bank account details for salary disbursement",
];

function resolveOfferMonthYear(data: Record<string, unknown>): { month: string; year: string } {
  const explicitMonth = String(data.offer_month || "").trim();
  const explicitYear = String(data.offer_year || "").trim();
  if (explicitMonth && explicitYear) {
    return { month: explicitMonth, year: explicitYear };
  }
  const dateStr = String(data.offer_date || data.joining_date || "").trim();
  const dt = dateStr ? new Date(`${dateStr.slice(0, 10)}T00:00:00`) : new Date();
  const validDt = isNaN(dt.getTime()) ? new Date() : dt;
  return {
    month: explicitMonth || validDt.toLocaleString("en-US", { month: "long" }),
    year: explicitYear || String(validDt.getFullYear()),
  };
}

function resolvePrincipalSignatory(rawIssuedBy: unknown): string {
  const val = String(rawIssuedBy || "").trim();
  if (!val || /cordinator|coordinator|\btic\b/i.test(val)) {
    return "Principal";
  }
  return val;
}

const PageContinuationHeader = ({ subtitle }: { subtitle: string }) => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      borderBottom: "2px solid #ea580c",
      paddingBottom: "8px",
      marginBottom: "18px",
      fontFamily: "system-ui, -apple-system, sans-serif",
    }}
  >
    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
      <span style={{ fontSize: "13px", fontWeight: 900, color: "#ea580c", letterSpacing: "0.5px" }}>
        ST. JOHN&apos;S ENGLISH SCHOOL
      </span>
      <span style={{ fontSize: "11px", color: "#64748b" }}>· Dankuni</span>
    </div>
    <span style={{ fontSize: "11px", fontWeight: 700, color: "#334155" }}>{subtitle}</span>
  </div>
);

export default function OfferLetterDocument({ data }: OfferLetterDocumentProps) {
  const offerType = String(data.offer_type || "Offer").trim();
  const employeeName = String(data.candidate_name || data.employee_name || "Candidate Name").trim();
  const address = String(data.address || "Dankuni, Hooghly, West Bengal").trim();
  const designation = String(data.designation || "Teacher").trim();
  const joiningDate = String(data.joining_date || "As mutually agreed").trim();
  const reportingTo = String(data.reporting_to || "MANDABI GANGULY (PRINCIPAL)").trim();
  const issuedBy = resolvePrincipalSignatory(data.issued_by);

  const monthlySalary = Math.max(0, Number(data.basic_salary || 0));
  const yearlySalary = Math.max(
    0,
    Number(
      data.yearly_amount !== undefined && data.yearly_amount !== null && data.yearly_amount !== ""
        ? data.yearly_amount
        : monthlySalary * 12
    )
  );
  const { month, year } = resolveOfferMonthYear(data);

  const pageBoxStyle: React.CSSProperties = {
    padding: "30px 42px",
    fontFamily: "Georgia, 'Times New Roman', serif",
    color: "#1e293b",
    lineHeight: 1.55,
    fontSize: "12.5px",
    background: "#ffffff",
    pageBreakAfter: "always",
    breakAfter: "page",
  };

  const sectionHeadingStyle: React.CSSProperties = {
    fontSize: "13.5px",
    fontWeight: 800,
    color: "#09233f",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
    borderBottom: "1.5px solid #ea580c",
    paddingBottom: "4px",
    marginTop: "14px",
    marginBottom: "10px",
  };

  return (
    <div className="offer-pdf-doc" style={{ background: "#e2e8f0", display: "grid", gap: "16px" }}>
      {/* PAGE 1: Header + Main Offer Clauses + Annexure A */}
      <div className="offer-pdf-page" style={pageBoxStyle}>
        <div
          style={{
            textAlign: "right",
            fontFamily: "system-ui, -apple-system, sans-serif",
            fontSize: "12px",
            fontWeight: 700,
            color: "#475569",
            marginBottom: "6px",
          }}
        >
          Employment <span style={{ color: "#ea580c" }}>{offerType}</span> letter
        </div>

        <div
          style={{
            textAlign: "center",
            fontFamily: "system-ui, -apple-system, sans-serif",
            marginBottom: "16px",
          }}
        >
          <img
            src="https://res.cloudinary.com/oilisvfi/image/upload/v1786000074/logo_final_frchld.jpg"
            alt="St. John's English School Crest"
            crossOrigin="anonymous"
            style={{
              width: "70px",
              height: "70px",
              objectFit: "contain",
              margin: "0 auto 4px",
              display: "block",
            }}
          />
          <h1
            style={{
              margin: 0,
              fontSize: "22px",
              fontWeight: 900,
              color: "#ea580c",
              letterSpacing: "1px",
            }}
          >
            ST. JOHN&apos;S ENGLISH SCHOOL
          </h1>
          <div
            style={{
              fontSize: "10.5px",
              fontWeight: 700,
              color: "#334155",
              letterSpacing: "3px",
              marginTop: "3px",
              textTransform: "uppercase",
            }}
          >
            CREATE THE BEST FEATURE FOR YOUR CHILD
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "38% 62%",
              height: "4px",
              marginTop: "10px",
              borderRadius: "3px",
              overflow: "hidden",
            }}
          >
            <div style={{ background: "#ea580c" }} />
            <div style={{ background: "#334155" }} />
          </div>
        </div>

        <div style={{ marginBottom: "12px" }}>
          <div style={{ fontWeight: 700, color: "#0f172a", marginBottom: "6px" }}>
            {month}, {year}
          </div>
          <div style={{ fontWeight: 800, color: "#0f172a", textTransform: "uppercase" }}>
            {employeeName}
          </div>
          <div style={{ whiteSpace: "pre-line", color: "#334155" }}>{address}</div>
        </div>

        <p style={{ margin: "10px 0", fontWeight: 700 }}>Dear Mr./Ms. {employeeName},</p>

        <p style={{ margin: "0 0 8px" }}>
          We are pleased to offer you the position of <b>{designation}</b> with{" "}
          <b>ST. JOHN&apos;S ENGLISH SCHOOL</b>. This offer of employment is for a regular,
          full-time position based in <b>DANKUNI</b>. You will be reporting to{" "}
          <b>{reportingTo}</b> OF ST. JOHN&apos;S ENGLISH SCHOOL.
        </p>

        <p style={{ margin: "0 0 12px" }}>
          Please note that the terms of employment detailed in this document and its annexures
          are strictly confidential. These contents must not be disclosed to any third party
          without prior written approval from ST. JOHN&apos;S ENGLISH SCHOOL.
        </p>

        <div style={{ display: "grid", gap: "8px" }}>
          <div>
            <b>1. Compensation</b>
            <p style={{ margin: "3px 0 0" }}>
              Your annual Cost to Company (CTC) will be{" "}
              <b>INR {yearlySalary.toLocaleString("en-IN")}</b>. Your annual gross salary will be{" "}
              <b>INR {yearlySalary.toLocaleString("en-IN")}</b>. The detailed break-up of your
              salary is provided in <b>Annexure – A</b> attached herewith.
            </p>
            <p style={{ margin: "4px 0 0" }}>
              During the term of your employment, you will be entitled to the benefits provided
              under applicable Indian employment laws and employee benefits plans adopted by
              ST. JOHN&apos;S ENGLISH SCHOOL. The School reserves the right to modify, amend, or
              terminate any employee benefits at any time with or without prior notice.
            </p>
          </div>

          <div>
            <b>2. Terms and Conditions of Employment</b>
            <p style={{ margin: "3px 0 0" }}>
              Your employment with us will be governed by the specific terms and conditions
              referred to in <b>Annexure – B</b> attached herewith.
            </p>
          </div>

          <div>
            <b>3. Commencement of Employment</b>
            <p style={{ margin: "3px 0 0" }}>
              You are required to commence employment on <b>{joiningDate}</b>. This offer is not
              valid beyond the said date unless extended by the School in writing.
            </p>
          </div>

          <div>
            <b>4. Probation Period</b>
            <p style={{ margin: "3px 0 0" }}>
              You will undergo a probationary evaluation for <b>Six (6) months</b> from the date
              of joining. Upon successful completion, your employment status will be confirmed as a
              full-time, permanent employee. Salary structure is detailed in <b>Annexure – A</b>.
            </p>
          </div>

          <div>
            <b>5. Document Submission Requirements</b>
            <p style={{ margin: "3px 0 0" }}>
              You are required to report on your date of commencement to complete joining
              formalities and submit the documents listed in <b>Annexure – C</b>.
            </p>
          </div>

          <div>
            <b>6. Employment Invention Assignment Agreement</b>
            <p style={{ margin: "3px 0 0" }}>
              You will execute and be bound by the Employment Invention Assignment Agreement
              provided in <b>Annexure – D</b>, which coexists with this Employment Agreement.
            </p>
          </div>
        </div>

        <p style={{ margin: "10px 0 12px" }}>
          We warmly welcome you to <b>ST. JOHN&apos;S ENGLISH SCHOOL</b> and look forward to a
          mutually rewarding and long-term professional association.
        </p>

        <h3 style={sectionHeadingStyle}>ANNEXURE - A: SALARY STRUCTURE</h3>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontFamily: "system-ui, sans-serif",
            fontSize: "12px",
          }}
        >
          <thead>
            <tr style={{ background: "#f8fafc" }}>
              <th style={{ padding: "7px 12px", border: "1px solid #cbd5e1", textAlign: "left" }}>
                Particulars
              </th>
              <th style={{ padding: "7px 12px", border: "1px solid #cbd5e1", textAlign: "right" }}>
                INR (₹)
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={{ padding: "7px 12px", border: "1px solid #cbd5e1" }}>
                Basic Salary Monthly
              </td>
              <td style={{ padding: "7px 12px", border: "1px solid #cbd5e1", textAlign: "right", fontWeight: 700 }}>
                ₹{monthlySalary.toLocaleString("en-IN")}
              </td>
            </tr>
            <tr style={{ background: "#fff7ed" }}>
              <td style={{ padding: "7px 12px", border: "1px solid #cbd5e1", fontWeight: 800 }}>
                TOTAL Per Annum (CTC)
              </td>
              <td style={{ padding: "7px 12px", border: "1px solid #cbd5e1", textAlign: "right", fontWeight: 800, color: "#c2410c" }}>
                ₹{yearlySalary.toLocaleString("en-IN")}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* PAGE 2: Annexure B */}
      <div className="offer-pdf-page" style={pageBoxStyle}>
        <PageContinuationHeader subtitle={`Annexure – B · ${employeeName}`} />
        <h3 style={{ ...sectionHeadingStyle, marginTop: 0 }}>
          ANNEXURE – B: TERMS AND CONDITIONS OF EMPLOYMENT
        </h3>
        <div style={{ display: "grid", gap: "10px" }}>
          <div>
            <b>1. Term of Employment</b>
            <p style={{ margin: "2px 0 0" }}>
              Subject to Clauses 3 and 4 below, the term of your employment with ST. JOHN&apos;S
              ENGLISH SCHOOL is intended to be for an indefinite period, subject to termination
              pursuant to the terms of this Agreement and the requirements of applicable Indian laws.
            </p>
          </div>
          <div>
            <b>2. Outside Activities / Conflicts of Interest</b>
            <p style={{ margin: "2px 0 0" }}>
              This position is for full-time employment with ST. JOHN&apos;S ENGLISH SCHOOL and you
              shall exclusively devote yourself to the business of the School. You shall not take on
              any other work for remuneration (part-time or otherwise), or work in an advisory capacity,
              or be interested directly or indirectly (except as a shareholder or debenture holder) in
              any other trade or business during your term of employment with ST. JOHN&apos;S ENGLISH
              SCHOOL, without prior written permission from ST. JOHN&apos;S ENGLISH SCHOOL. You agree
              not to bring any third-party confidential information to ST. JOHN&apos;S ENGLISH SCHOOL,
              including that of your former employer, and you will be liable to be transferred to any
              other department, unit, or branch under the same management.
            </p>
          </div>
          <div>
            <b>3. Termination</b>
            <p style={{ margin: "2px 0 0" }}>
              <b>(a) Resignation by Employee:</b> Should you desire to leave the services of ST. JOHN&apos;S
              ENGLISH SCHOOL, you shall be required to give 30 (thirty) days&apos; written notice or
              salary in lieu thereof. The School may, at its discretion, relieve you before the expiry
              of the notice period without compensating for the remaining notice period.
            </p>
            <p style={{ margin: "4px 0 0" }}>
              <b>(b) Termination by the School:</b> ST. JOHN&apos;S ENGLISH SCHOOL shall be entitled to
              terminate your employment without cause at any time by providing 15 (fifteen) days&apos;
              written notice or salary in lieu thereof.
            </p>
            <p style={{ margin: "4px 0 0" }}>
              <b>(c) Summary Termination (Misconduct):</b> ST. JOHN&apos;S ENGLISH SCHOOL may terminate
              your employment with immediate effect by written notice, without salary in lieu of notice,
              in the event of misconduct including fraudulent, dishonest, or undisciplined conduct, breach
              of integrity, misappropriation of School property, insubordination, conviction for any
              offence involving moral turpitude, unauthorised absence for more than 5 consecutive working
              days, or conduct prejudicial to the School&apos;s students and guardians.
            </p>
            <p style={{ margin: "4px 0 0" }}>
              <b>(d) Handover on Resignation:</b> Upon acceptance of resignation or termination, you must
              immediately return all School correspondence, documents, equipment, and records without
              retaining any copies.
            </p>
          </div>
          <div>
            <b>4. Holidays and Leave</b>
            <p style={{ margin: "2px 0 0" }}>
              General holidays will be declared at the beginning of each calendar year. You will be
              entitled to Paid Leave as per the School&apos;s Leave Policy. Leave taken without prior
              notice or beyond entitlement will be treated as Leave Without Pay (LWP). Medical Leave
              must be supported by a valid Medical Certificate and Management approval.
            </p>
          </div>
          <div>
            <b>5. Disclosure of Information</b>
            <p style={{ margin: "2px 0 0" }}>
              You are required to disclose all material information affecting your employment. Any
              suppression of material facts entitles the School to terminate employment immediately
              without notice or compensation. Any change in residential address, marital status, or
              qualifications must be notified in writing within three (3) days.
            </p>
          </div>
          <div>
            <b>6. Adherence to School Policy</b>
            <p style={{ margin: "2px 0 0" }}>
              You agree to conform to and comply with ST. JOHN&apos;S ENGLISH SCHOOL&apos;s policies,
              rules, regulations, and official directions issued from time to time.
            </p>
          </div>
          <div>
            <b>7. Non-Solicitation</b>
            <p style={{ margin: "2px 0 0" }}>
              During employment and for One (1) year following termination, you shall not directly or
              indirectly solicit or entice any employee or guardian/parent of ST. JOHN&apos;S ENGLISH
              SCHOOL toward any competing entity.
            </p>
          </div>
          <div>
            <b>8. Dispute Resolution / Arbitration</b>
            <p style={{ margin: "2px 0 0" }}>
              Any dispute shall first be resolved through mutual discussion; if unresolved, it shall be
              referred to a sole Arbitrator under the Arbitration and Conciliation Act, 1996, with the
              seat of arbitration at Kolkata, West Bengal, conducted in English.
            </p>
          </div>
        </div>
      </div>

      {/* PAGE 3: Annexure C + Annexure D */}
      <div className="offer-pdf-page" style={pageBoxStyle}>
        <PageContinuationHeader subtitle={`Annexures C & D · ${employeeName}`} />
        <h3 style={{ ...sectionHeadingStyle, marginTop: 0 }}>
          ANNEXURE – C: DOCUMENT SUBMISSION CHECKLIST
        </h3>
        <p style={{ margin: "0 0 8px" }}>
          Please carry all original documents for verification and submit photocopies at the time of
          joining:
        </p>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontFamily: "system-ui, sans-serif",
            fontSize: "11.5px",
            marginBottom: "22px",
          }}
        >
          <thead>
            <tr style={{ background: "#f8fafc" }}>
              <th style={{ padding: "5px 9px", border: "1px solid #cbd5e1", width: "54px", textAlign: "center" }}>
                Sr. No.
              </th>
              <th style={{ padding: "5px 9px", border: "1px solid #cbd5e1", textAlign: "left" }}>
                Document Required
              </th>
              <th style={{ padding: "5px 9px", border: "1px solid #cbd5e1", width: "80px", textAlign: "center" }}>
                Submitted
              </th>
            </tr>
          </thead>
          <tbody>
            {ANNEXURE_C_DOCS.map((docLabel, idx) => (
              <tr key={idx}>
                <td style={{ padding: "4.5px 9px", border: "1px solid #cbd5e1", textAlign: "center" }}>
                  {idx + 1}.
                </td>
                <td style={{ padding: "4.5px 9px", border: "1px solid #cbd5e1" }}>{docLabel}</td>
                <td style={{ padding: "4.5px 9px", border: "1px solid #cbd5e1", textAlign: "center", fontSize: "13px" }}>
                  ☐
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <h3 style={sectionHeadingStyle}>
          ANNEXURE – D: EMPLOYMENT INVENTION ASSIGNMENT AGREEMENT
        </h3>
        <p style={{ margin: "0 0 8px" }}>
          This Employment Invention Assignment Agreement (&quot;Agreement&quot;) is entered into between{" "}
          <b>ST. JOHN&apos;S ENGLISH SCHOOL</b> (the &quot;School&quot;) and <b>{employeeName}</b> (the
          &quot;Employee&quot;).
        </p>
        <div style={{ display: "grid", gap: "7px" }}>
          <div>
            <b>1. Assignment of Inventions:</b> The Employee agrees to assign all rights, title, and
            interest in any Inventions developed solely or jointly during work hours, using School
            resources, or relating to School operations.
          </div>
          <div>
            <b>2. Confidentiality:</b> The Employee agrees to hold in strict confidence all confidential
            or proprietary information of the School during employment and for Two (2) years following
            termination.
          </div>
          <div>
            <b>3. Prior Inventions:</b> Unless attached in Schedule 1, the Employee represents there are
            no prior inventions excluded from this Agreement.
          </div>
          <div>
            <b>4. Cooperation:</b> The Employee agrees to cooperate with the School both during and after
            employment in maintaining intellectual property rights assigned hereunder.
          </div>
        </div>
      </div>

      {/* PAGE 4: Acknowledgement & Signatures */}
      <div
        className="offer-pdf-page"
        style={{
          ...pageBoxStyle,
          pageBreakAfter: "auto",
          breakAfter: "auto",
        }}
      >
        <PageContinuationHeader subtitle={`Acknowledgement · ${employeeName}`} />
        <h3 style={{ ...sectionHeadingStyle, marginTop: 0 }}>
          ACKNOWLEDGEMENT OF OFFER LETTER — DECLARATION BY EMPLOYEE
        </h3>
        <p style={{ margin: "0 0 10px" }}>
          I, <b>{employeeName}</b>, hereby acknowledge and confirm the following:
        </p>
        <ul style={{ margin: "0 0 16px", paddingLeft: "20px", display: "grid", gap: "7px" }}>
          <li>
            I have carefully read, understood, and agree to abide by all the terms and conditions
            contained in this Employment Offer Letter and all its Annexures (A, B, C, and D).
          </li>
          <li>
            I confirm that all information provided by me to ST. JOHN&apos;S ENGLISH SCHOOL during the
            recruitment process is true, accurate, and complete to the best of my knowledge.
          </li>
          <li>
            I understand that any misrepresentation or omission of facts may lead to immediate
            termination of my employment without notice or compensation.
          </li>
          <li>
            I accept the salary, designation, and other terms of employment as stated in this Offer
            Letter and its Annexures.
          </li>
          <li>
            I have not suppressed any information relating to prior employment agreements, legal
            proceedings, or other matters in conflict with this employment.
          </li>
          <li>
            I agree to report on the specified joining date (<b>{joiningDate}</b>) and submit all
            documents listed in Annexure – C.
          </li>
          <li>
            I understand that this Offer Letter constitutes the entire agreement between me and
            ST. JOHN&apos;S ENGLISH SCHOOL and supersedes all prior discussions and representations.
          </li>
          <li>
            I agree to execute the Employment Invention Assignment Agreement as provided in Annexure – D.
          </li>
        </ul>
        <p style={{ margin: "0 0 36px", fontStyle: "italic" }}>
          By signing below, I indicate my acceptance of this offer and agreement to the above terms
          and conditions.
        </p>

        {/* Signatures: Employee Acceptance + Principal */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            marginTop: "40px",
            fontFamily: "system-ui, sans-serif",
            gap: "24px",
          }}
        >
          <div style={{ textAlign: "center", width: "240px" }}>
            <div style={{ height: "48px" }} />
            <div
              style={{
                borderTop: "1.5px solid #334155",
                paddingTop: "6px",
                fontSize: "12px",
                fontWeight: 800,
                color: "#0f172a",
              }}
            >
              Signature: {employeeName}
            </div>
            <div style={{ fontSize: "10.5px", color: "#64748b" }}>Candidate Acceptance</div>
          </div>

          <div style={{ textAlign: "center", width: "240px" }}>
            <div
              style={{
                height: "48px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <AuthorisedSignatureSvg />
            </div>
            <div
              style={{
                borderTop: "1.5px solid #09233f",
                paddingTop: "6px",
                fontSize: "12px",
                fontWeight: 800,
                color: "#09233f",
              }}
            >
              Signature: {issuedBy}
            </div>
            <div style={{ fontSize: "10.5px", color: "#64748b" }}>
              Principal · ST. JOHN&apos;S ENGLISH SCHOOL
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
