import React from 'react'
import { createRoot } from 'react-dom/client'
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'
import QRCode from 'qrcode'
import { formatImageUrl } from '../lib/imageUtils'
import { createZipBlob, ZipEntryInput } from '../lib/zipBuilder'
import { StudentIDCardTemplate } from './StudentIDCardTemplate'
import { StandardCardPreview } from './StandardCardPreview'
import { Person, SchoolCardSettings } from './types'

const resolvedDataUrlCache = new Map<string, string>()

/**
 * Safely converts a remote/local image URL to an inline Data URL so html2canvas
 * never suffers from CORS taint errors or broken thumbnails during batch PDF generation.
 * Returns '' if the image cannot be loaded so crisp fallback initials/emblems render cleanly.
 */
export async function resolveImageToDataUrl(rawUrl?: string | null): Promise<string> {
  const formatted = formatImageUrl(rawUrl)
  if (!formatted) return ''
  if (formatted.startsWith('data:')) return formatted
  if (resolvedDataUrlCache.has(formatted)) {
    return resolvedDataUrlCache.get(formatted)!
  }

  const blobToDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve((reader.result as string) || '')
      reader.onerror = () => reject(new Error('FileReader error'))
      reader.readAsDataURL(blob)
    })

  const tryFetch = async (url: string): Promise<string> => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 5500)
    try {
      const res = await fetch(url, { mode: 'cors', signal: controller.signal })
      clearTimeout(timer)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const blob = await res.blob()
      if (!blob || blob.size === 0) throw new Error('Empty blob')
      const dataUrl = await blobToDataUrl(blob)
      if (!dataUrl.startsWith('data:image')) throw new Error('Non-image payload')
      return dataUrl
    } catch (err) {
      clearTimeout(timer)
      throw err
    }
  }

  const candidates: string[] = [formatted]
  if (formatted.startsWith('http')) {
    candidates.push(
      `https://wsrv.nl/?url=${encodeURIComponent(formatted)}&w=600&output=jpg`
    )
    const idMatch =
      formatted.match(/\/d\/([a-zA-Z0-9_-]+)/) ||
      formatted.match(/[?&]id=([a-zA-Z0-9_-]+)/)
    if (idMatch && idMatch[1]) {
      const driveThumb = `https://drive.google.com/thumbnail?id=${idMatch[1]}&sz=w800`
      candidates.push(
        `https://wsrv.nl/?url=${encodeURIComponent(driveThumb)}&w=600&output=jpg`
      )
    }
  }

  for (const candidate of candidates) {
    try {
      const dataUrl = await tryFetch(candidate)
      if (dataUrl) {
        resolvedDataUrlCache.set(formatted, dataUrl)
        return dataUrl
      }
    } catch {
      // Try next candidate
    }
  }

  resolvedDataUrlCache.set(formatted, '')
  return ''
}

export async function generateVerificationQrDataUrl(params: {
  person: Person
  cardType: 'student' | 'employee' | 'escort'
  schoolSettings: SchoolCardSettings
  session: string
  className?: string
  rollNo?: string
  designation?: string
  department?: string
  fatherName?: string
  fatherContact?: string
  motherName?: string
  motherContact?: string
  photoUrl?: string
}): Promise<string> {
  const { person, cardType, schoolSettings, session } = params
  const code = (person.code || person.id || (cardType === 'employee' ? 'EMP' : 'ADM')).trim()
  const name = (person.fullName || 'Member').trim()
  const cls = (params.className ?? person.className ?? '').trim()
  const roll = (params.rollNo ?? person.rollNo ?? '').trim()
  const role =
    cardType === 'escort'
      ? `Escort Pass · Class ${cls} (Roll ${roll})`
      : cardType === 'student'
        ? cls
          ? `Class: ${cls}`
          : 'Student'
        : params.designation || person.designation || 'Faculty / Staff'

  const baseOrigin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://stjohns-school.edu'
  const pathname =
    typeof window !== 'undefined' ? window.location.pathname : '/'

  const queryParamsObj: Record<string, string> = {
    verify: code,
    name,
    type: cardType,
    role,
    dept:
      cardType === 'employee'
        ? params.department || person.department || 'Teaching Staff'
        : 'Student',
    valid: session,
    school: schoolSettings.schoolName || "St. John's English School",
  }

  if (cardType === 'escort') {
    if (params.fatherName) {
      queryParamsObj.father = `${params.fatherName} (${params.fatherContact || 'N/A'})`
    }
    if (params.motherName) {
      queryParamsObj.mother = `${params.motherName} (${params.motherContact || 'N/A'})`
    }
  }

  const rawPhoto = params.photoUrl || person.photoUrl || ''
  if (rawPhoto && !rawPhoto.startsWith('blob:') && !rawPhoto.startsWith('data:')) {
    queryParamsObj.photo = rawPhoto
  }

  const verificationUrl = `${baseOrigin}${pathname}?${new URLSearchParams(queryParamsObj).toString()}`

  try {
    return await QRCode.toDataURL(verificationUrl, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#09233f',
        light: '#ffffff',
      },
    })
  } catch {
    return ''
  }
}

