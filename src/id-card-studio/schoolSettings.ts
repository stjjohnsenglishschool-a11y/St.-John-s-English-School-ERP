import { supabase } from '../lib/supabase'
import { SCHOOL_LOGO } from './constants'
import { SchoolCardSettings } from './types'

export const DEFAULT_SCHOOL_SETTINGS: SchoolCardSettings = {
  schoolName: "St. John's English School",
  schoolAddress: 'T.N. Mukherjee Road, Dankuni, Hooghly - W.B. 712311',
  emergencyPhone: '9674368297',
  logoUrl: SCHOOL_LOGO,
}

function formatSchoolAddress(raw: {
  address?: string | null
  city?: string | null
  state?: string | null
  pincode?: string | null
  pin_code?: string | null
}): string {
  const addr = (raw.address || '').trim()
  const city = (raw.city || '').trim()
  const state = (raw.state || '').trim()
  const pin = (raw.pincode || raw.pin_code || '').trim()

  if (!addr) {
    return DEFAULT_SCHOOL_SETTINGS.schoolAddress
  }

  // If the database address already contains T.N. Mukherjee Road and city/pin, format cleanly
  const lowerAddr = addr.toLowerCase()
  const parts: string[] = [addr]

  if (city && !lowerAddr.includes(city.toLowerCase())) {
    parts.push(city)
  }

  const stateShort =
    state.toLowerCase() === 'west bengal' ? 'W.B.' : state
  if (
    state &&
    !lowerAddr.includes(state.toLowerCase()) &&
    !lowerAddr.includes('w.b')
  ) {
    if (pin && !lowerAddr.includes(pin)) {
      parts.push(`${stateShort} ${pin}`)
    } else {
      parts.push(stateShort)
    }
  } else if (pin && !lowerAddr.includes(pin)) {
    parts.push(pin)
  }

  if (addr.includes('712311') && lowerAddr.includes('hooghly')) {
    return addr.replace(/Hooghly\s*,?\s*(?:-?\s*W\.?B\.?\s*)?712311/i, 'Hooghly - W.B. 712311')
  }

  return parts
    .join(', ')
    .replace(/Hooghly\s+(\d{6})$/i, 'Hooghly - W.B. $1')
}

function cleanPhone(raw?: string | null): string {
  const val = (raw || '').trim()
  return val || DEFAULT_SCHOOL_SETTINGS.emergencyPhone
}

function readLocalSchoolProfile(): Partial<SchoolCardSettings> | null {
  try {
    const raw = localStorage.getItem('sjes_school_profile')
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const addr = formatSchoolAddress(parsed)
    return {
      schoolName: (parsed.school_name || parsed.name || '').trim() || undefined,
      schoolAddress:
        addr && !addr.includes('Park Street / Central Avenue')
          ? addr
          : undefined,
      emergencyPhone: (parsed.phone || '').trim() || undefined,
      logoUrl: (parsed.logo_url || '').trim() || undefined,
    }
  } catch {
    return null
  }
}

export async function loadSchoolCardSettings(): Promise<SchoolCardSettings> {
  const localProfile = readLocalSchoolProfile()
  const fallback: SchoolCardSettings = {
    schoolName: localProfile?.schoolName || DEFAULT_SCHOOL_SETTINGS.schoolName,
    schoolAddress:
      localProfile?.schoolAddress || DEFAULT_SCHOOL_SETTINGS.schoolAddress,
    emergencyPhone:
      localProfile?.emergencyPhone || DEFAULT_SCHOOL_SETTINGS.emergencyPhone,
    logoUrl: localProfile?.logoUrl || DEFAULT_SCHOOL_SETTINGS.logoUrl,
  }

  if (!supabase) return fallback

  try {
    const { data: schoolData, error: sErr } = await supabase
      .from('schools')
      .select('name,address,city,state,pincode,phone')
      .limit(1)
      .maybeSingle()

    if (schoolData && !sErr) {
      return {
        schoolName:
          (schoolData.name || '').trim() || DEFAULT_SCHOOL_SETTINGS.schoolName,
        schoolAddress: formatSchoolAddress(schoolData),
        emergencyPhone: cleanPhone(schoolData.phone),
        logoUrl: fallback.logoUrl || SCHOOL_LOGO,
      }
    }

    const { data: masterData, error: mErr } = await supabase
      .from('school_master')
      .select('school_name,address,city,state,pin_code,phone,logo_url')
      .limit(1)
      .maybeSingle()

    if (masterData && !mErr) {
      return {
        schoolName:
          (masterData.school_name || '').trim() ||
          DEFAULT_SCHOOL_SETTINGS.schoolName,
        schoolAddress: formatSchoolAddress(masterData),
        emergencyPhone: cleanPhone(masterData.phone),
        logoUrl: (masterData.logo_url || '').trim() || fallback.logoUrl,
      }
    }
  } catch {
    // Silent fallback to local profile/defaults
  }

  return fallback
}
