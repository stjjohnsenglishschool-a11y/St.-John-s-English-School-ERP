import React, { RefObject, useEffect, useState } from 'react'
import { QrCode as QrCodeIcon } from 'lucide-react'
import { Person, SchoolCardSettings } from './types'
import { DEFAULT_SCHOOL_SETTINGS } from './schoolSettings'
import { formatImageUrl } from '../lib/imageUtils'
import { AuthorisedSignatureSvg } from '../lib/signatureData'

export interface StudentIDCardTemplateProps {
  cardRef?: RefObject<HTMLDivElement | null>
  selected?: Person
  studentName?: string
  admissionNo?: string
  className?: string
  section?: string
  rollNo?: string
  dateOfBirth?: string
  mobile?: string
  visibleStudentPhoto?: string
  expiry?: string
  qr?: string
  openVerificationModal?: () => void
  isCustomSignature?: boolean
  visibleSignature?: string
  schoolSettings?: SchoolCardSettings
  /** Optional direct resolved data-URL overrides used for deterministic PDF rendering */
  resolvedLogoOverride?: string
  resolvedPhotoOverride?: string
  /** Remove rounded corners and preview border for exact 54x85.6mm full-bleed PDF output */
  squareBleed?: boolean
}

function splitSchoolTitle(rawName: string): [string, string] {
  const clean = (rawName || "ST. JOHN'S ENGLISH SCHOOL").trim().toUpperCase()
  const words = clean.split(/\s+/).filter(Boolean)
  if (words.length <= 1) return [clean, '']
  if (words.length === 2) return [words[0], words[1]]
  return [words.slice(0, 2).join(' '), words.slice(2).join(' ')]
}