async function waitForImagesAndFonts(container: HTMLElement): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready
    } catch {}
  }

  const imgs = Array.from(container.querySelectorAll('img'))
  await Promise.all(
    imgs.map(async (img) => {
      if (!img.complete) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 2500)
          img.addEventListener(
            'load',
            () => {
              clearTimeout(timer)
              resolve()
            },
            { once: true }
          )
          img.addEventListener(
            'error',
            () => {
              clearTimeout(timer)
              resolve()
            },
            { once: true }
          )
        })
      }
      if (typeof img.decode === 'function') {
        try {
          await img.decode()
        } catch {}
      }
    })
  )
}

export interface RenderCardImageOptions {
  person: Person
  cardType: 'student' | 'employee'
  schoolSettings: SchoolCardSettings
  session: string
  isCustomSignature: boolean
  signatureUrl: string
  // Optional overrides for currently edited active record
  studentName?: string
  admissionNo?: string
  className?: string
  section?: string
  rollNo?: string
  dateOfBirth?: string
  mobile?: string
  designation?: string
  department?: string
  photoUrl?: string
  qrDataUrl?: string
}

/**
 * Renders the exact structured ID card component cleanly off-screen at fixed CR80
 * proportions (324x514 for Student, 324x524 for Staff) with pre-resolved data-URL images
 * and returns a crisp high-DPI PNG data URL matching the on-screen preview 1:1.
 */
