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

export type A4SheetLayout = 'id-card-only' | 'dragon-2x5' | 'a4-3x3'

export interface ExportPrintOptions {
  mirror?: boolean
  layout?: A4SheetLayout
}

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
      `https://wsrv.nl/?url=${encodeURIComponent(formatted)}&w=700&output=jpg`
    )
    const idMatch =
      formatted.match(/\/d\/([a-zA-Z0-9_-]+)/) ||
      formatted.match(/[?&]id=([a-zA-Z0-9_-]+)/)
    if (idMatch && idMatch[1]) {
      const driveThumb = `https://drive.google.com/thumbnail?id=${idMatch[1]}&sz=w900`
      candidates.push(
        `https://wsrv.nl/?url=${encodeURIComponent(driveThumb)}&w=700&output=jpg`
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
      width: 360,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#041633',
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

/**
 * Applies optional horizontal mirror (for Inkjet Dragon PVC Sheets) and/or 90-degree
 * counterclockwise rotation (for 2x5 Landscape-slot Dragon Sheets) directly in pixel space
 * so jsPDF placement stays 100% crisp and deterministic.
 */
function transformCardCanvas(
  source: HTMLCanvasElement,
  transform?: { mirror?: boolean; rotateMinus90?: boolean }
): HTMLCanvasElement {
  const mirror = Boolean(transform?.mirror)
  const rotateMinus90 = Boolean(transform?.rotateMinus90)
  if (!mirror && !rotateMinus90) return source

  const out = document.createElement('canvas')
  out.width = rotateMinus90 ? source.height : source.width
  out.height = rotateMinus90 ? source.width : source.height

  const ctx = out.getContext('2d')
  if (!ctx) return source

  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.save()

  if (rotateMinus90 && mirror) {
    // Rotate -90 deg (portrait -> landscape top-left) AND mirror card horizontally along its short axis
    ctx.translate(0, out.height)
    ctx.rotate(-Math.PI / 2)
    ctx.translate(source.width, 0)
    ctx.scale(-1, 1)
  } else if (rotateMinus90) {
    ctx.translate(0, out.height)
    ctx.rotate(-Math.PI / 2)
  } else if (mirror) {
    ctx.translate(out.width, 0)
    ctx.scale(-1, 1)
  }

  ctx.drawImage(source, 0, 0)
  ctx.restore()
  return out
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
 * Captures the exact structured ID card component off-screen at ultra-high print resolution
 * (scale = 5 => ~760 DPI on physical 54mm x 85.6mm CR80 PVC cards) with optional mirror/rotation.
 */
async function renderStructuredCardToCanvas(
  opts: RenderCardImageOptions
): Promise<HTMLCanvasElement> {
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
          squareBleed: true,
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
    return await html2canvas(targetEl, {
      width: cardW,
      height: cardH,
      scale: 5,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      logging: false,
      scrollX: 0,
      scrollY: 0,
    })
  } finally {
    root.unmount()
    if (container.parentNode) {
      container.parentNode.removeChild(container)
    }
  }
}

export async function renderStructuredCardToPng(
  opts: RenderCardImageOptions,
  transform?: { mirror?: boolean; rotateMinus90?: boolean }
): Promise<string> {
  const rawCanvas = await renderStructuredCardToCanvas(opts)
  const finalCanvas = transformCardCanvas(rawCanvas, transform)
  return finalCanvas.toDataURL('image/png')
}

/**
 * Generates an exact CR80 (54mm x 85.6mm) print-ready single ID card PDF blob
 * with zero white margins, zero cropping, high DPI, and optional Inkjet mirror flip.
 */
export async function generateSingleCardPdfBlob(
  opts: RenderCardImageOptions,
  printOpts?: Pick<ExportPrintOptions, 'mirror'>
): Promise<Blob> {
  const pngDataUrl = await renderStructuredCardToPng(opts, {
    mirror: Boolean(printOpts?.mirror),
  })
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
  cardElement: HTMLElement,
  printOpts?: Pick<ExportPrintOptions, 'mirror'>
): Promise<Blob> {
  await waitForImagesAndFonts(cardElement)
  const w = cardElement.offsetWidth || 324
  const h = cardElement.offsetHeight || 524
  const canvas = await html2canvas(cardElement, {
    width: w,
    height: h,
    scale: 5,
    useCORS: true,
    allowTaint: true,
    backgroundColor: '#ffffff',
    logging: false,
    imageTimeout: 10000,
    scrollX: 0,
    scrollY: 0,
  })
  const finalCanvas = transformCardCanvas(canvas, {
    mirror: Boolean(printOpts?.mirror),
  })
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [54, 85.6],
    compress: true,
  })
  pdf.addImage(finalCanvas.toDataURL('image/png'), 'PNG', 0, 0, 54, 85.6, undefined, 'FAST')
  return pdf.output('blob')
}

