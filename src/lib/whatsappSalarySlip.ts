import { supabase, logActivity } from './supabase'

export interface WhatsAppConfig {
  accessToken: string
  phoneNumberId: string
  templateName: string
  templateLang: string
  apiVersion: string
}

export const DEFAULT_WHATSAPP_CONFIG: WhatsAppConfig = {
  accessToken:
    'EAAL9Kq0nIhUBQkrYPn4HpY8CasOk60iUQ2ZC7zvusWdvRtgAaEciO868dB2jVzOen9bO4eRaFzJZBYwwYSPns0TZA2h6FkQariY0HiqfZBG8ZCSRY9s0m8SD6cRWGm4BizMZAUFewhl2z0DcTisO8aAlP0hofPwTo9iCZB216IZCj9YDGNytV67ETkE0H0MKZAgZDZD',
  phoneNumberId: '424616367394916',
  templateName: 'salary_ai',
  templateLang: 'en',
  apiVersion: 'v20.0',
}

const WHATSAPP_CONFIG_STORAGE_KEY = 'sjes_whatsapp_config'
const WHATSAPP_STATUS_STORAGE_KEY = 'sjes_salary_whatsapp_history'

export interface SalarySlipWhatsAppStatus {
  status: 'Sent' | 'Failed'
  timestamp: string
  phone: string
  link?: string
  messageId?: string
  error?: string
  mode?: 'template' | 'document' | 'template+document'
}

export function getWhatsAppConfig(): WhatsAppConfig {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_WHATSAPP_CONFIG }
  }
  try {
    const raw = localStorage.getItem(WHATSAPP_CONFIG_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_WHATSAPP_CONFIG }
    const parsed = JSON.parse(raw)
    return {
      accessToken: String(parsed.accessToken || DEFAULT_WHATSAPP_CONFIG.accessToken).trim(),
      phoneNumberId: String(parsed.phoneNumberId || DEFAULT_WHATSAPP_CONFIG.phoneNumberId).trim(),
      templateName: String(parsed.templateName || DEFAULT_WHATSAPP_CONFIG.templateName).trim(),
      templateLang: String(parsed.templateLang || DEFAULT_WHATSAPP_CONFIG.templateLang).trim(),
      apiVersion: String(parsed.apiVersion || DEFAULT_WHATSAPP_CONFIG.apiVersion).trim(),
    }
  } catch {
    return { ...DEFAULT_WHATSAPP_CONFIG }
  }
}

export function saveWhatsAppConfig(config: Partial<WhatsAppConfig>): WhatsAppConfig {
  const merged: WhatsAppConfig = {
    ...getWhatsAppConfig(),
    ...config,
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.setItem(WHATSAPP_CONFIG_STORAGE_KEY, JSON.stringify(merged))
    } catch {
      // ignore storage quota errors
    }
  }
  return merged
}

export function resetWhatsAppConfig(): WhatsAppConfig {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.removeItem(WHATSAPP_CONFIG_STORAGE_KEY)
    } catch {
      // ignore
    }
  }
  return { ...DEFAULT_WHATSAPP_CONFIG }
}

/**
 * Formats a phone number to WhatsApp Cloud API international format.
 * Adds '91' India country code if exactly 10 digits, matching the school's Apps Script logic.
 */
export function formatWhatsAppPhone(phone: string | number | undefined | null): string {
  let formattedPhone = String(phone || '').replace(/\D/g, '')
  if (formattedPhone.length === 10) {
    formattedPhone = '91' + formattedPhone
  }
  return formattedPhone
}

export function buildSlipHistoryKey(empCode: string, month: string, year: string | number): string {
  return `${String(empCode || 'EMP').trim().toUpperCase()}_${String(month || '').trim().toLowerCase()}_${String(year || '').trim()}`
}

export function getSalarySlipWhatsAppStatus(
  empCode: string,
  month: string,
  year: string | number
): SalarySlipWhatsAppStatus | null {
  if (typeof window === 'undefined' || !window.localStorage) return null
  try {
    const raw = localStorage.getItem(WHATSAPP_STATUS_STORAGE_KEY)
    if (!raw) return null
    const map = JSON.parse(raw) as Record<string, SalarySlipWhatsAppStatus>
    return map[buildSlipHistoryKey(empCode, month, year)] || null
  } catch {
    return null
  }
}

export function saveSalarySlipWhatsAppStatus(
  empCode: string,
  month: string,
  year: string | number,
  record: SalarySlipWhatsAppStatus
): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    const raw = localStorage.getItem(WHATSAPP_STATUS_STORAGE_KEY)
    const map: Record<string, SalarySlipWhatsAppStatus> = raw ? JSON.parse(raw) : {}
    map[buildSlipHistoryKey(empCode, month, year)] = record
    localStorage.setItem(WHATSAPP_STATUS_STORAGE_KEY, JSON.stringify(map))
  } catch {
    // ignore
  }
}

/**
 * Uploads any generated PDF Blob (Salary Slip or Offer Letter) to Supabase Storage ('uploads' bucket)
 * and returns a publicly accessible HTTPS URL for WhatsApp Cloud API delivery.
 */