export async function renderStructuredCardToPng(
  opts: RenderCardImageOptions
): Promise<string> {
  const {
    person,
    cardType,
    schoolSettings,
    session,
    isCustomSignature,
    signatureUrl,
  } = opts

  const rawPhoto = opts.photoUrl ?? person.photoUrl ?? ''
  const [resolvedLogo, resolvedPhoto, resolvedSig, qrDataUrl] = await Promise.all([
    resolveImageToDataUrl(schoolSettings.logoUrl),
    resolveImageToDataUrl(rawPhoto),
    isCustomSignature && signatureUrl
      ? resolveImageToDataUrl(signatureUrl)
      : Promise.resolve(''),
    opts.qrDataUrl
      ? Promise.resolve(opts.qrDataUrl)
      : generateVerificationQrDataUrl({
          person,
          cardType,
          schoolSettings,
          session,
          className: opts.className ?? person.className,
          rollNo: opts.rollNo ?? person.rollNo,
          designation: opts.designation ?? person.designation,
          department: opts.department ?? person.department,
          photoUrl: rawPhoto,
        }),
  ])

  const cardW = 324
  const cardH = cardType === 'student' ? 514 : 524

  const container = document.createElement('div')
  container.style.position = 'fixed'
  container.style.left = '-14000px'
  container.style.top = '0'
  container.style.width = `${cardW}px`
  container.style.height = `${cardH}px`
  container.style.margin = '0'
  container.style.padding = '0'
  container.style.background = 'transparent'
  container.style.zIndex = '-1'
  container.style.pointerEvents = 'none'
  document.body.appendChild(container)

  const root = createRoot(container)
  try {
    if (cardType === 'student') {
      root.render(
        React.createElement(StudentIDCardTemplate, {
          selected: person,
          studentName: opts.studentName ?? person.fullName,
          admissionNo: opts.admissionNo ?? person.code,
          className: opts.className ?? person.className ?? '',
          section: opts.section ?? person.section ?? '',
          rollNo: opts.rollNo ?? person.rollNo ?? '',
          dateOfBirth: opts.dateOfBirth ?? person.dateOfBirth ?? '',
          mobile: opts.mobile ?? person.mobile ?? '',
          visibleStudentPhoto: resolvedPhoto,
          expiry: session,
          qr: qrDataUrl,
          isCustomSignature,
          visibleSignature: resolvedSig || signatureUrl,
          schoolSettings,
          resolvedLogoOverride: resolvedLogo,
          resolvedPhotoOverride: resolvedPhoto,
        })
      )
    } else {
      root.render(
        React.createElement(StandardCardPreview, {
          cardType: 'employee',
          selected: person,
          studentName: opts.studentName ?? person.fullName,
          admissionNo: opts.admissionNo ?? person.code,
          className: opts.className ?? person.className ?? '',
          designation: opts.designation ?? person.designation ?? '',
          department: opts.department ?? person.department ?? '',
          visibleStudentPhoto: resolvedPhoto,
          expiry: session,
          qr: qrDataUrl,
          isCustomSignature,
          visibleSignature: resolvedSig || signatureUrl,
          schoolSettings: {
            ...schoolSettings,
            logoUrl: resolvedLogo || schoolSettings.logoUrl,
          },
        })
      )
    }

    await new Promise((resolve) => setTimeout(resolve, 60))
    await waitForImagesAndFonts(container)

    const targetEl = (container.firstElementChild as HTMLElement) || container
    const canvas = await html2canvas(targetEl, {
      width: cardW,
      height: cardH,
      scale: 3.5,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      logging: false,
      scrollX: 0,
      scrollY: 0,
    })

    return canvas.toDataURL('image/png')
  } finally {
    root.unmount()
    if (container.parentNode) {
      container.parentNode.removeChild(container)
    }
  }
}

/**
 * Generates an exact CR80 (54mm x 85.6mm) print-ready single ID card PDF blob
 * with zero white margins, zero cropping, and 1:1 preview parity.
 */
export async function generateSingleCardPdfBlob(
  opts: RenderCardImageOptions
): Promise<Blob> {
  const pngDataUrl = await renderStructuredCardToPng(opts)
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [54, 85.6],
    compress: true,
  })
  pdf.addImage(pngDataUrl, 'PNG', 0, 0, 54, 85.6, undefined, 'FAST')
  return pdf.output('blob')
}

/**
 * Captures the live EscortCardPreview DOM node safely into a CR80 (54mm x 85.6mm) PDF blob.
 */
export async function generateEscortCardPdfBlob(
  cardElement: HTMLElement
): Promise<Blob> {
  await waitForImagesAndFonts(cardElement)
  const w = cardElement.offsetWidth || 324
  const h = cardElement.offsetHeight || 524
  const canvas = await html2canvas(cardElement, {
    width: w,
    height: h,
    scale: 3.5,
    useCORS: true,
    allowTaint: true,
    backgroundColor: '#ffffff',
    logging: false,
    imageTimeout: 10000,
    scrollX: 0,
    scrollY: 0,
  })
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [54, 85.6],
    compress: true,
  })
  pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 54, 85.6, undefined, 'FAST')
  return pdf.output('blob')
}

export interface BulkProgressUpdate {
  current: number
  total: number
  currentName: string
}

/**
 * Generates a print-ready A4 PDF sheet containing multiple CR80 ID cards arranged cleanly
 * in a 3 columns x 3 rows grid (9 cards per A4 page, 54mm x 85.6mm each, 8mm spacing,
 * exact page breaks, zero overlapping/cropped cards, and subtle light trim corner marks).
 */
