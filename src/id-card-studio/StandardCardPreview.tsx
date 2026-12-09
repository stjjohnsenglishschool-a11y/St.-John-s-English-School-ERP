import React, { RefObject, useEffect, useState } from 'react'
import { QrCode as QrCodeIcon } from 'lucide-react'
import { Person, SchoolCardSettings } from './types'
import { SCHOOL_LOGO } from './constants'
import { DEFAULT_SCHOOL_SETTINGS } from './schoolSettings'
import { StudentIDCardTemplate } from './StudentIDCardTemplate'
import { formatImageUrl } from '../lib/imageUtils'
import { AuthorisedSignatureSvg } from '../lib/signatureData'

type StandardCardPreviewProps = {
  cardRef?: RefObject<HTMLDivElement | null>
  cardType: 'student' | 'employee'
  selected?: Person
  studentName?: string
  admissionNo?: string
  className: string
  section?: string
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
  schoolSettings?: SchoolCardSettings
}

export const StandardCardPreview: React.FC<StandardCardPreviewProps> = ({
  cardRef,
  cardType,
  selected,
  studentName,
  admissionNo,
  className,
  section,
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
  schoolSettings,
}) => {
  const [photoStage, setPhotoStage] = useState<'primary' | 'proxy' | 'failed'>('primary')
  const [logoFailed, setLogoFailed] = useState(false)

  const formattedPhoto = formatImageUrl(visibleStudentPhoto || selected?.photoUrl || '')
  useEffect(() => {
    setPhotoStage('primary')
  }, [formattedPhoto, selected?.id])

  const logoSrc = formatImageUrl(
    schoolSettings?.logoUrl || DEFAULT_SCHOOL_SETTINGS.logoUrl || SCHOOL_LOGO
  )
  useEffect(() => {
    setLogoFailed(false)
  }, [logoSrc])

  if (cardType === 'student') {
    return (
      <StudentIDCardTemplate
        cardRef={cardRef}
        selected={selected}
        studentName={studentName}
        admissionNo={admissionNo}
        className={className}
        section={section}
        rollNo={rollNo}
        dateOfBirth={dateOfBirth}
        mobile={mobile}
        visibleStudentPhoto={visibleStudentPhoto}
        expiry={expiry}
        qr={qr}
        openVerificationModal={openVerificationModal}
        isCustomSignature={isCustomSignature}
        visibleSignature={visibleSignature}
        schoolSettings={schoolSettings}
      />
    )
  }

  const resolvedStaffPhoto = (() => {
    if (!formattedPhoto || photoStage === 'failed') return ''
    if (photoStage === 'primary') return formattedPhoto
    if (photoStage === 'proxy' && formattedPhoto.startsWith('http')) {
      return `https://wsrv.nl/?url=${encodeURIComponent(formattedPhoto)}&w=500&output=jpg`
    }
    return ''
  })()

  const handleStaffPhotoError = () => {
    if (photoStage === 'primary' && formattedPhoto.startsWith('http')) {
      setPhotoStage('proxy')
    } else {
      setPhotoStage('failed')
    }
  }

  const displayName =
    (studentName || selected?.fullName || 'Faculty Member').trim()
  const displayCode =
    (admissionNo || selected?.code || selected?.id || '—').trim()
  const displayDesignation =
    (designation || selected?.designation || 'Faculty / Staff').trim()
  const displayDepartment =
    (department || selected?.department || 'Academic Affairs').trim()
  const displayMobile =
    (mobile || selected?.mobile || '—').toString().trim() || '—'
  const displaySession =
    (expiry || '2026 - 27').trim().replace(/^(\d{4})-(\d{2})$/, '$1 - $2')
  const resolvedSchoolName =
    (schoolSettings?.schoolName || DEFAULT_SCHOOL_SETTINGS.schoolName)
      .trim()
      .toUpperCase()
  const resolvedSchoolAddr =
    (schoolSettings?.schoolAddress || DEFAULT_SCHOOL_SETTINGS.schoolAddress).trim()
  const resolvedEmergency =
    (schoolSettings?.emergencyPhone || DEFAULT_SCHOOL_SETTINGS.emergencyPhone).trim()

  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0] || '')
      .join('')
      .toUpperCase() || 'ST'

  return (
    <div
      className="id-card id-card-portrait"
      ref={cardRef}
      style={{
        width: '324px',
        height: '524px',
        minWidth: '324px',
        minHeight: '524px',
        boxSizing: 'border-box',
      }}
    >
      <header>
        {logoSrc && !logoFailed ? (
          <img
            src={logoSrc}
            alt="School Crest"
            referrerPolicy="no-referrer"
            onError={() => setLogoFailed(true)}
          />
        ) : (
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '50%',
              backgroundColor: '#09233f',
              border: '2px solid #d8a940',
              color: '#fde047',
              display: 'grid',
              placeItems: 'center',
              fontWeight: 900,
              fontSize: '12px',
              flexShrink: 0,
            }}
          >
            SJES
          </div>
        )}
        <div style={{ minWidth: 0 }}>
          <b style={{ lineHeight: 1.2 }}>{resolvedSchoolName}</b>
          <span style={{ lineHeight: 1.25 }}>{resolvedSchoolAddr}</span>
        </div>
      </header>

      <div className="id-type-strip">STAFF IDENTITY CARD</div>

      <div className="id-body-portrait">
        <div className="student-photo-portrait">
          {resolvedStaffPhoto ? (
            <img
              src={resolvedStaffPhoto}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={handleStaffPhotoError}
            />
          ) : (
            <span>{initials}</span>
          )}
        </div>

        <h3
          className="id-name-portrait"
          style={{
            lineHeight: 1.35,
            paddingBottom: '2px',
            overflow: 'visible',
          }}
        >
          {displayName}
        </h3>

        <div className="id-role-tag" style={{ lineHeight: 1.35 }}>
          {displayDesignation}
        </div>

        <div className="id-details-portrait">
          <dl>
            <dt>Emp Code</dt>
            <dd style={{ lineHeight: 1.4, overflow: 'visible' }}>
              {displayCode}
            </dd>
            <dt>Designation</dt>
            <dd style={{ lineHeight: 1.4, overflow: 'visible' }}>
              {displayDesignation}
            </dd>
            <dt>Department</dt>
            <dd style={{ lineHeight: 1.4, overflow: 'visible' }}>
              {displayDepartment}
            </dd>
            <dt>Mobile</dt>
            <dd style={{ lineHeight: 1.4, overflow: 'visible' }}>
              {displayMobile}
            </dd>
            <dt>Session</dt>
            <dd style={{ lineHeight: 1.4, overflow: 'visible' }}>
              {displaySession}
            </dd>
          </dl>
        </div>
      </div>

      <footer className="id-footer-portrait">
        <div className="id-footer-left">
          <div
            className="id-qr-box"
            onClick={openVerificationModal}
            title={
              openVerificationModal
                ? 'Click to test / view live digital QR certificate'
                : undefined
            }
          >
            {qr ? (
              <img
                className="id-qr-img"
                src={qr}
                alt="Card Verification QR"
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
            <b>{resolvedEmergency}</b>
          </div>
        </div>

        <div className="id-signatory-block">
          <div className="id-signatory-wrap">
            {isCustomSignature && visibleSignature ? (
              <img
                src={visibleSignature}
                alt="Authorised Signatory"
                className="id-signature-img"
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