export interface BulkProgressUpdate {
  current: number
  total: number
  currentName: string
}

/**
 * Generates a print-ready PDF supporting:
 * - 'id-card-only' (default): Exact ID Card Size Only (54mm x 85.6mm per page, 1 card per page, 0 margin)
 * - 'dragon-2x5': Standard 10-card A4 PVC Dragon Sheet (2 cols x 5 rows, 85.6mm x 54mm per card)
 * - 'a4-3x3': Standard 9-card A4 Portrait Sheet (3 cols x 3 rows, 54mm x 85.6mm per card)
 * Supports optional horizontal mirroring for Inkjet PVC transfer film.
 */
export async function generateBulkA4PdfBlob(
  cards: RenderCardImageOptions[],
  onProgress?: (progress: BulkProgressUpdate) => void,
  printOpts?: ExportPrintOptions
): Promise<Blob> {
  if (cards.length === 0) {
    throw new Error('No records selected for bulk PDF generation')
  }

  const layout: A4SheetLayout = printOpts?.layout || 'id-card-only'
  const mirror = Boolean(printOpts?.mirror)

  if (layout === 'id-card-only') {
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [54, 85.6],
      compress: true,
    })

    for (let i = 0; i < cards.length; i++) {
      const item = cards[i]
      onProgress?.({
        current: i + 1,
        total: cards.length,
        currentName: item.studentName || item.person.fullName || `Student ${i + 1}`,
      })

      if (i > 0) {
        pdf.addPage([54, 85.6], 'portrait')
      }

      const pngDataUrl = await renderStructuredCardToPng(item, { mirror })
      pdf.addImage(pngDataUrl, 'PNG', 0, 0, 54, 85.6, undefined, 'FAST')
      await new Promise((resolve) => setTimeout(resolve, 10))
    }

    return pdf.output('blob')
  }

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  })

  const isDragon2x5 = layout === 'dragon-2x5'
  const cardW = isDragon2x5 ? 85.6 : 54
  const cardH = isDragon2x5 ? 54 : 85.6
  const cols = isDragon2x5 ? 2 : 3
  const rows = isDragon2x5 ? 5 : 3
  const perPage = cols * rows
  const gapX = 8
  const gapY = isDragon2x5 ? 3.5 : 8
  const marginX = (210 - (cols * cardW + (cols - 1) * gapX)) / 2 // 15.4mm (2x5) or 16mm (3x3)
  const marginY = (297 - (rows * cardH + (rows - 1) * gapY)) / 2 // 6.5mm (2x5) or 12.1mm (3x3)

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

    const pngDataUrl = await renderStructuredCardToPng(item, {
      mirror,
      rotateMinus90: isDragon2x5,
    })
    pdf.addImage(pngDataUrl, 'PNG', x, y, cardW, cardH, undefined, 'FAST')

    // Subtle crisp corner trim tick marks (outside card boundaries) for scissor/die-cutter alignment
    pdf.setDrawColor(175, 190, 210)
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
  onProgress?: (progress: BulkProgressUpdate) => void,
  printOpts?: Pick<ExportPrintOptions, 'mirror'>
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

    const pdfBlob = await generateSingleCardPdfBlob(item, printOpts)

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
