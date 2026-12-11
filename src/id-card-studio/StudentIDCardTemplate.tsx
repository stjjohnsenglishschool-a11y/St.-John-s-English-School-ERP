import React, { RefObject, useEffect, useId, useMemo, useState } from 'react'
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
}

function splitSchoolTitle(rawName: string): [string, string] {
  const clean = (rawName || "ST. JOHN'S ENGLISH SCHOOL").trim().toUpperCase()
  const words = clean.split(/\s+/).filter(Boolean)
  if (words.length <= 1) return [clean, '']
  if (words.length === 2) return [words[0], words[1]]
  // Split nicely after 2nd word so "ST. JOHN'S" / "ENGLISH SCHOOL"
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
}) => {
  // Unique safe prefix for inline SVG defs so multiple cards on the same page never collide
  const rawUid = useId()
  const uid = useMemo(() => rawUid.replace(/[^a-zA-Z0-9_-]/g, ''), [rawUid])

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

  // Print-ready large sizing tuned for physical CR80 (54mm x 85.6mm) Dragon Sheet legibility
  const nameFontSize =
    displayName.length > 32
      ? '11.5px'
      : displayName.length > 26
        ? '13px'
        : displayName.length > 20
          ? '14.5px'
          : displayName.length > 15
            ? '15.8px'
            : '17.2px'

  const schoolFontSize1 =
    schoolLine1.length > 18 ? '14.5px' : schoolLine1.length > 14 ? '16px' : '18px'
  const schoolFontSize2 =
    schoolLine2.length > 20 ? '13.5px' : schoolLine2.length > 16 ? '15px' : '16.5px'

  const initials = getInitials(displayName)

  // IDs scoped per component instance
  const idHeaderNavy = `${uid}_hn`
  const idGoldH = `${uid}_gh`
  const idGoldV = `${uid}_gv`
  const idGoldBanner = `${uid}_gb`
  const idSkyBg = `${uid}_sb`
  const idBlueWave = `${uid}_bw`
  const idFooterWave = `${uid}_fw`
  const idClipCard = `${uid}_cc`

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
        borderRadius: '14px',
        overflow: 'hidden',
        backgroundColor: '#eef7ff',
        boxSizing: 'border-box',
        fontFamily: "'Manrope', 'Segoe UI', Arial, sans-serif",
        color: '#041633',
        userSelect: 'none',
        WebkitFontSmoothing: 'antialiased',
        padding: 0,
        margin: 0,
      }}
    >
      {/* FULL-CARD VECTOR BACKGROUND ARTWORK (Crisp High-Contrast Gradients & Vectors for PVC Print) */}
      <svg
        viewBox="0 0 324 514"
        width="324"
        height="514"
        style={{
          position: 'absolute',
          inset: 0,
          width: '324px',
          height: '514px',
          display: 'block',
          pointerEvents: 'none',
          zIndex: 0,
        }}
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <clipPath id={idClipCard}>
            <rect x="0" y="0" width="324" height="514" rx="14" ry="14" />
          </clipPath>

          <linearGradient id={idHeaderNavy} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#011230" />
            <stop offset="50%" stopColor="#052a63" />
            <stop offset="100%" stopColor="#021b47" />
          </linearGradient>

          <linearGradient id={idGoldH} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#9d6407" />
            <stop offset="22%" stopColor="#f2c94c" />
            <stop offset="50%" stopColor="#ffef9e" />
            <stop offset="78%" stopColor="#e6af2e" />
            <stop offset="100%" stopColor="#945c05" />
          </linearGradient>

          <linearGradient id={idGoldV} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffef9e" />
            <stop offset="48%" stopColor="#e2a826" />
            <stop offset="100%" stopColor="#8c5605" />
          </linearGradient>

          <linearGradient id={idGoldBanner} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ce8e16" />
            <stop offset="24%" stopColor="#ffe57a" />
            <stop offset="50%" stopColor="#fff6bd" />
            <stop offset="76%" stopColor="#ffd252" />
            <stop offset="100%" stopColor="#bd7d0c" />
          </linearGradient>

          <linearGradient id={idSkyBg} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#b2dcff" />
            <stop offset="55%" stopColor="#e2f2ff" />
            <stop offset="100%" stopColor="#cae6ff" />
          </linearGradient>

          <linearGradient id={idBlueWave} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#074bb8" />
            <stop offset="52%" stopColor="#04307c" />
            <stop offset="100%" stopColor="#011842" />
          </linearGradient>

          <linearGradient id={idFooterWave} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#011538" />
            <stop offset="55%" stopColor="#042e73" />
            <stop offset="100%" stopColor="#07439e" />
          </linearGradient>
        </defs>

        <g clipPath={`url(#${idClipCard})`}>
          {/* Base Soft Ice Backdrop */}
          <rect x="0" y="0" width="324" height="514" fill="#edf6ff" />

          {/* Diagonal light bands on lower area */}
          <path d="M 0 388 L 324 315 L 324 514 L 0 514 Z" fill="#f7fbff" />
          <path d="M 0 432 L 324 358 L 324 445 L 0 480 Z" fill="#d9ecff" opacity="0.65" />

          {/* MIDDLE SKY-BLUE SCENIC ZONE (y=76..250) */}
          <rect x="0" y="76" width="324" height="178" fill={`url(#${idSkyBg})`} />

          {/* Soft curving sky highlights */}
          <path
            d="M 190 95 Q 255 82 324 105 L 324 156 Q 252 132 185 154 Z"
            fill="#ffffff"
            opacity="0.5"
          />
          <path
            d="M 0 112 Q 90 102 175 126 L 175 175 Q 80 162 0 178 Z"
            fill="#ffffff"
            opacity="0.38"
          />

          {/* LEFT BACKGROUND SCENIC SILHOUETTE: School Building + Tree + Walking Students */}
          <g opacity="0.78" transform="translate(0, 134)">
            {/* Distant School Building */}
            <rect x="-4" y="16" width="66" height="62" fill="#7cb7ed" />
            <rect x="2" y="8" width="54" height="10" fill="#599ce0" />
            {/* Roof flag */}
            <line x1="44" y1="0" x2="44" y2="12" stroke="#1d569e" strokeWidth="1.6" />
            <path d="M 44 1 L 60 4 L 44 8 Z" fill="#1d569e" />
            {/* Building Windows */}
            <rect x="5" y="25" width="9" height="12" rx="1" fill="#edf6ff" />
            <rect x="19" y="25" width="9" height="12" rx="1" fill="#edf6ff" />
            <rect x="33" y="25" width="9" height="12" rx="1" fill="#edf6ff" />
            <rect x="47" y="25" width="9" height="12" rx="1" fill="#edf6ff" />
            <rect x="5" y="45" width="9" height="12" rx="1" fill="#edf6ff" />
            <rect x="19" y="45" width="9" height="12" rx="1" fill="#edf6ff" />
            <rect x="33" y="45" width="9" height="12" rx="1" fill="#edf6ff" />
            <rect x="47" y="45" width="9" height="12" rx="1" fill="#edf6ff" />
            {/* Side Wing in Perspective */}
            <polygon points="62,22 86,34 86,86 62,86" fill="#92c3f0" />
            <rect x="66" y="34" width="6" height="10" fill="#edf6ff" />
            <rect x="75" y="39" width="6" height="9" fill="#edf6ff" />
            <rect x="66" y="52" width="6" height="10" fill="#edf6ff" />
            <rect x="75" y="56" width="6" height="9" fill="#edf6ff" />
            {/* Foliage */}
            <circle cx="8" cy="70" r="14" fill="#4386cc" opacity="0.72" />
            <circle cx="20" cy="74" r="11" fill="#5b9ee0" opacity="0.72" />
          </g>

          {/* Walking Student Silhouettes (Boy & Girl with Backpacks) */}
          <g fill="#062c5c" opacity="0.94" transform="translate(18, 189)">
            {/* Boy Student */}
            <circle cx="10" cy="6" r="4" />
            <path d="M 6 11 L 14 11 L 15 26 L 13 38 L 10 38 L 9 27 L 6 38 L 3 38 L 5 24 Z" />
            <rect x="2" y="12" width="4.5" height="11" rx="2" fill="#041d40" />
            {/* Girl Student */}
            <circle cx="29" cy="9" r="3.6" />
            <path d="M 25.5 13.5 L 32.5 13.5 L 35 28 L 31.5 28 L 32 37 L 29.5 37 L 28.5 28 L 26.5 37 L 24 37 L 25 28 L 23 28 Z" />
            <rect x="22" y="14" width="4" height="9.5" rx="1.8" fill="#041d40" />
          </g>

          {/* RIGHT BACKGROUND ILLUSTRATION: Books, Globe & Pencil Cup */}
          <g transform="translate(256, 177)">
            {/* Shadow oval on wave surface */}
            <ellipse cx="32" cy="60" rx="28" ry="3.5" fill="#042254" opacity="0.34" />
            {/* Bottom Green Book */}
            <rect x="0" y="51" width="42" height="8.5" rx="2" fill="#15803d" />
            <rect x="2" y="52.5" width="36" height="5.5" rx="1" fill="#dcfce7" />
            <rect x="0" y="51" width="6" height="8.5" rx="1.5" fill="#166534" />
            {/* Top Red Book */}
            <rect x="4" y="42.5" width="38" height="8.5" rx="2" fill="#dc2626" />
            <rect x="6" y="44" width="32" height="5.5" rx="1" fill="#fee2e2" />
            <rect x="4" y="42.5" width="6" height="8.5" rx="1.5" fill="#991b1b" />
            {/* Brass Globe Stand */}
            <path d="M 16 42.5 L 32 42.5 L 28 39 L 20 39 Z" fill="#a16a0d" />
            <rect x="23" y="34" width="2.4" height="5.5" fill="#a16a0d" />
            <path
              d="M 24 6 A 14.5 14.5 0 0 1 24 35"
              fill="none"
              stroke="#c98d18"
              strokeWidth="2.4"
            />
            {/* Globe Sphere */}
            <circle cx="24" cy="20.5" r="12.5" fill="#38bdf8" stroke="#0284c7" strokeWidth="1" />
            {/* Continents */}
            <path
              d="M 17 14 Q 23 12 26 16 Q 23 20 27 24 Q 22 28 16 24 Q 14 19 17 14 Z"
              fill="#16a34a"
              opacity="0.96"
            />
            <path
              d="M 29 14 Q 34 15 33 21 Q 29 22 29 14 Z"
              fill="#15803d"
              opacity="0.95"
            />
            {/* Gloss on Globe */}
            <circle cx="19" cy="15" r="3" fill="#ffffff" opacity="0.4" />

            {/* Pencil Cup & Pencils */}
            <g transform="translate(46, 28)">
              <polygon points="3,12 5,3 7,12" fill="#fde68a" />
              <polygon points="4.3,5.5 5,3 5.7,5.5" fill="#ea580c" />
              <rect x="3" y="12" width="4" height="8" fill="#f59e0b" />
              <polygon points="8,10 10,1 12,10" fill="#fde68a" />
              <polygon points="9.3,3.5 10,1 10.7,3.5" fill="#1d4ed8" />
              <rect x="8" y="10" width="4" height="10" fill="#2563eb" />
              <polygon points="13,12 15,3 17,12" fill="#fde68a" />
              <polygon points="14.3,5.5 15,3 15.7,5.5" fill="#dc2626" />
              <rect x="13" y="12" width="4" height="8" fill="#ef4444" />
              <rect x="1" y="18" width="18" height="13.5" rx="2" fill="#1d4ed8" />
              <rect x="2.5" y="19.5" width="4" height="10.5" rx="1" fill="#60a5fa" opacity="0.5" />
            </g>
          </g>

          {/* ROYAL BLUE SWEEPING WAVE BAND BELOW PHOTO ZONE (Expanded for Prominent Student Name + Class) */}
          <path
            d="M -4 230 Q 78 245 160 234 Q 240 223 328 241 L 328 260 L -4 260 Z"
            fill={`url(#${idGoldH})`}
          />
          <path
            d="M -4 235 Q 76 250 158 239 Q 242 227 328 244 L 328 299 L -4 299 Z"
            fill={`url(#${idBlueWave})`}
          />
          {/* Deep rich highlight swoosh keeping white & gold text ultra legible */}
          <path
            d="M -4 252 Q 92 272 196 252 Q 272 238 328 250 L 328 299 L -4 299 Z"
            fill="#01153b"
            opacity="0.78"
          />

          {/* TOP HEADER NAVY BAND + COMPACT TOP-RIGHT ARCHITECTURAL VIGNETTE */}
          <path
            d="M 0 0 L 324 0 L 324 90 Q 252 104 162 88 Q 76 74 0 92 Z"
            fill={`url(#${idHeaderNavy})`}
          />

          {/* Compact Top-Right Campus Building Facade Vignette (leaves wide room for School Name & Address) */}
          <g>
            <path
              d="M 264 0 L 324 0 L 324 52 Q 290 36 264 0 Z"
              fill="#d8ebfc"
              opacity="0.95"
            />
            <path d="M 264 0 L 302 0 L 285 21 Z" fill="#1e5c2e" opacity="0.9" />
            <circle cx="285" cy="7" r="10.5" fill="#236e36" opacity="0.92" />
            <circle cx="298" cy="4" r="8.5" fill="#2e8544" opacity="0.9" />
            <polygon points="286,15 324,6 324,48 293,33" fill="#e2e8f0" />
            <polygon points="290,19 324,11 324,40 298,29" fill="#cbd5e1" />
            <rect x="296" y="17" width="6" height="8" fill="#1e3a8a" opacity="0.78" />
            <rect x="305" y="14.5" width="6" height="8" fill="#1e3a8a" opacity="0.78" />
            <rect x="314" y="12" width="6" height="8" fill="#1e3a8a" opacity="0.78" />
            <rect x="301" y="27" width="6" height="7" fill="#15803d" opacity="0.72" />
            <rect x="310" y="24.5" width="6" height="7" fill="#15803d" opacity="0.72" />
            <path
              d="M 260 -2 Q 288 33 326 51 L 326 56 Q 283 37 254 -2 Z"
              fill={`url(#${idGoldH})`}
            />
          </g>

          {/* Subtle Diagonal Blue Header Gloss */}
          <path
            d="M 145 0 L 250 0 L 292 64 L 195 64 Z"
            fill="#1557b0"
            opacity="0.2"
          />

          {/* Sweeping Gold Edge-to-Edge S-Wave under Header */}
          <path
            d="M -4 88 Q 78 72 162 84 Q 248 97 328 79 L 328 96 Q 246 112 162 98 Q 78 85 -4 102 Z"
            fill={`url(#${idGoldH})`}
          />
          <path
            d="M -4 96 Q 78 80 162 93 Q 248 106 328 89 L 328 95 Q 246 111 162 98 Q 78 85 -4 102 Z"
            fill="#7a4902"
            opacity="0.55"
          />

          {/* Central Gold Banner Plaque ("STUDENT IDENTITY CARD") - Wider & Taller for Bold Print Text */}
          <path
            d="M 52 70 Q 162 54 272 70 L 266 95 Q 162 79 58 95 Z"
            fill="#4d2e01"
            opacity="0.55"
          />
          <path
            d="M 53 68 Q 162 52 271 68 L 265 92 Q 162 76 59 92 Z"
            fill={`url(#${idGoldBanner})`}
            stroke="#fff7c2"
            strokeWidth="1.2"
          />

          {/* Left & Right Gold Laurel Sprigs Flanking Banner */}
          <g fill={`url(#${idGoldV})`} stroke="#704404" strokeWidth="0.55" transform="translate(-8, 0)">
            <path d="M 60 100 Q 48 88 50 69" fill="none" stroke={`url(#${idGoldV})`} strokeWidth="1.6" />
            <ellipse cx="48" cy="71" rx="2.7" ry="4.8" transform="rotate(-18 48 71)" />
            <ellipse cx="45" cy="78" rx="2.7" ry="4.8" transform="rotate(-32 45 78)" />
            <ellipse cx="45" cy="86" rx="2.7" ry="4.8" transform="rotate(-48 45 86)" />
            <ellipse cx="48" cy="93" rx="2.5" ry="4.4" transform="rotate(-62 48 93)" />
            <ellipse cx="55" cy="74" rx="2.4" ry="4.3" transform="rotate(14 55 74)" />
            <ellipse cx="53" cy="82" rx="2.4" ry="4.3" transform="rotate(8 53 82)" />
            <ellipse cx="55" cy="90" rx="2.4" ry="4.3" transform="rotate(-6 55 90)" />
          </g>
          <g fill={`url(#${idGoldV})`} stroke="#704404" strokeWidth="0.55" transform="translate(332, 0) scale(-1, 1)">
            <path d="M 60 100 Q 48 88 50 69" fill="none" stroke={`url(#${idGoldV})`} strokeWidth="1.6" />
            <ellipse cx="48" cy="71" rx="2.7" ry="4.8" transform="rotate(-18 48 71)" />
            <ellipse cx="45" cy="78" rx="2.7" ry="4.8" transform="rotate(-32 45 78)" />
            <ellipse cx="45" cy="86" rx="2.7" ry="4.8" transform="rotate(-48 45 86)" />
            <ellipse cx="48" cy="93" rx="2.5" ry="4.4" transform="rotate(-62 48 93)" />
            <ellipse cx="55" cy="74" rx="2.4" ry="4.3" transform="rotate(14 55 74)" />
            <ellipse cx="53" cy="82" rx="2.4" ry="4.3" transform="rotate(8 53 82)" />
            <ellipse cx="55" cy="90" rx="2.4" ry="4.3" transform="rotate(-6 55 90)" />
          </g>

          {/* LEFT & RIGHT LAUREL BRANCHES FLANKING STUDENT PHOTO FRAME */}
          <g fill={`url(#${idGoldV})`} stroke="#7c4b04" strokeWidth="0.5" transform="translate(-11, 20)">
            <path
              d="M 101 204 Q 82 182 86 142"
              fill="none"
              stroke={`url(#${idGoldV})`}
              strokeWidth="1.7"
            />
            <ellipse cx="86" cy="145" rx="3" ry="5.5" transform="rotate(-12 86 145)" />
            <ellipse cx="81" cy="154" rx="3" ry="5.8" transform="rotate(-24 81 154)" />
            <ellipse cx="79" cy="164" rx="3" ry="5.8" transform="rotate(-32 79 164)" />
            <ellipse cx="80" cy="174" rx="3" ry="5.8" transform="rotate(-40 80 174)" />
            <ellipse cx="83" cy="184" rx="2.9" ry="5.5" transform="rotate(-48 83 184)" />
            <ellipse cx="89" cy="194" rx="2.8" ry="5" transform="rotate(-58 89 194)" />
            <ellipse cx="92" cy="151" rx="2.7" ry="5" transform="rotate(18 92 151)" />
            <ellipse cx="90" cy="162" rx="2.7" ry="5" transform="rotate(14 90 162)" />
            <ellipse cx="90" cy="173" rx="2.7" ry="5" transform="rotate(10 90 173)" />
            <ellipse cx="93" cy="184" rx="2.7" ry="5" transform="rotate(4 93 184)" />
            <ellipse cx="97" cy="194" rx="2.6" ry="4.8" transform="rotate(-10 97 194)" />
          </g>
          <g fill={`url(#${idGoldV})`} stroke="#7c4b04" strokeWidth="0.5" transform="translate(335, 20) scale(-1, 1)">
            <path
              d="M 101 204 Q 82 182 86 142"
              fill="none"
              stroke={`url(#${idGoldV})`}
              strokeWidth="1.7"
            />
            <ellipse cx="86" cy="145" rx="3" ry="5.5" transform="rotate(-12 86 145)" />
            <ellipse cx="81" cy="154" rx="3" ry="5.8" transform="rotate(-24 81 154)" />
            <ellipse cx="79" cy="164" rx="3" ry="5.8" transform="rotate(-32 79 164)" />
            <ellipse cx="80" cy="174" rx="3" ry="5.8" transform="rotate(-40 80 174)" />
            <ellipse cx="83" cy="184" rx="2.9" ry="5.5" transform="rotate(-48 83 184)" />
            <ellipse cx="89" cy="194" rx="2.8" ry="5" transform="rotate(-58 89 194)" />
            <ellipse cx="92" cy="151" rx="2.7" ry="5" transform="rotate(18 92 151)" />
            <ellipse cx="90" cy="162" rx="2.7" ry="5" transform="rotate(14 90 162)" />
            <ellipse cx="90" cy="173" rx="2.7" ry="5" transform="rotate(10 90 173)" />
            <ellipse cx="93" cy="184" rx="2.7" ry="5" transform="rotate(4 93 184)" />
            <ellipse cx="97" cy="194" rx="2.6" ry="4.8" transform="rotate(-10 97 194)" />
          </g>

          {/* BOTTOM CURVED GOLD & DARK-NAVY FOOTER WAVE */}
          <path
            d="M -4 489 Q 76 502 166 488 Q 252 475 328 485 L 328 516 L -4 516 Z"
            fill={`url(#${idGoldH})`}
          />
          <path
            d="M -4 494 Q 76 507 166 493 Q 252 480 328 490 L 328 516 L -4 516 Z"
            fill={`url(#${idFooterWave})`}
          />
          <path
            d="M 110 516 Q 210 496 328 498 L 328 516 Z"
            fill="#011230"
            opacity="0.75"
          />
        </g>
      </svg>

      {/* HEADER CONTENT LAYER: Crest + Divider + School Name + Location Pin + Address */}
      <div
        style={{
          position: 'absolute',
          top: '6px',
          left: '9px',
          right: '10px',
          height: '58px',
          display: 'flex',
          alignItems: 'center',
          gap: '7px',
          zIndex: 2,
        }}
      >
        {/* School Crest Circular Badge */}
        <div
          style={{
            width: '48px',
            height: '48px',
            borderRadius: '50%',
            padding: '2.2px',
            background: 'linear-gradient(135deg, #fff1a6 0%, #e0a72b 55%, #8c5605 100%)',
            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.45)',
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
              /* Structured Fallback Crest SVG matching St. John's Emblem */
              <svg viewBox="0 0 64 64" width="44" height="44">
                <circle cx="32" cy="32" r="30" fill="#04193e" stroke="#f5d061" strokeWidth="2.5" />
                <circle cx="32" cy="24" r="14" fill="none" stroke="#eab308" strokeWidth="1.5" strokeDasharray="3 1.5" />
                <path d="M 19 29 Q 32 23 45 29 L 43 34 Q 32 29 21 34 Z" fill="#fef08a" />
                <rect x="11" y="38" width="42" height="14" rx="3" fill="#07275c" stroke="#eab308" strokeWidth="0.9" />
                <text
                  x="32"
                  y="44.5"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="5.2"
                  fontWeight="800"
                  fontFamily="Manrope, Arial, sans-serif"
                >
                  ST. JOHN&apos;S
                </text>
                <text
                  x="32"
                  y="50"
                  textAnchor="middle"
                  fill="#fde047"
                  fontSize="3.8"
                  fontWeight="700"
                  fontFamily="Manrope, Arial, sans-serif"
                >
                  ESTD. 2010
                </text>
              </svg>
            )}
          </div>
        </div>

        {/* Crisp Vertical Divider */}
        <div
          style={{
            width: '1.5px',
            height: '46px',
            backgroundColor: 'rgba(255, 255, 255, 0.85)',
            flexShrink: 0,
          }}
        />

        {/* School Name + Address */}
        <div style={{ flex: 1, minWidth: 0, paddingTop: '0px' }}>
          <div
            style={{
              color: '#ffffff',
              fontWeight: 800,
              fontSize: schoolFontSize1,
              lineHeight: 1.0,
              letterSpacing: '0.2px',
              textTransform: 'uppercase',
              textShadow: '0 1.5px 3px rgba(0, 0, 0, 0.65)',
              paddingRight: '34px',
              overflow: 'visible',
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
                lineHeight: 1.04,
                letterSpacing: '0.2px',
                textTransform: 'uppercase',
                textShadow: '0 1.5px 3px rgba(0, 0, 0, 0.65)',
                paddingRight: '24px',
                overflow: 'visible',
              }}
            >
              {schoolLine2}
            </div>
          )}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '3.5px',
              marginTop: '2.5px',
              paddingRight: '6px',
            }}
          >
            {/* Gold Location Pin Icon */}
            <svg
              viewBox="0 0 16 20"
              width="9.5"
              height="11.5"
              style={{ flexShrink: 0, marginTop: '0.5px' }}
            >
              <path
                d="M8 0C3.6 0 0 3.6 0 8c0 5.4 7.1 11.4 7.4 11.7.3.3.9.3 1.2 0C8.9 19.4 16 13.4 16 8c0-4.4-3.6-8-8-8zm0 11a3 3 0 110-6 3 3 0 010 6z"
                fill="#fde047"
              />
            </svg>
            <span
              style={{
                color: '#ffffff',
                fontSize: resolvedSchoolAddr.length > 56 ? '8px' : '8.6px',
                fontWeight: 700,
                lineHeight: 1.15,
                textShadow: '0 1px 2px rgba(0, 0, 0, 0.5)',
                overflow: 'visible',
              }}
            >
              {resolvedSchoolAddr}
            </span>
          </div>
        </div>
      </div>

      {/* CURVED BANNER TEXT: STUDENT IDENTITY CARD */}
      <div
        style={{
          position: 'absolute',
          top: '62px',
          left: '54px',
          right: '54px',
          height: '22px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 3,
        }}
      >
        <span
          style={{
            color: '#031538',
            fontWeight: 800,
            fontSize: '12.8px',
            letterSpacing: '0.5px',
            lineHeight: 1.15,
            textTransform: 'uppercase',
            whiteSpace: 'nowrap',
            textShadow: '0 0.6px 0 rgba(255, 255, 255, 0.7)',
          }}
        >
          STUDENT IDENTITY CARD
        </span>
      </div>

      {/* CENTERED PORTRAIT PHOTO FRAME (Prominent Passport-Proportion Frame with Crisp Gold & Navy Borders) */}
      <div
        style={{
          position: 'absolute',
          top: '94px',
          left: '50%',
          transform: 'translateX(-50%)',
          width: '128px',
          height: '142px',
          borderRadius: '13px',
          padding: '2.5px',
          background: 'linear-gradient(145deg, #fff0a3 0%, #e0a72b 50%, #965f06 100%)',
          boxShadow: '0 4px 12px rgba(2, 18, 48, 0.38)',
          zIndex: 3,
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: '11px',
            border: '1.8px solid #06255c',
            backgroundColor: '#ffffff',
            padding: '1.5px',
            boxSizing: 'border-box',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: '100%',
              height: '100%',
              borderRadius: '9px',
              overflow: 'hidden',
              backgroundColor: '#f3f7fc',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative',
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
              /* Graceful Portrait Silhouette + Initials Fallback when photo missing or unavailable */
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  background: 'linear-gradient(160deg, #eff6ff 0%, #dbeafe 100%)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '2px',
                }}
              >
                <svg viewBox="0 0 64 56" width="46" height="40" style={{ opacity: 0.85 }}>
                  <circle cx="32" cy="18" r="11" fill="#1e40af" opacity="0.24" />
                  <circle cx="32" cy="18" r="9.5" fill="#1e3a8a" opacity="0.88" />
                  <path
                    d="M 12 52 C 12 38 20 32 32 32 C 44 32 52 38 52 52 Z"
                    fill="#1e3a8a"
                    opacity="0.88"
                  />
                </svg>
                <span
                  style={{
                    fontWeight: 800,
                    fontSize: '14px',
                    color: '#061c3d',
                    letterSpacing: '0.8px',
                    lineHeight: 1.1,
                  }}
                >
                  {initials}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* STUDENT FULL NAME & CLASS INSIDE DEEP BLUE WAVE (Expanded & Bold for Clear PVC Print) */}
      <div
        style={{
          position: 'absolute',
          top: '240px',
          left: '10px',
          right: '10px',
          height: '56px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          zIndex: 3,
        }}
      >
        <div
          style={{
            color: '#ffffff',
            fontWeight: 800,
            fontSize: nameFontSize,
            lineHeight: 1.1,
            letterSpacing: '0.35px',
            textTransform: 'uppercase',
            textShadow: '0 1.5px 3px rgba(0, 10, 32, 0.85)',
            maxWidth: '100%',
            overflow: 'visible',
          }}
        >
          {displayName}
        </div>
        {subtitleText && (
          <div
            style={{
              color: '#fde047',
              fontWeight: 800,
              fontSize: '13px',
              lineHeight: 1.15,
              letterSpacing: '0.55px',
              marginTop: '3px',
              textShadow: '0 1px 2.5px rgba(0, 10, 32, 0.85)',
              whiteSpace: 'nowrap',
              overflow: 'visible',
            }}
          >
            {subtitleText}
          </div>
        )}
      </div>

      {/* GOLD-BORDERED WHITE DETAILS BOX (3 Large Bold Rows: Roll No., Mobile, Session) */}
      <div
        style={{
          position: 'absolute',
          top: '300px',
          left: '10px',
          right: '10px',
          height: '111px',
          borderRadius: '13px',
          padding: '2.4px',
          background: 'linear-gradient(135deg, #b8760a 0%, #ffe98a 50%, #a86b07 100%)',
          boxShadow: '0 4px 12px rgba(4, 22, 54, 0.18)',
          zIndex: 3,
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: '10.6px',
            backgroundColor: '#ffffff',
            position: 'relative',
            padding: '7px 10px 7px 7px',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          {/* Left Sky-Blue Rounded Label Strip Background */}
          <div
            style={{
              position: 'absolute',
              top: '6px',
              bottom: '6px',
              left: '6px',
              width: '108px',
              borderRadius: '8px',
              backgroundColor: '#d4e8ff',
              border: '1px solid #b5d5fb',
              zIndex: 0,
            }}
          />

          {/* 3 Structured Info Rows */}
          {[
            {
              key: 'roll',
              label: 'Roll No.',
              value: displayRoll,
              icon: (
                <svg viewBox="0 0 24 24" width="14" height="14" fill="#ffffff">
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
                <svg viewBox="0 0 24 24" width="13" height="13" fill="#ffffff">
                  <path d="M6.62 10.79a15.05 15.05 0 006.59 6.59l2.2-2.2a1 1 0 011.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 011 1V20a1 1 0 01-1 1C10.61 21 3 13.39 3 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.46.57 3.58a1 1 0 01-.24 1.01l-2.21 2.2z" />
                </svg>
              ),
            },
            {
              key: 'session',
              label: 'Session',
              value: displaySession,
              icon: (
                <svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="#ffffff">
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
                gridTemplateColumns: '108px 13px 1fr',
                alignItems: 'center',
                height: '30px',
              }}
            >
              {/* Dark Navy Icon Square + Bold Label */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  paddingLeft: '7px',
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    width: '23px',
                    height: '23px',
                    borderRadius: '6px',
                    backgroundColor: '#062c6b',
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
                    color: '#041633',
                    fontWeight: 800,
                    fontSize: '13px',
                    lineHeight: 1.2,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {row.label}
                </span>
              </div>

              {/* Colon */}
              <div
                style={{
                  color: '#041633',
                  fontWeight: 800,
                  fontSize: '14px',
                  textAlign: 'center',
                  lineHeight: 1.2,
                }}
              >
                :
              </div>

              {/* Dynamic Value */}
              <div
                style={{
                  height: '28px',
                  display: 'flex',
                  alignItems: 'center',
                  paddingLeft: '4px',
                  minWidth: 0,
                  overflow: 'visible',
                }}
              >
                <span
                  style={{
                    color: '#03132b',
                    fontWeight: 800,
                    fontSize:
                      row.value.length > 22
                        ? '11.5px'
                        : row.value.length > 16
                          ? '13px'
                          : '15px',
                    lineHeight: 1.2,
                    letterSpacing: '0.2px',
                    whiteSpace: 'nowrap',
                    overflow: 'visible',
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

      {/* BOTTOM FOOTER AREA: QR Box | Emergency Contact | Authorised Signatory */}
      <div
        style={{
          position: 'absolute',
          top: '414px',
          left: '11px',
          right: '11px',
          height: '73px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '5px',
          zIndex: 3,
        }}
      >
        {/* Left: SCAN TO VERIFY Dark Navy Framed QR Box */}
        <div
          onClick={openVerificationModal}
          title={
            openVerificationModal
              ? 'Click to preview live digital QR verification certificate'
              : undefined
          }
          style={{
            width: '63px',
            borderRadius: '7px',
            border: '1.8px solid #061f47',
            backgroundColor: '#ffffff',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            cursor: openVerificationModal ? 'pointer' : 'default',
            flexShrink: 0,
            boxShadow: '0 2px 6px rgba(4, 20, 48, 0.14)',
          }}
        >
          <div
            style={{
              width: '59px',
              height: '50px',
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
                  width: '46px',
                  height: '46px',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            ) : (
              <QrCodeIcon size={26} color="#061f47" />
            )}
          </div>
          <div
            style={{
              width: '100%',
              backgroundColor: '#061f47',
              color: '#ffffff',
              fontSize: '6.6px',
              fontWeight: 800,
              letterSpacing: '0.25px',
              wordSpacing: '0.8px',
              textAlign: 'center',
              padding: '2.5px 2px',
              lineHeight: 1.05,
              whiteSpace: 'nowrap',
            }}
          >
            SCAN TO VERIFY
          </div>
        </div>

        {/* Left Vertical Divider */}
        <div
          style={{
            width: '1.2px',
            height: '38px',
            backgroundColor: '#7fb3f5',
            flexShrink: 0,
          }}
        />

        {/* Center: Red Phone Icon + Prominent Emergency Number */}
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
              width: '23px',
              height: '23px',
              borderRadius: '50%',
              backgroundColor: '#dc2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <svg viewBox="0 0 24 24" width="13" height="13" fill="#ffffff">
              <path d="M6.62 10.79a15.05 15.05 0 006.59 6.59l2.2-2.2a1 1 0 011.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 011 1V20a1 1 0 01-1 1C10.61 21 3 13.39 3 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.46.57 3.58a1 1 0 01-.24 1.01l-2.21 2.2z" />
            </svg>
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                color: '#041633',
                fontWeight: 800,
                fontSize: '10px',
                lineHeight: 1.15,
                whiteSpace: 'nowrap',
              }}
            >
              Emergency :
            </div>
            <div
              style={{
                color: '#dc2626',
                fontWeight: 800,
                fontSize: resolvedEmergency.length > 12 ? '11px' : '13px',
                lineHeight: 1.18,
                letterSpacing: '0.15px',
                whiteSpace: 'nowrap',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {resolvedEmergency}
            </div>
          </div>
        </div>

        {/* Right Vertical Divider */}
        <div
          style={{
            width: '1.2px',
            height: '38px',
            backgroundColor: '#7fb3f5',
            flexShrink: 0,
          }}
        />

        {/* Right: Authorised Signatory Block */}
        <div
          style={{
            width: '99px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'flex-end',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              height: '35px',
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
                  maxHeight: '33px',
                  maxWidth: '92px',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            ) : (
              <AuthorisedSignatureSvg
                style={{
                  height: '33px',
                  width: '90px',
                  display: 'block',
                }}
              />
            )}
          </div>
          <div
            style={{
              width: '100%',
              borderTop: '1.8px solid #061f47',
              paddingTop: '3px',
              textAlign: 'center',
            }}
          >
            <span
              style={{
                color: '#041633',
                fontWeight: 800,
                fontSize: '7.6px',
                letterSpacing: '0.25px',
                wordSpacing: '0.9px',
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
    </div>
  )
}