function getInitials(name: string): string {
  const parts = (name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return 'ST'
  return parts
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase()
}

function formatSessionDisplay(rawSession?: string): string {
  const v = (rawSession || '').trim()
  if (!v) return '2026 - 27'
  return v.replace(/^(\d{4})-(\d{2})$/, '$1 - $2')
}

export const StudentIDCardTemplate: React.FC<StudentIDCardTemplateProps> = ({
  cardRef,
  selected,
  studentName,
  admissionNo,
  className,
  section,
  rollNo,
  dateOfBirth,
  mobile,
  visibleStudentPhoto,
  expiry,
  qr,
  openVerificationModal,
  isCustomSignature = false,
  visibleSignature,
  schoolSettings,
  resolvedLogoOverride,
  resolvedPhotoOverride,
  squareBleed = false,
}) => {
  const [photoStage, setPhotoStage] = useState<'primary' | 'proxy' | 'failed'>('primary')
  const [logoFailed, setLogoFailed] = useState(false)

  const formattedPhoto = formatImageUrl(visibleStudentPhoto ?? selected?.photoUrl ?? '')
  useEffect(() => {
    setPhotoStage('primary')
  }, [formattedPhoto, selected?.id, resolvedPhotoOverride])

  const logoSrcRaw =
    resolvedLogoOverride !== undefined
      ? resolvedLogoOverride
      : formatImageUrl(schoolSettings?.logoUrl || DEFAULT_SCHOOL_SETTINGS.logoUrl)

  useEffect(() => {
    setLogoFailed(false)
  }, [logoSrcRaw])

  const finalPhotoSrc = (() => {
    if (resolvedPhotoOverride !== undefined) return resolvedPhotoOverride
    if (!formattedPhoto || photoStage === 'failed') return ''
    if (photoStage === 'primary') return formattedPhoto
    if (photoStage === 'proxy' && formattedPhoto.startsWith('http')) {
      return `https://wsrv.nl/?url=${encodeURIComponent(formattedPhoto)}&w=600&output=jpg`
    }
    return ''
  })()

  const handlePhotoErr = () => {
    if (photoStage === 'primary' && formattedPhoto.startsWith('http')) {
      setPhotoStage('proxy')
    } else {
      setPhotoStage('failed')
    }
  }

  const resolvedSchoolName =
    (schoolSettings?.schoolName || DEFAULT_SCHOOL_SETTINGS.schoolName).trim()
  const [schoolLine1, schoolLine2] = splitSchoolTitle(resolvedSchoolName)
  const resolvedSchoolAddr =
    (schoolSettings?.schoolAddress || DEFAULT_SCHOOL_SETTINGS.schoolAddress).trim()
  const resolvedEmergency =
    (
      schoolSettings?.emergencyPhone ||
      selected?.emergencyPhone ||
      DEFAULT_SCHOOL_SETTINGS.emergencyPhone
    ).trim()

  const displayName = (
    studentName ??
    selected?.fullName ??
    'STUDENT NAME'
  )
    .trim()
    .toUpperCase() || 'STUDENT NAME'

  const rawClass = (className ?? selected?.className ?? '').trim()
  const rawSection = (section ?? selected?.section ?? '').trim()
  const escapedSection = rawSection.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const cleanClassOnly = rawSection
    ? rawClass.replace(new RegExp(`\\s*\\(${escapedSection}\\)\\s*$`, 'i'), '').trim()
    : rawClass
  const upperClass = cleanClassOnly.toUpperCase()
  const subtitleText = upperClass
    ? upperClass.startsWith('CLASS ')
      ? `CLASS: ${upperClass.replace(/^CLASS\s+/, '')}`
      : `CLASS: ${upperClass}`
    : ''

  const displayRoll = (rollNo ?? selected?.rollNo ?? '').toString().trim() || '—'
  const displayMobile =
    (
      mobile ??
      selected?.mobile ??
      selected?.fatherContact ??
      selected?.motherContact ??
      ''
    )
      .toString()
      .trim() || '—'
  const displaySession = formatSessionDisplay(expiry || selected?.academicYear)

  // Simple bold sizing prioritized for clear legibility when printed at CR80 (54mm x 85.6mm)
  const nameFontSize =
    displayName.length > 30
      ? '13.5px'
      : displayName.length > 24
        ? '15px'
        : displayName.length > 19
          ? '17px'
          : displayName.length > 14
            ? '19px'
            : '21px'

  const schoolFontSize1 =
    schoolLine1.length > 18 ? '16px' : schoolLine1.length > 14 ? '18px' : '20px'
  const schoolFontSize2 =
    schoolLine2.length > 20 ? '14.5px' : schoolLine2.length > 16 ? '16.5px' : '18.5px'

  const initials = getInitials(displayName)

  return (
    <div
      ref={cardRef}
      className="id-card id-card-portrait id-card-student-template"
      style={{
        width: '324px',
        height: '514px',
        minWidth: '324px',
        minHeight: '514px',
        position: 'relative',
        borderRadius: squareBleed ? '0px' : '12px',
        overflow: 'hidden',
        backgroundColor: '#ffffff',
        border: squareBleed ? 'none' : '1px solid #cbd5e1',
        boxSizing: 'border-box',
        fontFamily: "'Manrope', 'Segoe UI', Arial, sans-serif",
        color: '#041633',
        userSelect: 'none',
        WebkitFontSmoothing: 'antialiased',
        display: 'flex',
        flexDirection: 'column',
        padding: 0,
        margin: 0,
      }}
    >
      {/* 1. CLEAN SOLID NAVY HEADER: Crest + Big Bold School Name + Clear Address */}
      <div
        style={{
          height: '84px',
          backgroundColor: '#041d4a',
          padding: '6px 10px',
          display: 'flex',
          alignItems: 'center',
          gap: '9px',
          boxSizing: 'border-box',
          flexShrink: 0,
        }}
      >
        {/* School Crest */}
        <div
          style={{
            width: '50px',
            height: '50px',
            borderRadius: '50%',
            padding: '2px',
            backgroundColor: '#facc15',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: '100%',
              height: '100%',
              borderRadius: '50%',
              overflow: 'hidden',
              backgroundColor: '#041a40',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {logoSrcRaw && !logoFailed ? (
              <img
                src={logoSrcRaw}
                alt="School Crest"
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  display: 'block',
                }}
              />
            ) : (
              <svg viewBox="0 0 64 64" width="46" height="46">
                <circle cx="32" cy="32" r="30" fill="#04193e" stroke="#facc15" strokeWidth="2.5" />
                <text
                  x="32"
                  y="36"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="11"
                  fontWeight="800"
                  fontFamily="Manrope, Arial, sans-serif"
                >
                  SJES
                </text>
              </svg>
            )}
          </div>
        </div>

        {/* School Name + Address */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              color: '#ffffff',
              fontWeight: 800,
              fontSize: schoolFontSize1,
              lineHeight: 1.03,
              letterSpacing: '0.2px',
              textTransform: 'uppercase',
            }}
          >
            {schoolLine1}
          </div>
          {schoolLine2 && (
            <div
              style={{
                color: '#ffffff',
                fontWeight: 800,
                fontSize: schoolFontSize2,
                lineHeight: 1.06,
                letterSpacing: '0.2px',
                textTransform: 'uppercase',
              }}
            >
              {schoolLine2}
            </div>
          )}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '4px',
              marginTop: '3px',
            }}
          >
            <svg
              viewBox="0 0 16 20"
              width="9.5"
              height="11.5"
              style={{ flexShrink: 0, marginTop: '1px' }}
            >
              <path
                d="M8 0C3.6 0 0 3.6 0 8c0 5.4 7.1 11.4 7.4 11.7.3.3.9.3 1.2 0C8.9 19.4 16 13.4 16 8c0-4.4-3.6-8-8-8zm0 11a3 3 0 110-6 3 3 0 010 6z"
                fill="#fde047"
              />
            </svg>
            <span
              style={{
                color: '#f8fafc',
                fontSize: resolvedSchoolAddr.length > 56 ? '8.8px' : '9.6px',
                fontWeight: 700,
                lineHeight: 1.15,
              }}
            >
              {resolvedSchoolAddr}
            </span>
          </div>
        </div>
      </div>

      {/* 2. BOLD GOLD TITLE STRIP: STUDENT IDENTITY CARD */}
      <div
        style={{
          height: '24px',
          backgroundColor: '#facc15',
          borderTop: '1.5px solid #ca8a04',
          borderBottom: '2px solid #041d4a',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <span
          style={{
            color: '#03132e',
            fontWeight: 800,
            fontSize: '13.5px',
            letterSpacing: '0.7px',
            lineHeight: 1.1,
            textTransform: 'uppercase',
            whiteSpace: 'nowrap',
          }}
        >
          STUDENT IDENTITY CARD
        </span>
      </div>

      {/* 3. CLEAN WHITE PORTRAIT ZONE (Large Clear Student Photo, Zero Distractions) */}
      <div
        style={{
          height: '136px',
          backgroundColor: '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '6px 0',
          boxSizing: 'border-box',
          flexShrink: 0,
        }}
      >
        <div
          style={{
            width: '116px',
            height: '124px',
            borderRadius: '10px',
            border: '2.5px solid #041d4a',
            outline: '2px solid #eab308',
            backgroundColor: '#f8fafc',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxSizing: 'border-box',
          }}
        >
          {finalPhotoSrc ? (
            <img
              src={finalPhotoSrc}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={handlePhotoErr}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                objectPosition: 'center top',
                display: 'block',
              }}
            />
          ) : (
            <div
              style={{
                width: '100%',
                height: '100%',
                backgroundColor: '#eff6ff',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '3px',
              }}
            >
              <svg viewBox="0 0 64 56" width="46" height="40">
                <circle cx="32" cy="18" r="9.5" fill="#1e3a8a" />
                <path d="M 12 52 C 12 38 20 32 32 32 C 44 32 52 38 52 52 Z" fill="#1e3a8a" />
              </svg>
              <span
                style={{
                  fontWeight: 800,
                  fontSize: '15px',
                  color: '#041d4a',
                  letterSpacing: '0.8px',
                }}
              >
                {initials}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 4. SOLID NAVY STUDENT NAME & CLASS BAND (Maximum Font Size & Contrast) */}
      <div
        style={{
          height: '58px',
          backgroundColor: '#041d4a',
          borderTop: '2px solid #eab308',
          borderBottom: '2px solid #eab308',
          padding: '4px 10px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          boxSizing: 'border-box',
          flexShrink: 0,
        }}
      >
        <div
          style={{
            color: '#ffffff',
            fontWeight: 800,
            fontSize: nameFontSize,
            lineHeight: 1.08,
            letterSpacing: '0.3px',
            textTransform: 'uppercase',
            maxWidth: '100%',
          }}
        >
          {displayName}
        </div>
        {subtitleText && (
          <div
            style={{
              color: '#fde047',
              fontWeight: 800,
              fontSize: '15px',
              lineHeight: 1.15,
              letterSpacing: '0.5px',
              marginTop: '2px',
              whiteSpace: 'nowrap',
            }}
          >
            {subtitleText}
          </div>
        )}
      </div>

      {/* 5. BIG CLEAN DETAILS BLOCK (Roll No., Mobile, Session — No DOB, No Underlines) */}
      <div
        style={{
          padding: '8px 10px 6px',
          backgroundColor: '#ffffff',
          boxSizing: 'border-box',
          flexShrink: 0,
        }}
      >
        <div
          style={{
            height: '112px',
            borderRadius: '10px',
            border: '2px solid #041d4a',
            backgroundColor: '#ffffff',
            position: 'relative',
            padding: '5px 10px 5px 6px',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          {/* Left Soft-Blue Label Column */}
          <div
            style={{
              position: 'absolute',
              top: '5px',
              bottom: '5px',
              left: '5px',
              width: '112px',
              borderRadius: '7px',
              backgroundColor: '#dbeafe',
              zIndex: 0,
            }}
          />

          {[
            {
              key: 'roll',
              label: 'Roll No.',
              value: displayRoll,
              icon: (
                <svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="#ffffff">
                  <path d="M12 3L1 9l11 6 9-4.91V17h2V9L12 3z" />
                  <path d="M5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82z" />
                </svg>
              ),
            },
            {
              key: 'mobile',
              label: 'Mobile',
              value: displayMobile,
              icon: (
                <svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="#ffffff">
                  <path d="M6.62 10.79a15.05 15.05 0 006.59 6.59l2.2-2.2a1 1 0 011.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 011 1V20a1 1 0 01-1 1C10.61 21 3 13.39 3 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.46.57 3.58a1 1 0 01-.24 1.01l-2.21 2.2z" />
                </svg>
              ),
            },
            {
              key: 'session',
              label: 'Session',
              value: displaySession,
              icon: (
                <svg viewBox="0 0 24 24" width="13" height="13" fill="#ffffff">
                  <path d="M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 00-2 2v13a2 2 0 002 2h14a2 2 0 002-2V6a2 2 0 00-2-2zm0 15H5V9h14v10zM7 11h10v2H7zm0 4h7v2H7z" />
                </svg>
              ),
            },
          ].map((row) => (
            <div
              key={row.key}
              style={{
                position: 'relative',
                zIndex: 1,
                display: 'grid',
                gridTemplateColumns: '112px 14px 1fr',
                alignItems: 'center',
                height: '31px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  paddingLeft: '6px',
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    width: '22px',
                    height: '22px',
                    borderRadius: '5px',
                    backgroundColor: '#041d4a',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {row.icon}
                </div>
                <span
                  style={{
                    color: '#03132e',
                    fontWeight: 800,
                    fontSize: '14.5px',
                    lineHeight: 1.15,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {row.label}
                </span>
              </div>

              <div
                style={{
                  color: '#03132e',
                  fontWeight: 800,
                  fontSize: '15px',
                  textAlign: 'center',
                  lineHeight: 1.15,
                }}
              >
                :
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  paddingLeft: '4px',
                  minWidth: 0,
                }}
              >
                <span
                  style={{
                    color: '#000000',
                    fontWeight: 800,
                    fontSize:
                      row.value.length > 20
                        ? '13px'
                        : row.value.length > 14
                          ? '15px'
                          : '17.5px',
                    lineHeight: 1.15,
                    letterSpacing: '0.2px',
                    whiteSpace: 'nowrap',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {row.value}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 6. CLEAN HIGH-VISIBILITY FOOTER: QR | Emergency Number | Signatory */}
      <div
        style={{
          flex: 1,
          padding: '0 10px 4px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '4px',
          backgroundColor: '#ffffff',
          boxSizing: 'border-box',
        }}
      >
        {/* QR Verification Box */}
        <div
          onClick={openVerificationModal}
          title={
            openVerificationModal
              ? 'Click to preview live digital QR verification certificate'
              : undefined
          }
          style={{
            width: '62px',
            borderRadius: '6px',
            border: '1.6px solid #041d4a',
            backgroundColor: '#ffffff',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            cursor: openVerificationModal ? 'pointer' : 'default',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: '58px',
              height: '48px',
              padding: '2px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: '#ffffff',
              boxSizing: 'border-box',
            }}
          >
            {qr ? (
              <img
                src={qr}
                alt="Student Verification QR"
                style={{
                  width: '45px',
                  height: '45px',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            ) : (
              <QrCodeIcon size={26} color="#041d4a" />
            )}
          </div>
          <div
            style={{
              width: '100%',
              backgroundColor: '#041d4a',
              color: '#ffffff',
              fontSize: '6.6px',
              fontWeight: 800,
              letterSpacing: '0.2px',
              textAlign: 'center',
              padding: '2.5px 1px',
              lineHeight: 1.05,
              whiteSpace: 'nowrap',
            }}
          >
            SCAN TO VERIFY
          </div>
        </div>

        <div
          style={{
            width: '1px',
            height: '40px',
            backgroundColor: '#cbd5e1',
            flexShrink: 0,
          }}
        />

        {/* Emergency Phone */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '5px',
            flexShrink: 1,
            minWidth: 0,
          }}
        >
          <div
            style={{
              width: '22px',
              height: '22px',
              borderRadius: '50%',
              backgroundColor: '#dc2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="#ffffff">
              <path d="M6.62 10.79a15.05 15.05 0 006.59 6.59l2.2-2.2a1 1 0 011.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 011 1V20a1 1 0 01-1 1C10.61 21 3 13.39 3 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.46.57 3.58a1 1 0 01-.24 1.01l-2.21 2.2z" />
            </svg>
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                color: '#03132e',
                fontWeight: 800,
                fontSize: '10.8px',
                lineHeight: 1.12,
                whiteSpace: 'nowrap',
              }}
            >
              Emergency :
            </div>
            <div
              style={{
                color: '#dc2626',
                fontWeight: 800,
                fontSize: resolvedEmergency.length > 12 ? '12px' : '14.5px',
                lineHeight: 1.18,
                letterSpacing: '0.1px',
                whiteSpace: 'nowrap',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {resolvedEmergency}
            </div>
          </div>
        </div>

        <div
          style={{
            width: '1px',
            height: '40px',
            backgroundColor: '#cbd5e1',
            flexShrink: 0,
          }}
        />

        {/* Authorised Signatory */}
        <div
          style={{
            width: '94px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'flex-end',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              height: '33px',
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '2px',
            }}
          >
            {isCustomSignature && visibleSignature ? (
              <img
                src={visibleSignature}
                alt="Authorised Signatory"
                style={{
                  maxHeight: '31px',
                  maxWidth: '88px',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            ) : (
              <AuthorisedSignatureSvg
                style={{
                  height: '31px',
                  width: '86px',
                  display: 'block',
                }}
              />
            )}
          </div>
          <div
            style={{
              width: '100%',
              borderTop: '1.8px solid #041d4a',
              paddingTop: '2.5px',
              textAlign: 'center',
            }}
          >
            <span
              style={{
                color: '#03132e',
                fontWeight: 800,
                fontSize: '7.8px',
                letterSpacing: '0.15px',
                lineHeight: 1.1,
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                display: 'block',
              }}
            >
              AUTHORISED SIGNATORY
            </span>
          </div>
        </div>
      </div>

      {/* 7. CLEAN GOLD + NAVY BOTTOM STRIPE */}
      <div style={{ flexShrink: 0 }}>
        <div style={{ height: '3px', backgroundColor: '#eab308' }} />
        <div style={{ height: '7px', backgroundColor: '#041d4a' }} />
      </div>
    </div>
  )
}