export async function generateBulkA4PdfBlob(
  cards: RenderCardImageOptions[],
  onProgress?: (progress: BulkProgressUpdate) => void
): Promise<Blob> {
  if (cards.length === 0) {
    throw new Error('No records selected for bulk A4 PDF generation')
  }

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  })

  const cardW = 54
  const cardH = 85.6
  const cols = 3
  const rows = 3
  const perPage = cols * rows
  const gapX = 8
  const gapY = 8
  const marginX = (210 - (cols * cardW + (cols - 1) * gapX)) / 2 // 16mm
  const marginY = (297 - (rows * cardH + (rows - 1) * gapY)) / 2 // 12.1mm

  for (let i = 0; i < cards.length; i++) {
    const item = cards[i]
    onProgress?.({
      current: i + 1,
      total: cards.length,
      currentName: item.studentName || item.person.fullName || `Student ${i + 1}`,
    })

    if (i > 0 && i % perPage === 0) {
      pdf.addPage('a4', 'portrait')
    }

    const slotIndex = i % perPage
    const col = slotIndex % cols
    const row = Math.floor(slotIndex / cols)
    const x = marginX + col * (cardW + gapX)
    const y = marginY + row * (cardH + gapY)

    const pngDataUrl = await renderStructuredCardToPng(item)
    pdf.addImage(pngDataUrl, 'PNG', x, y, cardW, cardH, undefined, 'FAST')

    // Subtle crisp corner trim tick marks (outside card boundaries) for scissor/cutter alignment
    pdf.setDrawColor(196, 208, 224)
    pdf.setLineWidth(0.2)
    const tick = 2.2
    // Top-left
    pdf.line(x - tick, y, x - 0.4, y)
    pdf.line(x, y - tick, x, y - 0.4)
    // Top-right
    pdf.line(x + cardW + 0.4, y, x + cardW + tick, y)
    pdf.line(x + cardW, y - tick, x + cardW, y - 0.4)
    // Bottom-left
    pdf.line(x - tick, y + cardH, x - 0.4, y + cardH)
    pdf.line(x, y + cardH + 0.4, x, y + cardH + tick)
    // Bottom-right
    pdf.line(x + cardW + 0.4, y + cardH, x + cardW + tick, y + cardH)
    pdf.line(x + cardW, y + cardH + 0.4, x + cardW, y + cardH + tick)

    // Yield briefly so React progress UI repaints cleanly on large batches
    await new Promise((resolve) => setTimeout(resolve, 10))
  }

  return pdf.output('blob')
}

function sanitizeFileSegment(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

/**
 * Generates individual CR80 PDFs per student/person and bundles them into a single ZIP file.
 */
export async function generateBulkZipBlob(
  cards: RenderCardImageOptions[],
  onProgress?: (progress: BulkProgressUpdate) => void
): Promise<Blob> {
  if (cards.length === 0) {
    throw new Error('No records selected for bulk ZIP generation')
  }

  const zipEntries: ZipEntryInput[] = []
  const usedNames = new Set<string>()

  for (let i = 0; i < cards.length; i++) {
    const item = cards[i]
    const fullName = item.studentName || item.person.fullName || `Student_${i + 1}`
    const code = item.admissionNo || item.person.code || item.person.id || `${i + 1}`
    const cls = item.className || item.person.className || ''

    onProgress?.({
      current: i + 1,
      total: cards.length,
      currentName: fullName,
    })

    const pdfBlob = await generateSingleCardPdfBlob(item)

    const parts = [
      sanitizeFileSegment(code),
      sanitizeFileSegment(fullName),
      cls ? sanitizeFileSegment(cls) : '',
      'ID_Card',
    ].filter(Boolean)

    let filename = `${parts.join('_')}.pdf`
    let suffix = 2
    while (usedNames.has(filename.toLowerCase())) {
      filename = `${parts.join('_')}_${suffix}.pdf`
      suffix++
    }
    usedNames.add(filename.toLowerCase())

    zipEntries.push({
      filename,
      data: pdfBlob,
    })

    await new Promise((resolve) => setTimeout(resolve, 10))
  }

  return createZipBlob(zipEntries)
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}