export async function uploadPdfBlobToSupabaseStorage(
  pdfBlob: Blob,
  folder: 'salary_slips' | 'offer_letters' | string,
  fileName: string
): Promise<{ success: boolean; url?: string; error?: string }> {
  try {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_')
    const cleanFolder = folder.replace(/[^a-zA-Z0-9_-]/g, '_')
    const path = `${cleanFolder}/${Date.now()}_${safeName}`
    const pdfFile = new File([pdfBlob], safeName, { type: 'application/pdf' })

    const tryUploadToBucket = async (bucketName: string) => {
      const { data, error } = await supabase.storage.from(bucketName).upload(path, pdfFile, {
        contentType: 'application/pdf',
        cacheControl: '3600',
        upsert: true,
      })
      if (error) return { error: error.message }
      if (data?.path) {
        const { data: publicUrlData } = supabase.storage.from(bucketName).getPublicUrl(data.path)
        if (publicUrlData?.publicUrl) {
          return { url: publicUrlData.publicUrl }
        }
      }
      return { error: 'Upload completed but public URL could not be generated.' }
    }

    let result = await tryUploadToBucket('uploads')

    // If 'uploads' bucket doesn't exist yet, try auto-creating it or using an existing public bucket
    if (result.error && /bucket not found/i.test(result.error)) {
      try {
        await supabase.storage.createBucket('uploads', { public: true })
        result = await tryUploadToBucket('uploads')
      } catch {
        // ignore if anon key lacks bucket-creation privileges
      }

      if (result.error && /bucket not found/i.test(result.error)) {
        try {
          const { data: buckets } = await supabase.storage.listBuckets()
          const publicBucket = (buckets || []).find((b) => b.public) || buckets?.[0]
          if (publicBucket?.name) {
            result = await tryUploadToBucket(publicBucket.name)
          }
        } catch {
          // ignore
        }
      }
    }

    if (result.url) {
      return { success: true, url: result.url }
    }

    return {
      success: false,
      error: result.error || 'Failed to upload PDF to Supabase Storage.',
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to upload PDF to Supabase Storage.' }
  }
}

export async function uploadSalarySlipPdfToStorage(
  pdfBlob: Blob,
  fileName: string
): Promise<{ success: boolean; url?: string; error?: string }> {
  return uploadPdfBlobToSupabaseStorage(pdfBlob, 'salary_slips', fileName)
}

export async function uploadOfferLetterPdfToStorage(
  pdfBlob: Blob,
  fileName: string
): Promise<{ success: boolean; url?: string; error?: string }> {
  return uploadPdfBlobToSupabaseStorage(pdfBlob, 'offer_letters', fileName)
}

/**
 * Uploads a PDF Blob directly to Meta WhatsApp Cloud API Media endpoint
 * so it can be sent as an actual PDF document attachment.
 */
export async function uploadPdfToWhatsAppMedia(
  pdfBlob: Blob,
  fileName: string,
  config: WhatsAppConfig = getWhatsAppConfig()
): Promise<{ success: boolean; mediaId?: string; error?: string }> {
  try {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_')
    const pdfFile = new File([pdfBlob], safeName, { type: 'application/pdf' })
    const formData = new FormData()
    formData.append('messaging_product', 'whatsapp')
    formData.append('type', 'application/pdf')
    formData.append('file', pdfFile, safeName)

    const mediaUrl = `https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/media`
    const res = await fetch(mediaUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
      },
      body: formData,
    })

    const json = await res.json().catch(() => ({}))
    if (!res.ok || !json.id) {
      const errMsg =
        json?.error?.message || `WhatsApp Media Upload failed (HTTP ${res.status})`
      return { success: false, error: errMsg }
    }

    return { success: true, mediaId: String(json.id) }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to upload PDF to WhatsApp Media API' }
  }
}

export interface SendWhatsAppTemplateParams {
  employeeName: string
  month: string
  year: string | number
  link: string
  phone: string
}

/**
 * Sends a 4-parameter WhatsApp template message (employeeName, month, year, link) via Meta Graph API,
 * matching the school's Apps Script payload structure for both 'salary_ai' and 'offer_letter'.
 */
