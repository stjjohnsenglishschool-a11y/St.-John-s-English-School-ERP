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

function formatDobDisplay(rawDob?: string): string {
  const v = (rawDob || '').trim()
  if (!v) return '—'
  // Convert ISO YYYY-MM-DD cleanly to DD-MM-YYYY or keep custom string as entered
  const match = v.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (match) {
    return `${match[3]}-${match[2]}-${match[1]}`
  }
  return v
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
      return `https://wsrv.nl/?url=${encodeURIComponent(formattedPhoto)}&w=500&output=jpg`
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

  const displayCode = (admissionNo ?? selected?.code ?? selected?.id ?? '').trim()
  const rawClass = (className ?? selected?.className ?? '').trim()
  const rawSection = (section ?? selected?.section ?? '').trim()
  const classSectionText = rawClass
    ? rawSection && !rawClass.toLowerCase().includes(`(${rawSection.toLowerCase()})`)
      ? `${rawClass} (${rawSection})`
      : rawClass
    : ''

  const metaParts: string[] = []
  if (classSectionText) metaParts.push(`CLASS: ${classSectionText.toUpperCase()}`)
  if (displayCode) metaParts.push(`ADM NO: ${displayCode.toUpperCase()}`)
  const subtitleText = metaParts.join(' · ')

  const displayRoll = (rollNo ?? selected?.rollNo ?? '').toString().trim() || '—'
  const displayDob = formatDobDisplay(dateOfBirth ?? selected?.dateOfBirth)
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

  const nameFontSize =
    displayName.length > 30
      ? '9.5px'
      : displayName.length > 23
        ? '10.5px'
        : displayName.length > 17
          ? '11.5px'
          : '12.5px'

  const schoolFontSize1 = schoolLine1.length > 16 ? '13px' : '15.5px'
  const schoolFontSize2 = schoolLine2.length > 18 ? '12px' : '14.5px'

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
        backgroundColor: '#eff7ff',
        boxSizing: 'border-box',
        fontFamily: "'Manrope', 'Segoe UI', Arial, sans-serif",
        color: '#071d3b',
        userSelect: 'none',
        WebkitFontSmoothing: 'antialiased',
        padding: 0,
        margin: 0,
      }}
    >
      {/* FULL-CARD VECTOR BACKGROUND ARTWORK (Header, Campus Vignette, Gold Ribbons, Scenic Middle, Royal Wave & Bottom Wave) */}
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
            <stop offset="0%" stopColor="#02183b" />
            <stop offset="48%" stopColor="#073170" />
            <stop offset="100%" stopColor="#032152" />
          </linearGradient>

          <linearGradient id={idGoldH} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#a96f0e" />
            <stop offset="22%" stopColor="#f5d160" />
            <stop offset="50%" stopColor="#fff2a8" />
            <stop offset="78%" stopColor="#eab942" />
            <stop offset="100%" stopColor="#9f6609" />
          </linearGradient>

          <linearGradient id={idGoldV} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fff1a6" />
            <stop offset="45%" stopColor="#e6af33" />
            <stop offset="100%" stopColor="#9d6408" />
          </linearGradient>

          <linearGradient id={idGoldBanner} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#d79b22" />
            <stop offset="25%" stopColor="#ffe885" />
            <stop offset="50%" stopColor="#fff7c2" />
            <stop offset="75%" stopColor="#ffd763" />
            <stop offset="100%" stopColor="#c78714" />
          </linearGradient>

          <linearGradient id={idSkyBg} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#b9e2ff" />
            <stop offset="55%" stopColor="#e7f5ff" />
            <stop offset="100%" stopColor="#d5ecff" />
          </linearGradient>

          <linearGradient id={idBlueWave} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0a58cc" />
            <stop offset="55%" stopColor="#05398f" />
            <stop offset="100%" stopColor="#021f54" />
          </linearGradient>

          <linearGradient id={idFooterWave} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#021a43" />
            <stop offset="55%" stopColor="#06357e" />
            <stop offset="100%" stopColor="#0948a8" />
          </linearGradient>
        </defs>

        <g clipPath={`url(#${idClipCard})`}>
          {/* Base Soft Ice Backdrop */}
          <rect x="0" y="0" width="324" height="514" fill="#eef6ff" />

          {/* Diagonal subtle light bands on lower white area */}
          <path d="M 0 388 L 324 315 L 324 514 L 0 514 Z" fill="#f5f9ff" />
          <path d="M 0 432 L 324 358 L 324 445 L 0 480 Z" fill="#e2effd" opacity="0.55" />

          {/* MIDDLE SKY-BLUE SCENIC ZONE (y=80..256) */}
          <rect x="0" y="76" width="324" height="184" fill={`url(#${idSkyBg})`} />

          {/* Soft curving sky highlights */}
          <path
            d="M 190 95 Q 255 82 324 105 L 324 165 Q 252 140 185 162 Z"
            fill="#ffffff"
            opacity="0.45"
          />
          <path
            d="M 0 115 Q 90 105 175 130 L 175 185 Q 80 170 0 188 Z"
            fill="#ffffff"
            opacity="0.32"
          />

          {/* LEFT BACKGROUND SCENIC SILHOUETTE: School Building + Tree + Walking Students */}
          <g opacity="0.58" transform="translate(0, 114)">
            {/* Distant School Building */}
            <rect x="-4" y="16" width="66" height="62" fill="#9bc7ef" />
            <rect x="2" y="8" width="54" height="10" fill="#7cb2e6" />
            {/* Roof flag */}
            <line x1="44" y1="0" x2="44" y2="12" stroke="#2f6fb5" strokeWidth="1.3" />
            <path d="M 44 1 L 60 4 L 44 8 Z" fill="#2f6fb5" />
            {/* Building Columns & Windows */}
            <rect x="5" y="25" width="9" height="12" rx="1" fill="#e4f2ff" />
            <rect x="19" y="25" width="9" height="12" rx="1" fill="#e4f2ff" />
            <rect x="33" y="25" width="9" height="12" rx="1" fill="#e4f2ff" />
            <rect x="47" y="25" width="9" height="12" rx="1" fill="#e4f2ff" />
            <rect x="5" y="45" width="9" height="12" rx="1" fill="#e4f2ff" />
            <rect x="19" y="45" width="9" height="12" rx="1" fill="#e4f2ff" />
            <rect x="33" y="45" width="9" height="12" rx="1" fill="#e4f2ff" />
            <rect x="47" y="45" width="9" height="12" rx="1" fill="#e4f2ff" />
            {/* Side Wing in Perspective */}
            <polygon points="62,22 86,34 86,86 62,86" fill="#add3f5" />
            <rect x="66" y="34" width="6" height="10" fill="#e4f2ff" />
            <rect x="75" y="39" width="6" height="9" fill="#e4f2ff" />
            <rect x="66" y="52" width="6" height="10" fill="#e4f2ff" />
            <rect x="75" y="56" width="6" height="9" fill="#e4f2ff" />
            {/* Soft Left Foliage */}
            <circle cx="8" cy="70" r="14" fill="#639cd9" opacity="0.65" />
            <circle cx="20" cy="74" r="11" fill="#7db3e8" opacity="0.65" />
          </g>

          {/* Walking Student Silhouettes (Boy & Girl with Backpacks) */}
          <g fill="#0c3a73" opacity="0.86" transform="translate(21, 166)">
            {/* Boy Student */}
            <circle cx="10" cy="6" r="4" />
            <path d="M 6 11 L 14 11 L 15 26 L 13 38 L 10 38 L 9 27 L 6 38 L 3 38 L 5 24 Z" />
            {/* Boy Backpack */}
            <rect x="2" y="12" width="4.5" height="11" rx="2" fill="#082a57" />
            {/* Girl Student */}
            <circle cx="29" cy="9" r="3.6" />
            <path d="M 25.5 13.5 L 32.5 13.5 L 35 28 L 31.5 28 L 32 37 L 29.5 37 L 28.5 28 L 26.5 37 L 24 37 L 25 28 L 23 28 Z" />
            {/* Girl Backpack */}
            <rect x="22" y="14" width="4" height="9.5" rx="1.8" fill="#082a57" />
          </g>

          {/* RIGHT BACKGROUND ILLUSTRATION: Books, Globe & Pencil Cup */}
          <g transform="translate(251, 152)">
            {/* Shadow oval on wave surface */}
            <ellipse cx="32" cy="60" rx="28" ry="3.5" fill="#073170" opacity="0.28" />
            {/* Bottom Green Book */}
            <rect x="0" y="51" width="42" height="8.5" rx="2" fill="#15803d" />
            <rect x="2" y="52.5" width="36" height="5.5" rx="1" fill="#dcfce7" />
            <rect x="0" y="51" width="6" height="8.5" rx="1.5" fill="#166534" />
            {/* Top Red Book */}
            <rect x="4" y="42.5" width="38" height="8.5" rx="2" fill="#dc2626" />
            <rect x="6" y="44" width="32" height="5.5" rx="1" fill="#fee2e2" />
            <rect x="4" y="42.5" width="6" height="8.5" rx="1.5" fill="#991b1b" />
            {/* Brass Globe Stand */}
            <path d="M 16 42.5 L 32 42.5 L 28 39 L 20 39 Z" fill="#b47b16" />
            <rect x="23" y="34" width="2.4" height="5.5" fill="#b47b16" />
            <path
              d="M 24 6 A 14.5 14.5 0 0 1 24 35"
              fill="none"
              stroke="#d49b24"
              strokeWidth="2.2"
            />
            {/* Globe Sphere */}
            <circle cx="24" cy="20.5" r="12.5" fill="#38bdf8" stroke="#0284c7" strokeWidth="0.8" />
            {/* Continents */}
            <path
              d="M 17 14 Q 23 12 26 16 Q 23 20 27 24 Q 22 28 16 24 Q 14 19 17 14 Z"
              fill="#22c55e"
              opacity="0.92"
            />
            <path
              d="M 29 14 Q 34 15 33 21 Q 29 22 29 14 Z"
              fill="#16a34a"
              opacity="0.9"
            />
            {/* Gloss on Globe */}
            <circle cx="19" cy="15" r="3" fill="#ffffff" opacity="0.35" />

            {/* Pencil Cup & Pencils */}
            <g transform="translate(46, 28)">
              {/* Orange Pencil */}
              <polygon points="3,12 5,3 7,12" fill="#fde68a" />
              <polygon points="4.3,5.5 5,3 5.7,5.5" fill="#ea580c" />
              <rect x="3" y="12" width="4" height="8" fill="#f59e0b" />
              {/* Blue Pencil */}
              <polygon points="8,10 10,1 12,10" fill="#fde68a" />
              <polygon points="9.3,3.5 10,1 10.7,3.5" fill="#1d4ed8" />
              <rect x="8" y="10" width="4" height="10" fill="#2563eb" />
              {/* Red Pencil */}
              <polygon points="13,12 15,3 17,12" fill="#fde68a" />
              <polygon points="14.3,5.5 15,3 15.7,5.5" fill="#dc2626" />
              <rect x="13" y="12" width="4" height="8" fill="#ef4444" />
              {/* Blue Holder Cup */}
              <rect x="1" y="18" width="18" height="13.5" rx="2" fill="#1d4ed8" />
              <rect x="2.5" y="19.5" width="4" height="10.5" rx="1" fill="#60a5fa" opacity="0.45" />
            </g>
          </g>

          {/* ROYAL BLUE SWEEPING WAVE BAND BELOW PHOTO ZONE */}
          {/* Subtle gold left edge trim under school feet */}
          <path
            d="M -4 203 Q 78 219 160 207 Q 240 196 328 214 L 328 232 L -4 232 Z"
            fill={`url(#${idGoldH})`}
            opacity="0.95"
          />
          <path
            d="M -4 208 Q 76 223 158 212 Q 242 200 328 217 L 328 262 L -4 262 Z"
            fill={`url(#${idBlueWave})`}
          />
          {/* Glossy blue highlight swoosh */}
          <path
            d="M -4 226 Q 92 246 196 226 Q 272 212 328 224 L 328 262 L -4 262 Z"
            fill="#022052"
            opacity="0.72"
          />

          {/* TOP HEADER NAVY BAND + TOP-RIGHT ARCHITECTURAL VIGNETTE */}
          <path
            d="M 0 0 L 324 0 L 324 90 Q 252 104 162 88 Q 76 74 0 92 Z"
            fill={`url(#${idHeaderNavy})`}
          />

          {/* Top-Right Sliced Campus Building Facade Vignette */}
          <g>
            <path
              d="M 244 0 L 324 0 L 324 68 Q 282 48 244 0 Z"
              fill="#d8ebfc"
              opacity="0.92"
            />
            {/* Sky & Foliage in Vignette */}
            <path d="M 244 0 L 295 0 L 274 28 Z" fill="#1e5c2e" opacity="0.88" />
            <circle cx="272" cy="10" r="14" fill="#236e36" opacity="0.9" />
            <circle cx="288" cy="5" r="11" fill="#2e8544" opacity="0.88" />
            {/* Classic Multi-Storey Building Grid */}
            <polygon points="274,20 324,8 324,62 284,42" fill="#e2e8f0" />
            <polygon points="278,24 324,14 324,52 290,38" fill="#cbd5e1" />
            {/* Building Windows */}
            <rect x="288" y="21" width="7" height="10" fill="#1e3a8a" opacity="0.72" />
            <rect x="299" y="18" width="7" height="10" fill="#1e3a8a" opacity="0.72" />
            <rect x="310" y="15" width="7" height="10" fill="#1e3a8a" opacity="0.72" />
            <rect x="294" y="34" width="7" height="9" fill="#15803d" opacity="0.65" />
            <rect x="305" y="31" width="7" height="9" fill="#15803d" opacity="0.65" />
            <rect x="315" y="28" width="7" height="9" fill="#15803d" opacity="0.65" />
            {/* Gold Diagonal Sweep Separation Line */}
            <path
              d="M 239 -2 Q 277 44 326 67 L 326 73 Q 273 49 233 -2 Z"
              fill={`url(#${idGoldH})`}
            />
          </g>

          {/* Subtle Diagonal Blue Header Gloss */}
          <path
            d="M 135 0 L 238 0 L 285 68 L 190 68 Z"
            fill="#1557b0"
            opacity="0.22"
          />

          {/* Sweeping Gold Edge-to-Edge S-Wave under Header */}
          <path
            d="M -4 88 Q 78 72 162 84 Q 248 97 328 79 L 328 96 Q 246 112 162 98 Q 78 85 -4 102 Z"
            fill={`url(#${idGoldH})`}
          />
          <path
            d="M -4 96 Q 78 80 162 93 Q 248 106 328 89 L 328 95 Q 246 111 162 98 Q 78 85 -4 102 Z"
            fill="#8a5404"
            opacity="0.45"
          />

          {/* Central Gold Banner Plaque ("STUDENT IDENTITY CARD") */}
          <path
            d="M 65 73 Q 162 56 259 73 L 253 97 Q 162 81 71 97 Z"
            fill="#5e3a03"
            opacity="0.45"
          />
          <path
            d="M 66 71 Q 162 54 258 71 L 252 94 Q 162 78 72 94 Z"
            fill={`url(#${idGoldBanner})`}
            stroke="#fff7c2"
            strokeWidth="1"
          />

          {/* Left & Right Gold Laurel Sprigs Flanking Banner */}
          <g fill={`url(#${idGoldV})`} stroke="#7a4c06" strokeWidth="0.45">
            {/* Left Sprig */}
            <path d="M 64 102 Q 52 90 54 71" fill="none" stroke={`url(#${idGoldV})`} strokeWidth="1.5" />
            <ellipse cx="52" cy="73" rx="2.8" ry="5" transform="rotate(-18 52 73)" />
            <ellipse cx="49" cy="80" rx="2.8" ry="5" transform="rotate(-32 49 80)" />
            <ellipse cx="49" cy="88" rx="2.8" ry="5" transform="rotate(-48 49 88)" />
            <ellipse cx="52" cy="95" rx="2.6" ry="4.6" transform="rotate(-62 52 95)" />
            <ellipse cx="59" cy="76" rx="2.5" ry="4.5" transform="rotate(14 59 76)" />
            <ellipse cx="57" cy="84" rx="2.5" ry="4.5" transform="rotate(8 57 84)" />
            <ellipse cx="59" cy="92" rx="2.5" ry="4.5" transform="rotate(-6 59 92)" />
            {/* Right Sprig (Mirrored) */}
            <g transform="translate(324, 0) scale(-1, 1)">
              <path d="M 64 102 Q 52 90 54 71" fill="none" stroke={`url(#${idGoldV})`} strokeWidth="1.5" />
              <ellipse cx="52" cy="73" rx="2.8" ry="5" transform="rotate(-18 52 73)" />
              <ellipse cx="49" cy="80" rx="2.8" ry="5" transform="rotate(-32 49 80)" />
              <ellipse cx="49" cy="88" rx="2.8" ry="5" transform="rotate(-48 49 88)" />
              <ellipse cx="52" cy="95" rx="2.6" ry="4.6" transform="rotate(-62 52 95)" />
              <ellipse cx="59" cy="76" rx="2.5" ry="4.5" transform="rotate(14 59 76)" />
              <ellipse cx="57" cy="84" rx="2.5" ry="4.5" transform="rotate(8 57 84)" />
              <ellipse cx="59" cy="92" rx="2.5" ry="4.5" transform="rotate(-6 59 92)" />
            </g>
          </g>

          {/* LEFT & RIGHT LAUREL BRANCHES FLANKING STUDENT PHOTO FRAME */}
          <g fill={`url(#${idGoldV})`} stroke="#8d5807" strokeWidth="0.4" transform="translate(0, 0)">
            {/* Left Photo Laurel */}
            <path
              d="M 101 206 Q 82 184 86 144"
              fill="none"
              stroke={`url(#${idGoldV})`}
              strokeWidth="1.6"
            />
            <ellipse cx="86" cy="147" rx="3" ry="5.5" transform="rotate(-12 86 147)" />
            <ellipse cx="81" cy="156" rx="3" ry="5.8" transform="rotate(-24 81 156)" />
            <ellipse cx="79" cy="166" rx="3" ry="5.8" transform="rotate(-32 79 166)" />
            <ellipse cx="80" cy="176" rx="3" ry="5.8" transform="rotate(-40 80 176)" />
            <ellipse cx="83" cy="186" rx="2.9" ry="5.5" transform="rotate(-48 83 186)" />
            <ellipse cx="89" cy="196" rx="2.8" ry="5" transform="rotate(-58 89 196)" />
            <ellipse cx="92" cy="153" rx="2.7" ry="5" transform="rotate(18 92 153)" />
            <ellipse cx="90" cy="164" rx="2.7" ry="5" transform="rotate(14 90 164)" />
            <ellipse cx="90" cy="175" rx="2.7" ry="5" transform="rotate(10 90 175)" />
            <ellipse cx="93" cy="186" rx="2.7" ry="5" transform="rotate(4 93 186)" />
            <ellipse cx="97" cy="196" rx="2.6" ry="4.8" transform="rotate(-10 97 196)" />
            {/* Right Photo Laurel (Mirrored) */}
            <g transform="translate(324, 0) scale(-1, 1)">
              <path
                d="M 101 206 Q 82 184 86 144"
                fill="none"
                stroke={`url(#${idGoldV})`}
                strokeWidth="1.6"
              />
              <ellipse cx="86" cy="147" rx="3" ry="5.5" transform="rotate(-12 86 147)" />
              <ellipse cx="81" cy="156" rx="3" ry="5.8" transform="rotate(-24 81 156)" />
              <ellipse cx="79" cy="166" rx="3" ry="5.8" transform="rotate(-32 79 166)" />
              <ellipse cx="80" cy="176" rx="3" ry="5.8" transform="rotate(-40 80 176)" />
              <ellipse cx="83" cy="186" rx="2.9" ry="5.5" transform="rotate(-48 83 186)" />
              <ellipse cx="89" cy="196" rx="2.8" ry="5" transform="rotate(-58 89 196)" />
              <ellipse cx="92" cy="153" rx="2.7" ry="5" transform="rotate(18 92 153)" />
              <ellipse cx="90" cy="164" rx="2.7" ry="5" transform="rotate(14 90 164)" />
              <ellipse cx="90" cy="175" rx="2.7" ry="5" transform="rotate(10 90 175)" />
              <ellipse cx="93" cy="186" rx="2.7" ry="5" transform="rotate(4 93 186)" />
              <ellipse cx="97" cy="196" rx="2.6" ry="4.8" transform="rotate(-10 97 196)" />
            </g>
          </g>

          {/* BOTTOM CURVED GOLD & DARK-NAVY FOOTER WAVE */}
          <path
            d="M -4 484 Q 76 499 166 483 Q 252 468 328 480 L 328 516 L -4 516 Z"
            fill={`url(#${idGoldH})`}
          />
          <path
            d="M -4 489 Q 76 504 166 488 Q 252 473 328 485 L 328 516 L -4 516 Z"
            fill={`url(#${idFooterWave})`}
          />
          <path
            d="M 110 516 Q 210 492 328 494 L 328 516 Z"
            fill="#021536"
            opacity="0.7"
          />
        </g>
      </svg>

      {/* HEADER CONTENT LAYER: Crest + Divider + School Name + Location Pin + Address */}
      <div
        style={{
          position: 'absolute',
          top: '9px',
          left: '11px',
          right: '36px',
          height: '52px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          zIndex: 2,
        }}
      >
        {/* School Crest Circular Badge */}
        <div
          style={{
            width: '50px',
            height: '50px',
            borderRadius: '50%',
            padding: '2px',
            background: 'linear-gradient(135deg, #fff1a6 0%, #d49820 55%, #8f5807 100%)',
            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.35)',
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
              <svg viewBox="0 0 64 64" width="46" height="46">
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

        {/* Thin Vertical Divider */}
        <div
          style={{
            width: '1.2px',
            height: '44px',
            backgroundColor: 'rgba(255, 255, 255, 0.72)',
            flexShrink: 0,
          }}
        />

        {/* School Name + Address */}
        <div style={{ flex: 1, minWidth: 0, paddingTop: '1px' }}>
          <div
            style={{
              color: '#ffffff',
              fontWeight: 900,
              fontSize: schoolFontSize1,
              lineHeight: 1.06,
              letterSpacing: '0.25px',
              textTransform: 'uppercase',
              textShadow: '0 1px 2px rgba(0, 0, 0, 0.35)',
              overflow: 'visible',
            }}
          >
            {schoolLine1}
          </div>
          {schoolLine2 && (
            <div
              style={{
                color: '#ffffff',
                fontWeight: 900,
                fontSize: schoolFontSize2,
                lineHeight: 1.08,
                letterSpacing: '0.2px',
                textTransform: 'uppercase',
                textShadow: '0 1px 2px rgba(0, 0, 0, 0.35)',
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
              gap: '3px',
              marginTop: '3px',
              paddingRight: '18px',
            }}
          >
            {/* Gold Location Pin Icon */}
            <svg
              viewBox="0 0 16 20"
              width="8.5"
              height="10.5"
              style={{ flexShrink: 0, marginTop: '0.5px' }}
            >
              <path
                d="M8 0C3.6 0 0 3.6 0 8c0 5.4 7.1 11.4 7.4 11.7.3.3.9.3 1.2 0C8.9 19.4 16 13.4 16 8c0-4.4-3.6-8-8-8zm0 11a3 3 0 110-6 3 3 0 010 6z"
                fill="#fde047"
              />
            </svg>
            <span
              style={{
                color: '#f1f6fd',
                fontSize: resolvedSchoolAddr.length > 54 ? '7.2px' : '7.7px',
                fontWeight: 600,
                lineHeight: 1.2,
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
          top: '65.5px',
          left: '66px',
          right: '66px',
          height: '21px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 3,
        }}
      >
        <span
          style={{
            color: '#041a40',
            fontWeight: 900,
            fontSize: '11.4px',
            letterSpacing: '0.45px',
            lineHeight: 1.2,
            textTransform: 'uppercase',
            whiteSpace: 'nowrap',
            textShadow: '0 0.5px 0 rgba(255, 255, 255, 0.65)',
          }}
        >
          STUDENT IDENTITY CARD
        </span>
      </div>

      {/* CENTERED SQUIRCLE PHOTO FRAME (Outer Gold -> Inner Dark Navy -> White Mat -> Portrait) */}
      <div
        style={{
          position: 'absolute',
          top: '108px',
          left: '50%',
          transform: 'translateX(-50%)',
          width: '111px',
          height: '111px',
          borderRadius: '15px',
          padding: '2.5px',
          background: 'linear-gradient(145deg, #fff0a3 0%, #e0a72b 50%, #9c6408 100%)',
          boxShadow: '0 4px 12px rgba(4, 24, 62, 0.3)',
          zIndex: 3,
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: '12.5px',
            border: '1.8px solid #092d6e',
            backgroundColor: '#ffffff',
            padding: '2px',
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
              borderRadius: '10px',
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
                <svg viewBox="0 0 64 56" width="44" height="38" style={{ opacity: 0.78 }}>
                  <circle cx="32" cy="18" r="11" fill="#1e40af" opacity="0.22" />
                  <circle cx="32" cy="18" r="9.5" fill="#1e3a8a" opacity="0.82" />
                  <path
                    d="M 12 52 C 12 38 20 32 32 32 C 44 32 52 38 52 52 Z"
                    fill="#1e3a8a"
                    opacity="0.82"
                  />
                </svg>
                <span
                  style={{
                    fontWeight: 900,
                    fontSize: '12px',
                    color: '#092347',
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

      {/* STUDENT FULL NAME & CLASS / SECTION / ADMISSION NO. INSIDE DEEP BLUE WAVE */}
      <div
        style={{
          position: 'absolute',
          top: '219px',
          left: '10px',
          right: '10px',
          height: '38px',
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
            fontWeight: 900,
            fontSize: nameFontSize,
            lineHeight: 1.12,
            letterSpacing: '0.35px',
            textTransform: 'uppercase',
            textShadow: '0 1px 2px rgba(2, 16, 44, 0.55)',
            maxWidth: '100%',
            overflow: 'visible',
          }}
        >
          {displayName}
        </div>
        {subtitleText && (
          <div
            style={{
              color: '#fde68a',
              fontWeight: 800,
              fontSize: subtitleText.length > 34 ? '7.3px' : '8px',
              lineHeight: 1.2,
              letterSpacing: '0.4px',
              marginTop: '1px',
              whiteSpace: 'nowrap',
              overflow: 'visible',
            }}
          >
            {subtitleText}
          </div>
        )}
      </div>

      {/* GOLD-BORDERED WHITE DETAILS BOX (4 Exact Rows: Roll No., DOB, Mobile, Session) */}
      <div
        style={{
          position: 'absolute',
          top: '258px',
          left: '11px',
          right: '11px',
          height: '138px',
          borderRadius: '13px',
          padding: '2px',
          background: 'linear-gradient(135deg, #c98812 0%, #ffe98a 50%, #bd7e0e 100%)',
          boxShadow: '0 4px 12px rgba(5, 25, 60, 0.14)',
          zIndex: 3,
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: '11px',
            backgroundColor: '#f8fbff',
            position: 'relative',
            padding: '7px 12px 7px 8px',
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
              top: '7px',
              bottom: '7px',
              left: '8px',
              width: '93px',
              borderRadius: '8px',
              backgroundColor: '#dceeff',
              zIndex: 0,
            }}
          />

          {/* 4 Structured Info Rows */}
          {[
            {
              key: 'roll',
              label: 'Roll No.',
              value: displayRoll,
              icon: (
                <svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="#ffffff">
                  <path d="M12 3L1 9l11 6 9-4.91V17h2V9L12 3z" />
                  <path d="M5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82z" />
                </svg>
              ),
            },
            {
              key: 'dob',
              label: 'DOB',
              value: displayDob,
              icon: (
                <svg viewBox="0 0 24 24" width="12" height="12" fill="#ffffff">
                  <path d="M19 4h-1V2h-2v2H8V2H6v2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V9h14v11zM7 11h4v4H7zm6 0h4v2h-4zm0 4h4v2h-4z" />
                </svg>
              ),
            },
            {
              key: 'mobile',
              label: 'Mobile',
              value: displayMobile,
              icon: (
                <svg viewBox="0 0 24 24" width="11.5" height="11.5" fill="#ffffff">
                  <path d="M6.62 10.79a15.05 15.05 0 006.59 6.59l2.2-2.2a1 1 0 011.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 011 1V20a1 1 0 01-1 1C10.61 21 3 13.39 3 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.46.57 3.58a1 1 0 01-.24 1.01l-2.21 2.2z" />
                </svg>
              ),
            },
            {
              key: 'session',
              label: 'Session',
              value: displaySession,
              icon: (
                <svg viewBox="0 0 24 24" width="12" height="12" fill="#ffffff">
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
                gridTemplateColumns: '91px 12px 1fr',
                alignItems: 'center',
                height: '27px',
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
                    width: '21px',
                    height: '21px',
                    borderRadius: '5px',
                    backgroundColor: '#093478',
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
                    color: '#091f42',
                    fontWeight: 800,
                    fontSize: '10.8px',
                    lineHeight: 1.25,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {row.label}
                </span>
              </div>

              {/* Colon */}
              <div
                style={{
                  color: '#091f42',
                  fontWeight: 900,
                  fontSize: '12px',
                  textAlign: 'center',
                  lineHeight: 1.2,
                }}
              >
                :
              </div>

              {/* Dynamic Value + Dark Navy Underline */}
              <div
                style={{
                  height: '23px',
                  borderBottom: '1.2px solid #0b2d6b',
                  display: 'flex',
                  alignItems: 'center',
                  paddingLeft: '4px',
                  paddingBottom: '1px',
                  minWidth: 0,
                  overflow: 'visible',
                }}
              >
                <span
                  style={{
                    color: '#071d3b',
                    fontWeight: 800,
                    fontSize: row.value.length > 20 ? '10px' : '11.4px',
                    lineHeight: 1.3,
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
          top: '404px',
          left: '14px',
          right: '14px',
          height: '72px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '6px',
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
            width: '58px',
            borderRadius: '7px',
            border: '1.6px solid #09244d',
            backgroundColor: '#ffffff',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            cursor: openVerificationModal ? 'pointer' : 'default',
            flexShrink: 0,
            boxShadow: '0 2px 6px rgba(6, 28, 61, 0.1)',
          }}
        >
          <div
            style={{
              width: '54px',
              height: '46px',
              padding: '2.5px',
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
                  width: '41px',
                  height: '41px',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            ) : (
              <QrCodeIcon size={24} color="#09244d" />
            )}
          </div>
          <div
            style={{
              width: '100%',
              backgroundColor: '#09244d',
              color: '#ffffff',
              fontSize: '5.5px',
              fontWeight: 900,
              letterSpacing: '0.5px',
              wordSpacing: '1.2px',
              textAlign: 'center',
              padding: '2.5px 2px',
              lineHeight: 1.05,
              whiteSpace: 'nowrap',
            }}
          >
            SCAN TO VERIFY
          </div>
        </div>

        {/* Left Thin Vertical Divider */}
        <div
          style={{
            width: '1px',
            height: '32px',
            backgroundColor: '#93c5fd',
            flexShrink: 0,
          }}
        />

        {/* Center: Red Phone Icon + Emergency Number */}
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
              width: '21px',
              height: '21px',
              borderRadius: '50%',
              backgroundColor: '#dc2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <svg viewBox="0 0 24 24" width="11.5" height="11.5" fill="#ffffff">
              <path d="M6.62 10.79a15.05 15.05 0 006.59 6.59l2.2-2.2a1 1 0 011.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 011 1V20a1 1 0 01-1 1C10.61 21 3 13.39 3 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.46.57 3.58a1 1 0 01-.24 1.01l-2.21 2.2z" />
            </svg>
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                color: '#071d3b',
                fontWeight: 800,
                fontSize: '8.5px',
                lineHeight: 1.15,
                whiteSpace: 'nowrap',
              }}
            >
              Emergency :
            </div>
            <div
              style={{
                color: '#dc2626',
                fontWeight: 900,
                fontSize: resolvedEmergency.length > 12 ? '9.5px' : '11.2px',
                lineHeight: 1.2,
                letterSpacing: '0.1px',
                whiteSpace: 'nowrap',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {resolvedEmergency}
            </div>
          </div>
        </div>

        {/* Right Thin Vertical Divider */}
        <div
          style={{
            width: '1px',
            height: '32px',
            backgroundColor: '#93c5fd',
            flexShrink: 0,
          }}
        />

        {/* Right: Authorised Signatory Block */}
        <div
          style={{
            width: '96px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'flex-end',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              height: '32px',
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
                  maxHeight: '30px',
                  maxWidth: '88px',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            ) : (
              <AuthorisedSignatureSvg
                style={{
                  height: '30px',
                  width: '86px',
                  display: 'block',
                }}
              />
            )}
          </div>
          <div
            style={{
              width: '100%',
              borderTop: '1.4px solid #09244d',
              paddingTop: '3px',
              textAlign: 'center',
            }}
          >
            <span
              style={{
                color: '#071d3b',
                fontWeight: 800,
                fontSize: '6.8px',
                letterSpacing: '0.45px',
                wordSpacing: '1.4px',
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
