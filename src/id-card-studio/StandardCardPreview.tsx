import React, { RefObject } from 'react'
import { QrCode as QrCodeIcon } from 'lucide-react'
import { Person } from './types'
import { SCHOOL_LOGO, STUDENT_ID_TEMPLATE } from './constants'
import { formatImageUrl, handleImageError } from '../lib/imageUtils'
import { AuthorisedSignatureSvg } from '../lib/signatureData'

type StandardCardPreviewProps = {
  cardRef?: RefObject<HTMLDivElement | null>
  cardType: 'student' | 'employee'
  selected?: Person
  studentName?: string
  className: string
  rollNo?: string
  dateOfBirth?: string
  mobile?: string
  designation: string
  department: string
  visibleStudentPhoto: string
  expiry: string
  qr: string
  openVerificationModal?: () => void
  isCustomSignature: boolean
  visibleSignature: string
}

export const StandardCardPreview: React.FC<StandardCardPreviewProps> = ({
  cardRef,
  cardType,
  selected,
  studentName,
  className,
  rollNo,
  dateOfBirth,
  mobile,
  designation,
  department,
  visibleStudentPhoto,
  expiry,
  qr,
  openVerificationModal,
  isCustomSignature,
  visibleSignature,
}) => {
  const displayName =
    studentName ||
    selected?.fullName ||
    (cardType === 'student' ? 'STUDENT NAME' : 'Person Name')
  const displayCode =
    selected?.code || (cardType === 'student' ? 'ADM-2026-001' : 'EMP-013')
  const displayClass = className || selected?.className || 'CLASS I'
  const displayRoll = rollNo || selected?.rollNo || '1'
  const displayDob = dateOfBirth || selected?.dateOfBirth || '2015-05-14'
  const displayMobile =
    mobile ||
    selected?.mobile ||
    selected?.fatherContact ||
    selected?.motherContact ||
    '9876543210'
  const displaySession = expiry || '2026 - 27'

  if (cardType === 'student') {
    return (
      <div
        className="id-card id-card-portrait id-card-student-template"
        ref={cardRef}
        style={{
          width: '324px',
          height: '524px',
          minHeight: '524px',
          position: 'relative',
          borderRadius: '14px',
          overflow: 'hidden',
          backgroundColor: '#0b2e59',
          boxSizing: 'border-box',
          userSelect: 'none',
        }}
      >
        {/* Official Student ID Card Template Background */}
        <img
          src={STUDENT_ID_TEMPLATE}
          alt="Student Identity Card Template"
          crossOrigin="anonymous"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'fill',
            display: 'block',
            pointerEvents: 'none',
            zIndex: 1,
          }}
        />

        {/* Student Portrait Photo inside Template Frame */}
        <div
          style={{
            position: 'absolute',
            top: '21.6%',
            left: '33.2%',
            width: '33.1%',
            height: '22.2%',
            borderRadius: '13px',
            overflow: 'hidden',
            backgroundColor: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2,
          }}
        >
          {visibleStudentPhoto ? (
            <img
              src={formatImageUrl(visibleStudentPhoto)}
              alt={displayName}
              crossOrigin="anonymous"
              referrerPolicy="no-referrer"
              onError={handleImageError}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                display: 'block',
              }}
            />
          ) : (
            <span
              style={{
                fontWeight: 900,
                fontSize: '20px',
                color: '#1e3a5f',
                letterSpacing: '1px',
              }}
            >
              {displayName
                .split(' ')
                .slice(0, 2)
                .map((part) => part[0] || '')
                .join('') || 'ST'}
            </span>
          )}
        </div>

        {/* Student Full Name & Class Badge right below Photo Frame */}
        <div
          style={{
            position: 'absolute',
            top: '44.0%',
            left: '6%',
            width: '88%',
            height: '4.1%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 3,
          }}
        >
          <div
            style={{
              background: 'linear-gradient(135deg, #071d3b 0%, #143f75 100%)',
              border: '1.5px solid #f0c35a',
              borderRadius: '999px',
              padding: '2px 12px 3px',
              boxShadow: '0 3px 8px rgba(6, 22, 46, 0.35)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              maxWidth: '100%',
            }}
          >
            <span
              style={{
                color: '#ffffff',
                fontFamily: "'Manrope', sans-serif",
                fontWeight: 900,
                fontSize: displayName.length > 22 ? '9.5px' : '11px',
                letterSpacing: '0.4px',
                lineHeight: 1.35,
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
              }}
            >
              {displayName}
            </span>
            <span
              style={{
                background: '#f5c451',
                color: '#071d3b',
                fontFamily: "'Manrope', sans-serif",
                fontWeight: 900,
                fontSize: '8.5px',
                padding: '1px 6px 1.5px',
                borderRadius: '999px',
                lineHeight: 1.3,
                whiteSpace: 'nowrap',
              }}
            >
              {displayClass}
            </span>
          </div>
        </div>

        {/* Admission No. Header Tag at top-right inside the white details box */}
        <div
          style={{
            position: 'absolute',
            top: '48.6%',
            left: '36.2%',
            width: '57.0%',
            height: '2.8%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            zIndex: 3,
          }}
        >
          <span
            style={{
              fontSize: '8.5px',
              fontWeight: 800,
              color: '#1e40af',
              background: '#dbeafe',
              border: '1px solid #bfdbfe',
              borderRadius: '4px',
              padding: '0.5px 6px 1px',
              lineHeight: 1.35,
              letterSpacing: '0.3px',
            }}
          >
            Adm No: {displayCode}
          </span>
        </div>

        {/* Row 1: Roll No. (and Class) */}
        <div
          style={{
            position: 'absolute',
            top: '51.3%',
            left: '36.5%',
            width: '56.5%',
            height: '3.9%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            zIndex: 3,
            paddingBottom: '2px',
          }}
        >
          <span
            style={{
              fontFamily: "'Manrope', sans-serif",
              fontWeight: 900,
              fontSize: '12px',
              color: '#071d3b',
              lineHeight: 1.4,
              whiteSpace: 'nowrap',
            }}
          >
            {displayRoll}
          </span>
          <span
            style={{
              fontFamily: "'Manrope', sans-serif",
              fontWeight: 800,
              fontSize: '9.5px',
              color: '#1e3a8a',
              lineHeight: 1.4,
              whiteSpace: 'nowrap',
            }}
          >
            Class: {displayClass}
          </span>
        </div>

        {/* Row 2: DOB */}
        <div
          style={{
            position: 'absolute',
            top: '57.0%',
            left: '36.5%',
            width: '56.5%',
            height: '3.9%',
            display: 'flex',
            alignItems: 'center',
            zIndex: 3,
            paddingBottom: '2px',
          }}
        >
          <span
            style={{
              fontFamily: "'Manrope', sans-serif",
              fontWeight: 800,
              fontSize: '11.5px',
              color: '#071d3b',
              lineHeight: 1.4,
              whiteSpace: 'nowrap',
            }}
          >
            {displayDob}
          </span>
        </div>

        {/* Row 3: Mobile */}
        <div
          style={{
            position: 'absolute',
            top: '62.7%',
            left: '36.5%',
            width: '56.5%',
            height: '3.9%',
            display: 'flex',
            alignItems: 'center',
            zIndex: 3,
            paddingBottom: '2px',
          }}
        >
          <span
            style={{
              fontFamily: "'Manrope', sans-serif",
              fontWeight: 800,
              fontSize: '11.5px',
              color: '#071d3b',
              lineHeight: 1.4,
              whiteSpace: 'nowrap',
            }}
          >
            {displayMobile}
          </span>
        </div>

        {/* Row 4: Session */}
        <div
          style={{
            position: 'absolute',
            top: '68.4%',
            left: '36.5%',
            width: '56.5%',
            height: '3.9%',
            display: 'flex',
            alignItems: 'center',
            zIndex: 3,
            paddingBottom: '2px',
          }}
        >
          <span
            style={{
              fontFamily: "'Manrope', sans-serif",
              fontWeight: 900,
              fontSize: '11.5px',
              color: '#071d3b',
              lineHeight: 1.4,
              whiteSpace: 'nowrap',
            }}
          >
            {displaySession}
          </span>
        </div>

        {/* QR Code inside Bottom-Left SCAN TO VERIFY Box */}
        <div
          onClick={openVerificationModal}
          title="Click to test / view live digital QR certificate"
          style={{
            position: 'absolute',
            top: '80.2%',
            left: '6.6%',
            width: '17.3%',
            height: '9.8%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#ffffff',
            borderRadius: '4px',
            padding: '2px',
            cursor: openVerificationModal ? 'pointer' : 'default',
            zIndex: 3,
          }}
        >
          {qr ? (
            <img
              src={qr}
              alt="Card Verification QR"
              crossOrigin="anonymous"
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                display: 'block',
              }}
            />
          ) : (
            <QrCodeIcon size={24} color="#09233f" />
          )}
        </div>

        {/* Optional Custom Signature Overlay above AUTHORISED SIGNATORY */}
        {isCustomSignature && visibleSignature && (
          <div
            style={{
              position: 'absolute',
              top: '79.8%',
              right: '6.2%',
              width: '27.5%',
              height: '7.2%',
              backgroundColor: 'rgba(238, 246, 255, 0.94)',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 3,
            }}
          >
            <img
              src={visibleSignature}
              alt="Authorised Signatory"
              crossOrigin="anonymous"
              style={{
                maxWidth: '100%',
                maxHeight: '100%',
                objectFit: 'contain',
                filter: 'contrast(1.2)',
              }}
            />
          </div>
        )}
      </div>
    )
  }

  // Staff / Employee Identity Card
  return (
    <div className="id-card id-card-portrait" ref={cardRef}>
      <header>
        <img src={SCHOOL_LOGO} alt="School Crest" crossOrigin="anonymous" />
        <div>
          <b>ST. JOHN'S ENGLISH SCHOOL</b>
          <span>T.N. Mukherjee Road Dankuni, Hooghly · W.B. 712311</span>
        </div>
      </header>

      <div className="id-type-strip">STAFF IDENTITY CARD</div>

      <div className="id-body-portrait">
        <div className="student-photo-portrait">
          {visibleStudentPhoto ? (
            <img
              src={formatImageUrl(visibleStudentPhoto)}
              alt="Portrait"
              crossOrigin="anonymous"
              referrerPolicy="no-referrer"
              onError={handleImageError}
            />
          ) : (
            <span>
              {displayName
                .split(' ')
                .slice(0, 2)
                .map((part) => part[0])
                .join('')}
            </span>
          )}
        </div>

        <h3
          className="id-name-portrait"
          style={{
            lineHeight: 1.4,
            paddingBottom: '2px',
            overflow: 'visible',
          }}
        >
          {displayName}
        </h3>

        <div className="id-role-tag" style={{ lineHeight: 1.4 }}>
          {designation || 'FACULTY / STAFF'}
        </div>

        <div className="id-details-portrait">
          <dl>
            <dt>Emp Code</dt>
            <dd style={{ lineHeight: 1.45, paddingBottom: '1px', overflow: 'visible' }}>
              {displayCode}
            </dd>
            <dt>Designation</dt>
            <dd style={{ lineHeight: 1.45, paddingBottom: '1px', overflow: 'visible' }}>
              {designation || 'Senior Faculty'}
            </dd>
            <dt>Department</dt>
            <dd style={{ lineHeight: 1.45, paddingBottom: '1px', overflow: 'visible' }}>
              {department || 'Academic Affairs'}
            </dd>
            <dt>Mobile</dt>
            <dd style={{ lineHeight: 1.45, paddingBottom: '1px', overflow: 'visible' }}>
              {displayMobile}
            </dd>
            <dt>Session</dt>
            <dd style={{ lineHeight: 1.45, paddingBottom: '1px', overflow: 'visible' }}>
              {displaySession}
            </dd>
          </dl>
        </div>
      </div>

      {/* Portrait Footer with QR Code, Emergency Contact & Authorised Signatory */}
      <footer className="id-footer-portrait">
        <div className="id-footer-left">
          <div
            className="id-qr-box"
            onClick={openVerificationModal}
            title="Click to test / view live digital QR certificate"
          >
            {qr ? (
              <img
                className="id-qr-img"
                src={qr}
                alt="Card Verification QR"
                crossOrigin="anonymous"
              />
            ) : (
              <div className="id-qr-placeholder">
                <QrCodeIcon size={22} />
              </div>
            )}
            <span className="id-qr-tag">SCAN TO VERIFY</span>
          </div>

          <div className="id-emergency-text">
            Emergency:
            <b>9674368297</b>
          </div>
        </div>

        <div className="id-signatory-block">
          <div className="id-signatory-wrap">
            {isCustomSignature ? (
              <img
                src={visibleSignature}
                alt="Authorised Signatory"
                className="id-signature-img"
                crossOrigin="anonymous"
              />
            ) : (
              <AuthorisedSignatureSvg className="id-signature-svg" />
            )}
          </div>
          <div className="id-signatory-line">
            <span className="id-signatory-title">AUTHORISED SIGNATORY</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