export async function sendWhatsAppTemplateMessage(
  params: SendWhatsAppTemplateParams & { templateName?: string; moduleLabel?: 'salary_slip' | 'offer_letter' },
  config: WhatsAppConfig = getWhatsAppConfig()
): Promise<{ success: boolean; messageId?: string; error?: string; raw?: any }> {
  const formattedPhone = formatWhatsAppPhone(params.phone)
  if (!formattedPhone || formattedPhone.length < 10) {
    return { success: false, error: 'Valid WhatsApp number is required.' }
  }

  const effectiveTemplate = params.templateName || config.templateName || 'salary_ai'
  const moduleKey = params.moduleLabel || 'salary_slip'
  const actionLabel = moduleKey === 'offer_letter' ? 'Offer Letter' : 'Salary Slip'

  const url = `https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`
  const payload = {
    messaging_product: 'whatsapp',
    to: formattedPhone,
    type: 'template',
    template: {
      name: effectiveTemplate,
      language: { code: config.templateLang || 'en' },
      components: [
        {
          type: 'body',
          parameters: [
            { type: 'text', text: String(params.employeeName) },
            { type: 'text', text: String(params.month) },
            { type: 'text', text: String(params.year) },
            { type: 'text', text: String(params.link) },
          ],
        },
      ],
    },
  }

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    const resJson = await response.json().catch(() => ({}))
    if (response.ok) {
      const messageId = resJson?.messages?.[0]?.id
      await logActivity({
        action: `Sent ${actionLabel} WhatsApp (${effectiveTemplate}) to ${params.employeeName} (${formattedPhone})`,
        module: moduleKey,
        status: 'success',
      }).catch(() => {})
      return { success: true, messageId, raw: resJson }
    }

    const errorMessage =
      resJson?.error?.error_user_msg ||
      resJson?.error?.message ||
      `WhatsApp API failed with HTTP ${response.status}`
    await logActivity({
      action: `Failed ${actionLabel} WhatsApp to ${params.employeeName} (${formattedPhone})`,
      module: moduleKey,
      status: 'failed',
      errorMessage,
    }).catch(() => {})
    return { success: false, error: errorMessage, raw: resJson }
  } catch (err: any) {
    const errorMessage = err?.message || 'Network error calling WhatsApp Cloud API'
    return { success: false, error: errorMessage }
  }
}

export async function sendWhatsAppSalaryTemplate(
  params: SendWhatsAppTemplateParams,
  config: WhatsAppConfig = getWhatsAppConfig()
): Promise<{ success: boolean; messageId?: string; error?: string; raw?: any }> {
  return sendWhatsAppTemplateMessage(
    { ...params, templateName: config.templateName || 'salary_ai', moduleLabel: 'salary_slip' },
    config
  )
}

export async function sendWhatsAppOfferLetterTemplate(
  params: SendWhatsAppTemplateParams,
  config: WhatsAppConfig = getWhatsAppConfig()
): Promise<{ success: boolean; messageId?: string; error?: string; raw?: any }> {
  return sendWhatsAppTemplateMessage(
    { ...params, templateName: 'offer_letter', moduleLabel: 'offer_letter' },
    config
  )
}

/**
 * Sends a PDF document message directly via Meta WhatsApp Cloud API (requires uploaded mediaId or public HTTPS link).
 */
export async function sendWhatsAppDocumentMessage(
  params: {
    phone: string
    mediaId?: string
    link?: string
    fileName: string
    caption?: string
    employeeName?: string
    moduleLabel?: 'salary_slip' | 'offer_letter'
  },
  config: WhatsAppConfig = getWhatsAppConfig()
): Promise<{ success: boolean; messageId?: string; error?: string; raw?: any }> {
  const formattedPhone = formatWhatsAppPhone(params.phone)
  if (!formattedPhone || formattedPhone.length < 10) {
    return { success: false, error: 'Valid employee WhatsApp number is required.' }
  }

  const documentObj: Record<string, string> = {
    filename: params.fileName,
  }
  if (params.mediaId) {
    documentObj.id = params.mediaId
  } else if (params.link) {
    documentObj.link = params.link
  } else {
    return { success: false, error: 'Either mediaId or public PDF link is required.' }
  }
  if (params.caption) {
    documentObj.caption = params.caption
  }

  const url = `https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`
  const payload = {
    messaging_product: 'whatsapp',
    to: formattedPhone,
    type: 'document',
    document: documentObj,
  }

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    const resJson = await response.json().catch(() => ({}))
    if (response.ok) {
      const messageId = resJson?.messages?.[0]?.id
      const modKey = params.moduleLabel || 'salary_slip'
      const labelTxt = modKey === 'offer_letter' ? 'Offer Letter' : 'Salary Slip'
      await logActivity({
        action: `Sent ${labelTxt} PDF document via WhatsApp to ${params.employeeName || formattedPhone}`,
        module: modKey,
        status: 'success',
      }).catch(() => {})
      return { success: true, messageId, raw: resJson }
    }

    const errorMessage =
      resJson?.error?.error_user_msg ||
      resJson?.error?.message ||
      `WhatsApp Document API failed with HTTP ${response.status}`
    return { success: false, error: errorMessage, raw: resJson }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error calling WhatsApp Cloud API' }
  }
}

export function buildWhatsAppWebFallbackUrl(params: {
  phone: string
  employeeName: string
  month: string
  year: string | number
  netSalary: number
  link?: string
}): string {
  const formattedPhone = formatWhatsAppPhone(params.phone)
  const lines = [
    `Dear ${params.employeeName},`,
    `Your Salary Slip for *${params.month} ${params.year}* (Net Payable: ₹${Number(params.netSalary || 0).toLocaleString('en-IN')}) has been generated by St. John's English School.`,
  ]
  if (params.link) {
    lines.push(`Download PDF: ${params.link}`)
  } else {
    lines.push(`Please find your Salary Slip PDF attached.`)
  }
  return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(lines.join('\n'))}`
}
