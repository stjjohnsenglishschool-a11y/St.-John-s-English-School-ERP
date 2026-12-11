import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Camera,
  CheckSquare,
  Download,
  FileArchive,
  FileSpreadsheet,
  GraduationCap,
  Layers,
  Loader2,
  Printer,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Square,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react'
import {
  supabase,
  logActivity,
  uploadToSupabaseStorage,
  resilientUpsert,
} from './lib/supabase'
import {
  isInactiveOrExitedEmployee,
  isInactiveOrExitedStudent,
} from './lib/statusRules'
import { getCurrentAcademicYear } from './lib/academicYear'
import { DEFAULT_SIGNATORY_SVG } from './lib/signatureData'
import DigitalVerificationModal, {
  VerificationData,
} from './components/DigitalVerificationModal'
import QRScannerModal from './components/QRScannerModal'

import { Person, SchoolCardSettings } from './id-card-studio/types'
import {
  DEFAULT_SCHOOL_SETTINGS,
  loadSchoolCardSettings,
} from './id-card-studio/schoolSettings'
import {
  A4SheetLayout,
  BulkProgressUpdate,
  generateBulkA4PdfBlob,
  generateBulkZipBlob,
  generateEscortCardPdfBlob,
  generateSingleCardPdfBlob,
  generateVerificationQrDataUrl,
  RenderCardImageOptions,
  triggerBlobDownload,
} from './id-card-studio/cardExport'
import { EscortFormFields } from './id-card-studio/EscortFormFields'
import { StandardFormFields } from './id-card-studio/StandardFormFields'
import { SignatoryCustomizer } from './id-card-studio/SignatoryCustomizer'
import { EscortCardPreview } from './id-card-studio/EscortCardPreview'
import { StandardCardPreview } from './id-card-studio/StandardCardPreview'

export type { Person }

type SearchFieldScope =
  | 'all'
  | 'name'
  | 'student_id'
  | 'admission_no'
  | 'class_name'
  | 'section'
  | 'roll_no'

const CLASS_ORDER = [
  'PG',
  'PRE-NURSERY',
  'NURSERY',
  'LKG',
  'UKG',
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
]

function classSortRank(rawClass: string): number {
  const norm = rawClass.trim().toUpperCase().replace(/^CLASS\s+/, '')
  const idx = CLASS_ORDER.indexOf(norm)
  return idx >= 0 ? idx : 100 + norm.charCodeAt(0)
}

function getDefaultSessionLabel(): string {
  const current = getCurrentAcademicYear() // e.g. 2026-27
  return current.replace(/^(\d{4})-(\d{2})$/, '$1 - $2')
}

export default function IDCardStudio({
  setToast,
  onUploadCsv,
  initialType,
}: {
  setToast: (message: string) => void
  onUploadCsv: () => void
  initialType?: 'student' | 'employee' | 'escort'
}) {
  const [cardType, setCardType] = useState<'student' | 'employee' | 'escort'>(
    initialType || 'student'
  )

  useEffect(() => {
    if (initialType) {
      setCardType(initialType)
    }
  }, [initialType])

  const [escortActiveTab, setEscortActiveTab] = useState<
    'all' | 'student' | 'father' | 'mother'
  >('all')

  const [people, setPeople] = useState<Person[]>([])
  const [loadingRecords, setLoadingRecords] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set())

  // Search & Filtering
  const [searchQuery, setSearchQuery] = useState('')
  const [searchScope, setSearchScope] = useState<SearchFieldScope>('all')
  const [classFilter, setClassFilter] = useState('ALL')
  const [sectionFilter, setSectionFilter] = useState('ALL')

  // School settings from database / local settings
  const [schoolSettings, setSchoolSettings] = useState<SchoolCardSettings>(
    DEFAULT_SCHOOL_SETTINGS
  )

  // Editable form state for active card
  const [studentName, setStudentName] = useState('')
  const [admissionNo, setAdmissionNo] = useState('')
  const [className, setClassName] = useState('')
  const [section, setSection] = useState('')
  const [rollNo, setRollNo] = useState('')
  const [dateOfBirth, setDateOfBirth] = useState('')
  const [mobile, setMobile] = useState('')
  const [designation, setDesignation] = useState('')
  const [department, setDepartment] = useState('')
  const [photoUrl, setPhotoUrl] = useState('')
  const [photoPreview, setPhotoPreview] = useState('')

  // Parent / Escort fields
  const [fatherName, setFatherName] = useState('')
  const [fatherContact, setFatherContact] = useState('')
  const [fatherPhotoUrl, setFatherPhotoUrl] = useState('')
  const [fatherPhotoPreview, setFatherPhotoPreview] = useState('')

  const [motherName, setMotherName] = useState('')
  const [motherContact, setMotherContact] = useState('')
  const [motherPhotoUrl, setMotherPhotoUrl] = useState('')
  const [motherPhotoPreview, setMotherPhotoPreview] = useState('')

  // Signatory & Validation
  const [signatureUrl, setSignatureUrl] = useState<string>(DEFAULT_SIGNATORY_SVG)
  const [signaturePreview, setSignaturePreview] = useState('')
  const [expiry, setExpiry] = useState<string>(getDefaultSessionLabel)
  const [qr, setQr] = useState('')
  const [busy, setBusy] = useState(false)
  const [bulkProgress, setBulkProgress] = useState<BulkProgressUpdate | null>(null)
  const [sheetLayout, setSheetLayout] = useState<A4SheetLayout>('id-card-only')
  const [mirrorPrint, setMirrorPrint] = useState(false)
  const [activeEditorOpen, setActiveEditorOpen] = useState(false)
  const [uploadingTarget, setUploadingTarget] = useState<
    'student' | 'father' | 'mother' | null
  >(null)
  const [verificationModalData, setVerificationModalData] =
    useState<VerificationData | null>(null)
  const [isScannerOpen, setIsScannerOpen] = useState(false)

  const cardRef = useRef<HTMLDivElement>(null)
  const studentFileRef = useRef<HTMLInputElement>(null)
  const fatherFileRef = useRef<HTMLInputElement>(null)
  const motherFileRef = useRef<HTMLInputElement>(null)

  // Load dynamic school settings
  useEffect(() => {
    loadSchoolCardSettings()
      .then((settings) => setSchoolSettings(settings))
      .catch(() => {})
  }, [])

  // Load student or staff records from Supabase (with localStorage fallback if offline)
  const fetchDirectory = useCallback(async () => {
    setLoadingRecords(true)
    setLoadError(null)
    try {
      if (cardType === 'student' || cardType === 'escort') {
        let rawStudents: any[] = []
        let escortRows: any[] = []

        if (supabase) {
          const [studentsRes, escortRes] = await Promise.all([
            supabase
              .from('student_master')
              .select(
                'student_id,admission_no,roll_no,academic_year,class_name,section,full_name,date_of_birth,gender,blood_group,mobile_primary,student_email,student_photo_url,father_name,father_mobile,father_whatsapp,mother_name,mother_mobile,mother_whatsapp,emergency_contact_name,emergency_contact_phone,address,permanent_address,document_url,student_status,is_active'
              )
              .order('full_name'),
            supabase.from('escort_card').select('*'),
          ])

          if (studentsRes.error) {
            throw new Error(studentsRes.error.message)
          }
          rawStudents = studentsRes.data || []
          escortRows = escortRes.data || []
        }

        let allExtra: Record<string, any> = {}
        try {
          allExtra = JSON.parse(
            localStorage.getItem('sjes_escort_cards_extra') || '{}'
          )
        } catch {}

        let localMasterList: any[] = []
        try {
          const cached =
            localStorage.getItem('sjes_table_student_master') ||
            localStorage.getItem('sjes_table_students')
          if (cached) localMasterList = JSON.parse(cached)
        } catch {}

        if (rawStudents.length === 0 && localMasterList.length > 0) {
          rawStudents = localMasterList
        }

        const list: Person[] = rawStudents
          .filter((s) => !isInactiveOrExitedStudent(s))
          .map((s) => {
            const extra =
              allExtra[s.student_id] ||
              allExtra[s.admission_no] ||
              allExtra[s.full_name] ||
              {}

            const localMatch = localMasterList.find(
              (lm: any) =>
                (lm.admission_no && lm.admission_no === s.admission_no) ||
                (lm.student_id && lm.student_id === s.student_id) ||
                (lm.full_name && lm.full_name === s.full_name)
            )

            const fatherEscort = escortRows.find(
              (er: any) =>
                er.student_name?.toLowerCase() === s.full_name?.toLowerCase() &&
                er.relation?.toLowerCase() === 'father'
            )
            const motherEscort = escortRows.find(
              (er: any) =>
                er.student_name?.toLowerCase() === s.full_name?.toLowerCase() &&
                er.relation?.toLowerCase() === 'mother'
            )

            let docParsed: any = {}
            if (
              s.document_url &&
              typeof s.document_url === 'string' &&
              s.document_url.startsWith('{')
            ) {
              try {
                docParsed = JSON.parse(s.document_url)
              } catch {}
            }

            const resolvedClass = (s.class_name || localMatch?.class_name || '').trim()
            const resolvedSection = (s.section || localMatch?.section || '').trim()

            return {
              id: String(s.student_id || s.admission_no || s.full_name),
              code: String(s.admission_no || s.student_id || ''),
              fullName: String(s.full_name || '').trim(),
              secondaryInfo: resolvedClass
                ? resolvedSection
                  ? `${resolvedClass} (${resolvedSection})`
                  : resolvedClass
                : undefined,
              dateOfBirth: s.date_of_birth || localMatch?.date_of_birth || '',
              mobile:
                s.mobile_primary ||
                s.father_mobile ||
                s.mother_mobile ||
                localMatch?.mobile_primary ||
                '',
              photoUrl:
                extra.studentPhotoUrl ||
                s.student_photo_url ||
                localMatch?.student_photo_url ||
                '',
              type: 'student',
              className: resolvedClass,
              section: resolvedSection,
              rollNo: s.roll_no != null ? String(s.roll_no) : '',
              bloodGroup: s.blood_group || localMatch?.blood_group || '',
              gender: s.gender || localMatch?.gender || '',
              address:
                s.address ||
                s.permanent_address ||
                localMatch?.address ||
                '',
              academicYear: s.academic_year || localMatch?.academic_year || '',
              emergencyPhone:
                s.emergency_contact_phone ||
                s.mobile_primary ||
                s.father_mobile ||
                '',
              fatherName:
                extra.fatherName ||
                s.father_name ||
                fatherEscort?.escort_name ||
                localMatch?.father_name ||
                '',
              fatherContact:
                extra.fatherContact ||
                s.father_mobile ||
                s.father_whatsapp ||
                fatherEscort?.mobile ||
                localMatch?.father_mobile ||
                '',
              fatherPhotoUrl:
                extra.fatherPhotoUrl ||
                extra.father_photo_url ||
                fatherEscort?.photo_url ||
                docParsed.father_photo_url ||
                docParsed.fatherPhotoUrl ||
                localMatch?.father_photo_url ||
                '',
              motherName:
                extra.motherName ||
                s.mother_name ||
                motherEscort?.escort_name ||
                localMatch?.mother_name ||
                '',
              motherContact:
                extra.motherContact ||
                s.mother_mobile ||
                s.mother_whatsapp ||
                motherEscort?.mobile ||
                localMatch?.mother_mobile ||
                '',
              motherPhotoUrl:
                extra.motherPhotoUrl ||
                extra.mother_photo_url ||
                motherEscort?.photo_url ||
                docParsed.mother_photo_url ||
                docParsed.motherPhotoUrl ||
                localMatch?.mother_photo_url ||
                '',
            }
          })

        setPeople(list)
        setCheckedIds(new Set())
        setSelectedId((prev) =>
          prev && list.some((p) => p.id === prev) ? prev : list[0]?.id || ''
        )
      } else {
        if (!supabase) {
          setPeople([])
          setLoadingRecords(false)
          return
        }
        const { data, error } = await supabase
          .from('employee_master')
          .select(
            'emp_id,emp_code,first_name,last_name,designation,department,mobile_primary,employee_photo_url,employment_status,is_active'
          )
          .order('first_name')

        if (error) throw new Error(error.message)

        const list: Person[] = (data || [])
          .filter((e) => !isInactiveOrExitedEmployee(e))
          .map((e) => ({
            id: e.emp_id,
            code: e.emp_code,
            fullName: `${e.first_name || ''} ${e.last_name || ''}`.trim(),
            secondaryInfo: e.designation || e.department,
            mobile: e.mobile_primary,
            photoUrl: e.employee_photo_url,
            type: 'employee',
            designation: e.designation,
            department: e.department,
          }))

        setPeople(list)
        setCheckedIds(new Set())
        setSelectedId((prev) =>
          prev && list.some((p) => p.id === prev) ? prev : list[0]?.id || ''
        )
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to load records from database'
      setLoadError(msg)
      setToast(msg)
    } finally {
      setLoadingRecords(false)
    }
  }, [cardType, setToast])

  useEffect(() => {
    setSearchQuery('')
    setSearchScope('all')
    setClassFilter('ALL')
    setSectionFilter('ALL')
    fetchDirectory()
  }, [fetchDirectory])

  // Unique sorted Class and Section filter options
  const availableClasses = useMemo(() => {
    const set = new Set<string>()
    people.forEach((p) => {
      if (p.className) set.add(p.className.trim())
    })
    return Array.from(set).sort((a, b) => {
      const diff = classSortRank(a) - classSortRank(b)
      return diff !== 0 ? diff : a.localeCompare(b)
    })
  }, [people])

  const availableSections = useMemo(() => {
    const set = new Set<string>()
    people.forEach((p) => {
      if (classFilter === 'ALL' || (p.className || '').trim() === classFilter) {
        if (p.section) set.add(p.section.trim())
      }
    })
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [people, classFilter])

  // Real-time case-insensitive combined search + Class/Section filters
  const filteredPeople = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return people.filter((p) => {
      if (
        classFilter !== 'ALL' &&
        (p.className || '').trim().toLowerCase() !== classFilter.toLowerCase()
      ) {
        return false
      }
      if (
        sectionFilter !== 'ALL' &&
        (p.section || '').trim().toLowerCase() !== sectionFilter.toLowerCase()
      ) {
        return false
      }
      if (!q) return true

      const nameMatch = (p.fullName || '').toLowerCase().includes(q)
      const idMatch = (p.id || '').toLowerCase().includes(q)
      const admMatch = (p.code || '').toLowerCase().includes(q)
      const clsMatch = (p.className || '').toLowerCase().includes(q)
      const secMatch = (p.section || '').toLowerCase().includes(q)
      const rollMatch = (p.rollNo || '').toLowerCase().includes(q)
      const staffMatch =
        (p.designation || '').toLowerCase().includes(q) ||
        (p.department || '').toLowerCase().includes(q)

      switch (searchScope) {
        case 'name':
          return nameMatch
        case 'student_id':
          return idMatch
        case 'admission_no':
          return admMatch
        case 'class_name':
          return clsMatch
        case 'section':
          return secMatch
        case 'roll_no':
          return rollMatch
        case 'all':
        default:
          return (
            nameMatch ||
            idMatch ||
            admMatch ||
            clsMatch ||
            secMatch ||
            rollMatch ||
            staffMatch
          )
      }
    })
  }, [people, searchQuery, searchScope, classFilter, sectionFilter])

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    searchScope !== 'all' ||
    classFilter !== 'ALL' ||
    sectionFilter !== 'ALL'

  const resetFilters = () => {
    setSearchQuery('')
    setSearchScope('all')
    setClassFilter('ALL')
    setSectionFilter('ALL')
  }

  const selected = useMemo(
    () => people.find((p) => p.id === selectedId),
    [people, selectedId]
  )

  useEffect(() => {
    if (selected) {
      setStudentName(selected.fullName || '')
      setAdmissionNo(selected.code || '')
      setClassName(selected.className || '')
      setSection(selected.section || '')
      setRollNo(selected.rollNo || '')
      setDateOfBirth(selected.dateOfBirth || '')
      setMobile(
        selected.mobile ||
          selected.fatherContact ||
          selected.motherContact ||
          ''
      )
      setDesignation(selected.designation || '')
      setDepartment(selected.department || '')
      setPhotoUrl(selected.photoUrl || '')
      setPhotoPreview('')
      if (selected.academicYear) {
        setExpiry(
          selected.academicYear.replace(/^(\d{4})-(\d{2})$/, '$1 - $2')
        )
      }

      let extra: any = null
      try {
        const allExtra = JSON.parse(
          localStorage.getItem('sjes_escort_cards_extra') || '{}'
        )
        extra =
          allExtra[selected.id] ||
          allExtra[selected.code] ||
          allExtra[selected.fullName] ||
          {}
      } catch {}

      setFatherName(extra?.fatherName || selected.fatherName || '')
      setFatherContact(extra?.fatherContact || selected.fatherContact || '')
      setFatherPhotoUrl(
        extra?.fatherPhotoUrl ||
          extra?.father_photo_url ||
          selected.fatherPhotoUrl ||
          ''
      )
      setFatherPhotoPreview('')

      setMotherName(extra?.motherName || selected.motherName || '')
      setMotherContact(extra?.motherContact || selected.motherContact || '')
      setMotherPhotoUrl(
        extra?.motherPhotoUrl ||
          extra?.mother_photo_url ||
          selected.motherPhotoUrl ||
          ''
      )
      setMotherPhotoPreview('')
    }
  }, [selected])

  const visibleStudentPhoto = photoPreview || photoUrl
  const visibleFatherPhoto = fatherPhotoPreview || fatherPhotoUrl
  const visibleMotherPhoto = motherPhotoPreview || motherPhotoUrl

  const isCustomSignature = Boolean(
    signaturePreview ||
      (signatureUrl &&
        signatureUrl !== DEFAULT_SIGNATORY_SVG &&
        !signatureUrl.startsWith('data:image/svg+xml'))
  )
  const visibleSignature =
    signaturePreview || signatureUrl || DEFAULT_SIGNATORY_SVG

  // Generate Live Web Verification QR Code for active previewed record
  useEffect(() => {
    if (!selected) {
      setQr('')
      return
    }
    let active = true
    generateVerificationQrDataUrl({
      person: {
        ...selected,
        fullName: studentName || selected.fullName,
        code: admissionNo || selected.code,
        className,
        section,
        rollNo,
        mobile,
        photoUrl: visibleStudentPhoto,
      },
      cardType,
      schoolSettings,
      session: expiry,
      className,
      rollNo,
      designation,
      department,
      fatherName,
      fatherContact,
      motherName,
      motherContact,
      photoUrl: visibleStudentPhoto,
    }).then((dataUrl) => {
      if (active) setQr(dataUrl)
    })
    return () => {
      active = false
    }
  }, [
    selected,
    studentName,
    admissionNo,
    cardType,
    className,
    section,
    rollNo,
    mobile,
    designation,
    department,
    expiry,
    visibleStudentPhoto,
    fatherName,
    fatherContact,
    motherName,
    motherContact,
    schoolSettings,
  ])

  const openVerificationModal = () => {
    if (!selected) {
      setToast('Select a student or staff profile first')
      return
    }
    const code = admissionNo || selected.code || selected.id
    const name = studentName || selected.fullName
    const role =
      cardType === 'escort'
        ? `Escort Pass · Class ${className || '—'} (Roll ${rollNo || '—'})`
        : cardType === 'student'
          ? className
            ? `Class: ${className}${section ? ` (${section})` : ''}`
            : 'Student'
          : designation || 'Faculty / Staff'

    setVerificationModalData({
      code,
      name,
      type: cardType,
      role,
      department:
        department ||
        (cardType === 'employee' ? 'Teaching Staff' : undefined),
      className: className || undefined,
      section: section || selected.section || undefined,
      rollNo: rollNo || selected.rollNo || undefined,
      validUntil: expiry,
      school: schoolSettings.schoolName,
      photoUrl: visibleStudentPhoto || selected.photoUrl || undefined,
      verifiedAt: new Date().toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
      dbId: selected.id,
      bloodGroup: selected.bloodGroup || undefined,
      dob: dateOfBirth || selected.dateOfBirth || undefined,
      gender: selected.gender || undefined,
      mobile:
        mobile ||
        selected.mobile ||
        fatherContact ||
        motherContact ||
        undefined,
      fatherName: fatherName || selected.fatherName || undefined,
      motherName: motherName || selected.motherName || undefined,
      address: selected.address || schoolSettings.schoolAddress,
      academicYear: selected.academicYear || expiry,
      status:
        cardType === 'escort'
          ? 'Active & Authorized Escort Pass'
          : 'Active Verified Identity Card',
      emergencyContact: schoolSettings.emergencyPhone,
    })
  }

  const handleScanVerified = (data: VerificationData) => {
    setVerificationModalData(data)
  }

  const handleSelectPersonFromScan = (
    type: 'student' | 'employee',
    id: string
  ) => {
    if (type !== cardType && (cardType !== 'escort' || type !== 'student')) {
      setCardType(type)
    }
    setSelectedId(id)
    setToast(`Loaded profile for ${type === 'student' ? 'Student' : 'Staff'}`)
  }

  // Upload handler supporting student, father, or mother photos
  const handlePhotoUploadFor = async (
    target: 'student' | 'father' | 'mother',
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    if (!file) return

    const objectUrl = URL.createObjectURL(file)
    if (target === 'student') setPhotoPreview(objectUrl)
    else if (target === 'father') setFatherPhotoPreview(objectUrl)
    else if (target === 'mother') setMotherPhotoPreview(objectUrl)

    setUploadingTarget(target)
    try {
      const publicUrl = await uploadToSupabaseStorage(
        file,
        'school-documents',
        target === 'student' ? 'students' : 'parents'
      )
      if (target === 'student') {
        setPhotoUrl(publicUrl)
        setToast('Student photo uploaded successfully')
      } else if (target === 'father') {
        setFatherPhotoUrl(publicUrl)
        setToast('Father photo uploaded successfully')
      } else if (target === 'mother') {
        setMotherPhotoUrl(publicUrl)
        setToast('Mother photo uploaded successfully')
      }
    } catch {
      setToast('Photo preview loaded locally')
    } finally {
      setUploadingTarget(null)
    }
  }

  const handleSignatureUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (e) => {
      const dataUrl = (e.target?.result as string) || ''
      setSignaturePreview(dataUrl)
      setSignatureUrl(dataUrl)
      setToast('Custom signature loaded for Authorised Signatory')
    }
    reader.readAsDataURL(file)
  }

  const resetSignature = () => {
    setSignaturePreview('')
    setSignatureUrl(DEFAULT_SIGNATORY_SVG)
    setToast('Reset to default Authorised Signatory')
  }

  // Build RenderCardImageOptions for a person (merging active manual edits if person matches selectedId)
  const buildCardOptionsForPerson = useCallback(
    (person: Person): RenderCardImageOptions => {
      const isEditingThis = selected && person.id === selected.id
      return {
        person,
        cardType: cardType === 'employee' ? 'employee' : 'student',
        schoolSettings,
        session:
          isEditingThis
            ? expiry
            : person.academicYear
              ? person.academicYear.replace(/^(\d{4})-(\d{2})$/, '$1 - $2')
              : expiry,
        isCustomSignature,
        signatureUrl: visibleSignature,
        studentName: isEditingThis ? studentName : person.fullName,
        admissionNo: isEditingThis ? admissionNo : person.code,
        className: isEditingThis ? className : person.className,
        section: isEditingThis ? section : person.section,
        rollNo: isEditingThis ? rollNo : person.rollNo,
        dateOfBirth: isEditingThis ? dateOfBirth : person.dateOfBirth,
        mobile: isEditingThis ? mobile : person.mobile,
        designation: isEditingThis ? designation : person.designation,
        department: isEditingThis ? department : person.department,
        photoUrl: isEditingThis ? visibleStudentPhoto : person.photoUrl,
      }
    },
    [
      selected,
      cardType,
      schoolSettings,
      expiry,
      isCustomSignature,
      visibleSignature,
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
    ]
  )

  // Single Card Download (from preview OR directly from any directory row)
  const downloadSinglePerson = async (person?: Person) => {
    const target = person || selected
    if (!target) {
      setToast('Select a profile first')
      return
    }
    setBusy(true)
    try {
      let blob: Blob
      if (cardType === 'escort' && (!person || person.id === selected?.id)) {
        if (!cardRef.current) throw new Error('Card preview unavailable')
        blob = await generateEscortCardPdfBlob(cardRef.current, { mirror: mirrorPrint })
      } else {
        blob = await generateSingleCardPdfBlob(buildCardOptionsForPerson(target), {
          mirror: mirrorPrint,
        })
      }

      const safeCode = (
        (target.id === selected?.id ? admissionNo : target.code) ||
        target.code ||
        target.id ||
        'ID'
      ).replace(/[^a-zA-Z0-9_-]+/g, '_')
      const safeName = (
        (target.id === selected?.id ? studentName : target.fullName) ||
        target.fullName ||
        'Card'
      ).replace(/[^a-zA-Z0-9_-]+/g, '_')

      const mirrorSuffix = mirrorPrint ? '-Mirror' : ''
      const fileName =
        cardType === 'escort'
          ? `Escort-Card-${safeCode}-${safeName}${mirrorSuffix}.pdf`
          : `${safeCode}-${safeName}-ID-Card${mirrorSuffix}.pdf`

      triggerBlobDownload(blob, fileName)
      setToast(
        `Downloaded ${mirrorPrint ? 'mirrored ' : ''}ID card PDF for ${target.fullName}`
      )
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'PDF generation failed')
    } finally {
      setBusy(false)
    }
  }

  // Multi-Select Helpers
  const visibleSelectedCount = useMemo(
    () => filteredPeople.filter((p) => checkedIds.has(p.id)).length,
    [filteredPeople, checkedIds]
  )

  const allVisibleChecked =
    filteredPeople.length > 0 && visibleSelectedCount === filteredPeople.length

  const togglePersonCheck = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const selectAllVisible = () => {
    setCheckedIds((prev) => {
      const next = new Set(prev)
      filteredPeople.forEach((p) => next.add(p.id))
      return next
    })
  }

  const deselectAll = () => {
    setCheckedIds(new Set())
  }

  // Execute Bulk A4 PDF or Bulk ZIP export
  const runBulkDownload = async (
    scope: 'selected' | 'filtered' | 'all',
    format: 'a4-pdf' | 'zip'
  ) => {
    if (cardType === 'escort') {
      setToast('Bulk A4/ZIP generation is available in Student ID and Staff ID modes')
      return
    }

    const targets: Person[] =
      scope === 'selected'
        ? people.filter((p) => checkedIds.has(p.id))
        : scope === 'filtered'
          ? filteredPeople
          : people

    if (targets.length === 0) {
      setToast(
        scope === 'selected'
          ? 'Check at least one student to download selected cards'
          : 'No matching active records found for bulk download'
      )
      return
    }

    setBusy(true)
    setBulkProgress({
      current: 0,
      total: targets.length,
      currentName: targets[0].fullName,
    })

    try {
      const cardConfigs: RenderCardImageOptions[] = targets.map((person) =>
        buildCardOptionsForPerson(person)
      )
      const scopeTag =
        scope === 'selected'
          ? `Selected_${targets.length}`
          : scope === 'filtered'
            ? [
                classFilter !== 'ALL' ? classFilter : 'Filtered',
                sectionFilter !== 'ALL' ? `Sec_${sectionFilter}` : '',
                targets.length,
              ]
                .filter(Boolean)
                .join('_')
                .replace(/\s+/g, '_')
            : `All_${targets.length}`
      const dateStamp = new Date().toISOString().slice(0, 10)

      if (format === 'a4-pdf') {
        const blob = await generateBulkA4PdfBlob(
          cardConfigs,
          (progress) => setBulkProgress(progress),
          { layout: sheetLayout, mirror: mirrorPrint }
        )
        const sheetTag =
          sheetLayout === 'id-card-only'
            ? 'CR80_Only'
            : sheetLayout === 'dragon-2x5'
              ? 'DragonSheet_10up'
              : 'A4_9up'
        const mirrorTag = mirrorPrint ? '_Mirror' : ''
        const perPage =
          sheetLayout === 'id-card-only' ? 1 : sheetLayout === 'dragon-2x5' ? 10 : 9
        const filename = `${cardType === 'employee' ? 'Staff' : 'Student'}_ID_Cards_${sheetTag}${mirrorTag}_${scopeTag}_${dateStamp}.pdf`
        triggerBlobDownload(blob, filename)
        setToast(
          sheetLayout === 'id-card-only'
            ? `Downloaded ID Card PDF (${targets.length} cards, exact 54×85.6mm size)`
            : `Downloaded ${sheetLayout === 'dragon-2x5' ? 'Dragon Sheet' : 'A4'} PDF (${targets.length} cards, ${Math.ceil(targets.length / perPage)} pages)`
        )
      } else {
        const blob = await generateBulkZipBlob(
          cardConfigs,
          (progress) => setBulkProgress(progress),
          { mirror: mirrorPrint }
        )
        const filename = `${cardType === 'employee' ? 'Staff' : 'Student'}_ID_Cards_ZIP_${scopeTag}_${dateStamp}.zip`
        triggerBlobDownload(blob, filename)
        setToast(`Downloaded ZIP archive with ${targets.length} individual PDFs`)
      }
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Bulk export failed')
    } finally {
      setBusy(false)
      setBulkProgress(null)
    }
  }

  const save = async () => {
    if (!selected || !supabase) return setToast('Select a record first')
    setBusy(true)
    try {
      const todayIso = new Date().toISOString().slice(0, 10)

      if (cardType === 'escort') {
        if (fatherName || visibleFatherPhoto) {
          await resilientUpsert('escort_card', [
            {
              student_name: studentName,
              class_name: className,
              escort_name: fatherName || 'Father',
              relation: 'Father',
              mobile: fatherContact || null,
              photo_url: visibleFatherPhoto || null,
              issue_date: todayIso,
              valid_until: expiry,
              is_active: true,
            },
          ])
        }

        if (motherName || visibleMotherPhoto) {
          await resilientUpsert('escort_card', [
            {
              student_name: studentName,
              class_name: className,
              escort_name: motherName || 'Mother',
              relation: 'Mother',
              mobile: motherContact || null,
              photo_url: visibleMotherPhoto || null,
              issue_date: todayIso,
              valid_until: expiry,
              is_active: true,
            },
          ])
        }

        if (selected.id) {
          const docData = JSON.stringify({
            father_photo_url: visibleFatherPhoto || '',
            mother_photo_url: visibleMotherPhoto || '',
            father_name: fatherName,
            father_mobile: fatherContact,
            mother_name: motherName,
            mother_mobile: motherContact,
            updated_at: new Date().toISOString(),
          })

          await supabase
            .from('student_master')
            .update({
              father_name: fatherName || null,
              father_mobile: fatherContact || null,
              mother_name: motherName || null,
              mother_mobile: motherContact || null,
              student_photo_url: visibleStudentPhoto || null,
              document_url: docData,
            })
            .eq('student_id', selected.id)
        }

        setPeople((prev) =>
          prev.map((p) =>
            p.id === selected.id
              ? {
                  ...p,
                  fullName: studentName,
                  className,
                  rollNo,
                  photoUrl: visibleStudentPhoto,
                  fatherName,
                  fatherContact,
                  fatherPhotoUrl: visibleFatherPhoto,
                  motherName,
                  motherContact,
                  motherPhotoUrl: visibleMotherPhoto,
                }
              : p
          )
        )

        try {
          const allExtra = JSON.parse(
            localStorage.getItem('sjes_escort_cards_extra') || '{}'
          )
          const key = selected.id || selected.code || studentName
          allExtra[key] = {
            studentName,
            className,
            rollNo,
            studentPhotoUrl: visibleStudentPhoto,
            fatherName,
            fatherContact,
            fatherPhotoUrl: visibleFatherPhoto,
            motherName,
            motherContact,
            motherPhotoUrl: visibleMotherPhoto,
            expiry,
            updatedAt: new Date().toISOString(),
          }
          localStorage.setItem(
            'sjes_escort_cards_extra',
            JSON.stringify(allExtra)
          )
        } catch {}

        await logActivity({
          action: `Saved Escort Identity Card for ${studentName} (${selected.code})`,
          module: 'escort_card',
        })
        setToast('Escort card & parent photo records saved')
      } else if (cardType === 'student') {
        // Persist edits to student_master and student_idcard
        const { error: studentUpdateErr } = await supabase
          .from('student_master')
          .update({
            full_name: studentName || selected.fullName,
            admission_no: admissionNo || selected.code,
            class_name: className || null,
            section: section || null,
            roll_no: rollNo || null,
            date_of_birth: dateOfBirth || null,
            mobile_primary: mobile || null,
            student_photo_url: photoUrl || null,
            updated_at: new Date().toISOString(),
          })
          .eq('student_id', selected.id)

        if (studentUpdateErr) throw studentUpdateErr

        const record = {
          student_id: selected.id,
          student_name: studentName || selected.fullName,
          class_name: className || null,
          roll_no: rollNo || null,
          mobile: mobile || null,
          photo_url: photoUrl || null,
          issue_date: todayIso,
          valid_until: expiry,
          is_active: true,
        }

        const existing = await supabase
          .from('student_idcard')
          .select('card_id')
          .eq('student_id', selected.id)
          .limit(1)
          .maybeSingle()

        if (existing.error) throw existing.error

        const result = existing.data?.card_id
          ? await supabase
              .from('student_idcard')
              .update(record)
              .eq('card_id', existing.data.card_id)
          : await supabase.from('student_idcard').insert(record)

        if (result.error) throw result.error

        setPeople((prev) =>
          prev.map((p) =>
            p.id === selected.id
              ? {
                  ...p,
                  fullName: studentName || p.fullName,
                  code: admissionNo || p.code,
                  className,
                  section,
                  rollNo,
                  dateOfBirth,
                  mobile,
                  photoUrl: visibleStudentPhoto,
                }
              : p
          )
        )

        await logActivity({
          action: `Saved student ID card for ${studentName || selected.fullName} (${admissionNo || selected.code})`,
          module: 'student_idcard',
        })

        setToast('Student ID card record saved to database')
      } else {
        const record = {
          emp_id: selected.id,
          employee_name: selected.fullName,
          designation: designation || null,
          department: department || null,
          mobile: mobile || selected.mobile || null,
          photo_url: photoUrl || null,
          issue_date: todayIso,
          valid_until: expiry,
          is_active: true,
        }

        const existing = await supabase
          .from('teacher_idcard')
          .select('card_id')
          .eq('emp_id', selected.id)
          .limit(1)
          .maybeSingle()

        if (existing.error) throw existing.error

        const result = existing.data?.card_id
          ? await supabase
              .from('teacher_idcard')
              .update(record)
              .eq('card_id', existing.data.card_id)
          : await supabase.from('teacher_idcard').insert(record)

        if (result.error) throw result.error

        await logActivity({
          action: `Saved teacher/staff ID card for ${selected.fullName} (${selected.code})`,
          module: 'teacher_idcard',
        })

        setToast('Staff ID card record saved to database')
      }
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  const bulkFilterScopeLabel = useMemo(() => {
    if (classFilter !== 'ALL' && sectionFilter !== 'ALL') {
      return `${classFilter} (${sectionFilter})`
    }
    if (classFilter !== 'ALL') return classFilter
    if (sectionFilter !== 'ALL') return `Sec ${sectionFilter}`
    return hasActiveFilters ? 'Filtered Results' : 'Filtered List'
  }, [classFilter, sectionFilter, hasActiveFilters])

  return (
    <div className="module-view">
      {/* Studio Top Bar */}
      <div className="module-hero no-print">
        <div className="hero-left">
          <span className="overline">ID CARDS &amp; SECURITY PASSES</span>
          <div className="hero-title-row">
            <h1>
              {cardType === 'escort'
                ? 'Parent & Guardian Escort Card Studio'
                : cardType === 'employee'
                  ? 'Staff & Faculty ID Card Studio'
                  : 'Student ID Card Studio'}
            </h1>
            <span className="count-badge" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {people.length} Active
            </span>
          </div>
          <p>
            Search students, preview live CR80 cards, download print-ready A4 PDF sheets or individual PDF ZIP archives.
          </p>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '6px',
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            onClick={() => setCardType('student')}
            className={cardType === 'student' ? 'primary' : ''}
            style={{
              height: '38px',
              padding: '0 13px',
              borderRadius: '9px',
              border: '1px solid #d8e1eb',
              background: cardType === 'student' ? '#2563eb' : '#ffffff',
              color: cardType === 'student' ? '#ffffff' : '#334155',
              fontWeight: 700,
              fontSize: '12px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <GraduationCap size={15} />
            Student ID
          </button>
          <button
            type="button"
            onClick={() => setCardType('employee')}
            style={{
              height: '38px',
              padding: '0 13px',
              borderRadius: '9px',
              border: '1px solid #d8e1eb',
              background: cardType === 'employee' ? '#2563eb' : '#ffffff',
              color: cardType === 'employee' ? '#ffffff' : '#334155',
              fontWeight: 700,
              fontSize: '12px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <UserCheck size={15} />
            Staff ID
          </button>
          <button
            type="button"
            onClick={() => setCardType('escort')}
            style={{
              height: '38px',
              padding: '0 13px',
              borderRadius: '9px',
              border: '1px solid #d8e1eb',
              background: cardType === 'escort' ? '#2563eb' : '#ffffff',
              color: cardType === 'escort' ? '#ffffff' : '#334155',
              fontWeight: 700,
              fontSize: '12px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <Users size={15} />
            Escort Card
          </button>
          <button
            type="button"
            onClick={() => setIsScannerOpen(true)}
            style={{
              height: '38px',
              padding: '0 13px',
              borderRadius: '9px',
              border: '1px solid #0284c7',
              background: '#0284c7',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: '12px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <Camera size={15} />
            Scan QR
          </button>
          <button
            type="button"
            onClick={onUploadCsv}
            style={{
              height: '38px',
              padding: '0 13px',
              borderRadius: '9px',
              border: '1px solid #d8e1eb',
              background: '#ffffff',
              color: '#334155',
              fontWeight: 700,
              fontSize: '12px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <Upload size={15} />
            Import CSV
          </button>
        </div>
      </div>

      <div className="studio">
        {/* LEFT CONTROL WORKSPACE: Search + Filters + Multi-Select Directory + Bulk Export + Editor */}
        <section
          className="studio-panel no-print"
          style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
        >
          {/* 1. REAL-TIME SEARCH & CLASS/SECTION FILTER BAR */}
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '8px',
              }}
            >
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 800,
                  letterSpacing: '0.7px',
                  textTransform: 'uppercase',
                  color: '#475569',
                }}
              >
                {cardType === 'employee'
                  ? 'Find Staff Member'
                  : 'Search & Filter Students'}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  style={{
                    border: '1px solid #cbd5e1',
                    background: '#f8fafc',
                    color: '#0f172a',
                    borderRadius: '7px',
                    padding: '4px 9px',
                    fontSize: '11px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <RotateCcw size={12} />
                  Clear Filters
                </button>
              )}
            </div>

            {/* Search Input Box */}
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Search
                size={16}
                color="#64748b"
                style={{ position: 'absolute', left: '11px', pointerEvents: 'none' }}
              />
              <input
                type="text"
                aria-label="Search student or staff directory"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  cardType === 'employee'
                    ? 'Search staff name, Emp ID, designation...'
                    : 'Search student name, ID, Adm No., class, section or roll no...'
                }
                style={{
                  paddingLeft: '36px',
                  paddingRight: searchQuery ? '34px' : '11px',
                  fontWeight: 600,
                  borderColor: searchQuery ? '#2563eb' : '#cbd5e1',
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search text"
                  onClick={() => setSearchQuery('')}
                  style={{
                    position: 'absolute',
                    right: '8px',
                    width: '22px',
                    height: '22px',
                    borderRadius: '6px',
                    border: 'none',
                    background: '#e2e8f0',
                    color: '#334155',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Search Field Scope + Class + Section Filters */}
            {cardType !== 'employee' ? (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr 0.85fr',
                  gap: '8px',
                  marginTop: '8px',
                }}
              >
                <select
                  aria-label="Search field scope"
                  value={searchScope}
                  onChange={(e) =>
                    setSearchScope(e.target.value as SearchFieldScope)
                  }
                >
                  <option value="all">All Fields</option>
                  <option value="name">Student Name</option>
                  <option value="student_id">Student ID</option>
                  <option value="admission_no">Admission No.</option>
                  <option value="class_name">Class</option>
                  <option value="section">Section</option>
                  <option value="roll_no">Roll Number</option>
                </select>

                <select
                  aria-label="Filter by Class"
                  value={classFilter}
                  onChange={(e) => {
                    setClassFilter(e.target.value)
                    setSectionFilter('ALL')
                  }}
                >
                  <option value="ALL">All Classes</option>
                  {availableClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by Section"
                  value={sectionFilter}
                  onChange={(e) => setSectionFilter(e.target.value)}
                >
                  <option value="ALL">All Sec</option>
                  {availableSections.map((sec) => (
                    <option key={sec} value={sec}>
                      Sec {sec}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>

          {/* 2. SELECTION & RESULTS DIRECTORY */}
          <div
            style={{
              border: '1px solid #dbe3ee',
              borderRadius: '11px',
              background: '#f8fafc',
              overflow: 'hidden',
            }}
          >
            {/* Directory Toolbar */}
            <div
              style={{
                padding: '9px 12px',
                borderBottom: '1px solid #dbe3ee',
                background: '#ffffff',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12px',
                  color: '#334155',
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <button
                  type="button"
                  onClick={allVisibleChecked ? deselectAll : selectAllVisible}
                  disabled={filteredPeople.length === 0 || busy}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: '#1e40af',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: 0,
                    fontSize: '12px',
                    fontWeight: 800,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {allVisibleChecked ? (
                    <CheckSquare size={16} color="#2563eb" />
                  ) : (
                    <Square size={16} color="#64748b" />
                  )}
                  {allVisibleChecked ? 'Deselect All' : 'Select All'}
                </button>
                <span style={{ color: '#94a3b8' }}>|</span>
                <span>
                  {filteredPeople.length} of {people.length} shown
                </span>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12px',
                  fontWeight: 800,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span
                  style={{
                    color: checkedIds.size > 0 ? '#1d4ed8' : '#64748b',
                  }}
                >
                  {checkedIds.size} Selected
                </span>
                {checkedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={deselectAll}
                    disabled={busy}
                    style={{
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#475569',
                      borderRadius: '6px',
                      padding: '2px 7px',
                      fontSize: '11px',
                      fontWeight: 700,
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* Scrollable Student / Staff Rows */}
            <div style={{ maxHeight: '280px', overflowY: 'auto' }}>
              {loadingRecords ? (
                <div
                  style={{
                    padding: '32px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    color: '#475569',
                    fontSize: '13px',
                    fontWeight: 600,
                  }}
                >
                  <Loader2 size={17} className="spin" />
                  Loading records from database…
                </div>
              ) : loadError ? (
                <div style={{ padding: '24px 16px', textAlign: 'center' }}>
                  <p style={{ margin: '0 0 10px', color: '#b91c1c', fontSize: '13px', fontWeight: 700 }}>
                    {loadError}
                  </p>
                  <button
                    type="button"
                    onClick={fetchDirectory}
                    style={{
                      height: '34px',
                      padding: '0 14px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#0f172a',
                      fontWeight: 700,
                      fontSize: '12px',
                    }}
                  >
                    Retry Database Load
                  </button>
                </div>
              ) : filteredPeople.length === 0 ? (
                <div
                  style={{
                    padding: '28px 16px',
                    textAlign: 'center',
                    color: '#64748b',
                    fontSize: '13px',
                  }}
                >
                  <div style={{ fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                    No matching records found
                  </div>
                  <div style={{ fontSize: '12px' }}>
                    Try adjusting the search text, search field, class, or section filter.
                  </div>
                </div>
              ) : (
                filteredPeople.map((p) => {
                  const isActivePreview = p.id === selectedId
                  const isChecked = checkedIds.has(p.id)
                  const metaLine =
                    p.type === 'employee'
                      ? [p.code, p.designation, p.department]
                          .filter(Boolean)
                          .join(' · ')
                      : [
                          p.code ? `Adm: ${p.code}` : '',
                          p.className
                            ? `${p.className}${p.section ? ` (${p.section})` : ''}`
                            : '',
                          p.rollNo ? `Roll: ${p.rollNo}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')

                  return (
                    <div
                      key={p.id}
                      onClick={() => setSelectedId(p.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '9px 12px',
                        borderBottom: '1px solid #e2e8f0',
                        background: isActivePreview ? '#eff6ff' : '#ffffff',
                        cursor: 'pointer',
                        transition: 'background 0.12s',
                      }}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Select ${p.fullName}`}
                        checked={isChecked}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => togglePersonCheck(p.id)}
                        style={{
                          width: '16px',
                          height: '16px',
                          margin: 0,
                          cursor: 'pointer',
                          accentColor: '#2563eb',
                          flexShrink: 0,
                        }}
                      />

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: '13px',
                            fontWeight: 800,
                            color: isActivePreview ? '#1e40af' : '#0f172a',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {p.fullName}
                        </div>
                        <div
                          style={{
                            fontSize: '11.5px',
                            color: '#64748b',
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {metaLine || p.id}
                        </div>
                      </div>

                      {cardType !== 'escort' && (
                        <button
                          type="button"
                          title={`Download PDF for ${p.fullName}`}
                          disabled={busy}
                          onClick={(e) => {
                            e.stopPropagation()
                            downloadSinglePerson(p)
                          }}
                          style={{
                            width: '30px',
                            height: '30px',
                            borderRadius: '7px',
                            border: '1px solid #cbd5e1',
                            background: '#ffffff',
                            color: '#1e3a8a',
                            display: 'grid',
                            placeItems: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <Download size={14} />
                        </button>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          </div>

          {/* 3. BULK DOWNLOAD CONTROLS (A4 Print Sheet PDF + Individual PDFs ZIP) */}
          {cardType !== 'escort' && (
            <div
              style={{
                border: '1px solid #cbd5e1',
                borderRadius: '11px',
                padding: '12px',
                background: '#ffffff',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '12px',
                    fontWeight: 800,
                    color: '#0f172a',
                  }}
                >
                  <Layers size={15} color="#2563eb" />
                  ID Card PDF &amp; Print Export
                </div>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    color: '#1d4ed8',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {sheetLayout === 'id-card-only'
                    ? '54×85.6mm Only'
                    : sheetLayout === 'dragon-2x5'
                      ? '10 cards / Dragon A4'
                      : '9 cards / Portrait A4'}
                </span>
              </div>

              {/* ID Card Size / Sheet Layout + Inkjet Mirror Controls */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr auto',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '8px 9px',
                  borderRadius: '8px',
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                }}
              >
                <select
                  aria-label="Print sheet layout"
                  value={sheetLayout}
                  disabled={busy}
                  onChange={(e) => setSheetLayout(e.target.value as A4SheetLayout)}
                  style={{
                    height: '32px',
                    padding: '0 8px',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    borderRadius: '7px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#0f172a',
                  }}
                >
                  <option value="id-card-only">
                    Only ID Card Size (54×85.6mm / page)
                  </option>
                  <option value="dragon-2x5">
                    Dragon Sheet 2×5 (10/A4 · 85.6×54mm)
                  </option>
                  <option value="a4-3x3">
                    A4 Portrait 3×3 (9/A4 · 54×85.6mm)
                  </option>
                </select>

                <label
                  style={{
                    margin: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    color: mirrorPrint ? '#1d4ed8' : '#334155',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                  title="Flip cards horizontally for Inkjet coated Dragon PVC transfer sheets"
                >
                  <input
                    type="checkbox"
                    checked={mirrorPrint}
                    disabled={busy}
                    onChange={(e) => setMirrorPrint(e.target.checked)}
                    style={{
                      width: '15px',
                      height: '15px',
                      margin: 0,
                      accentColor: '#2563eb',
                      cursor: 'pointer',
                    }}
                  />
                  Mirror (Inkjet)
                </label>
              </div>

              {/* Bulk Progress Bar */}
              {bulkProgress && (
                <div
                  style={{
                    padding: '9px 10px',
                    borderRadius: '8px',
                    background: '#eff6ff',
                    border: '1px solid #bfdbfe',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '11.5px',
                      fontWeight: 800,
                      color: '#1e40af',
                      marginBottom: '5px',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: '75%',
                      }}
                    >
                      Generating: {bulkProgress.currentName}
                    </span>
                    <span>
                      {bulkProgress.current} / {bulkProgress.total}
                    </span>
                  </div>
                  <div
                    style={{
                      height: '6px',
                      borderRadius: '999px',
                      background: '#dbeafe',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${Math.round(
                          (bulkProgress.current / Math.max(1, bulkProgress.total)) *
                            100
                        )}%`,
                        background: '#2563eb',
                        transition: 'width 0.15s ease',
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Selected Students Bulk Row */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr auto auto',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: '#334155',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  Selected ({checkedIds.size})
                </span>
                <button
                  type="button"
                  disabled={busy || checkedIds.size === 0}
                  onClick={() => runBulkDownload('selected', 'a4-pdf')}
                  style={{
                    height: '34px',
                    padding: '0 10px',
                    borderRadius: '8px',
                    border: '1px solid #2563eb',
                    background: checkedIds.size > 0 ? '#2563eb' : '#f1f5f9',
                    color: checkedIds.size > 0 ? '#ffffff' : '#64748b',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <FileSpreadsheet size={13} />
                  {sheetLayout === 'id-card-only'
                    ? 'ID Card PDF'
                    : sheetLayout === 'dragon-2x5'
                      ? 'Dragon PDF'
                      : 'A4 PDF'}
                </button>
                <button
                  type="button"
                  disabled={busy || checkedIds.size === 0}
                  onClick={() => runBulkDownload('selected', 'zip')}
                  style={{
                    height: '34px',
                    padding: '0 10px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#0f172a',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <FileArchive size={13} />
                  ZIP
                </button>
              </div>

              {/* Filtered / Class-wise / Section-wise Bulk Row */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr auto auto',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: '#334155',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                  title={bulkFilterScopeLabel}
                >
                  {bulkFilterScopeLabel} ({filteredPeople.length})
                </span>
                <button
                  type="button"
                  disabled={busy || filteredPeople.length === 0}
                  onClick={() => runBulkDownload('filtered', 'a4-pdf')}
                  style={{
                    height: '34px',
                    padding: '0 10px',
                    borderRadius: '8px',
                    border: '1px solid #0284c7',
                    background: '#f0f9ff',
                    color: '#0369a1',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <FileSpreadsheet size={13} />
                  {sheetLayout === 'id-card-only'
                    ? 'ID Card PDF'
                    : sheetLayout === 'dragon-2x5'
                      ? 'Dragon PDF'
                      : 'A4 PDF'}
                </button>
                <button
                  type="button"
                  disabled={busy || filteredPeople.length === 0}
                  onClick={() => runBulkDownload('filtered', 'zip')}
                  style={{
                    height: '34px',
                    padding: '0 10px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#0f172a',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <FileArchive size={13} />
                  ZIP
                </button>
              </div>

              {/* All Eligible Students Bulk Row */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr auto auto',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: '#334155',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  All Eligible ({people.length})
                </span>
                <button
                  type="button"
                  disabled={busy || people.length === 0}
                  onClick={() => runBulkDownload('all', 'a4-pdf')}
                  style={{
                    height: '34px',
                    padding: '0 10px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#0f172a',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <FileSpreadsheet size={13} />
                  {sheetLayout === 'id-card-only'
                    ? 'ID Card PDF'
                    : sheetLayout === 'dragon-2x5'
                      ? 'Dragon PDF'
                      : 'A4 PDF'}
                </button>
                <button
                  type="button"
                  disabled={busy || people.length === 0}
                  onClick={() => runBulkDownload('all', 'zip')}
                  style={{
                    height: '34px',
                    padding: '0 10px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#0f172a',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <FileArchive size={13} />
                  ZIP
                </button>
              </div>
            </div>
          )}

          {/* 4. ACTIVE RECORD EDITING & SIGNATORY CUSTOMIZER (Collapsible to avoid vertical bloat) */}
          <div
            style={{
              border: '1px solid #dbe3ee',
              borderRadius: '11px',
              background: '#ffffff',
              overflow: 'hidden',
            }}
          >
            <button
              type="button"
              onClick={() => setActiveEditorOpen((v) => !v)}
              style={{
                width: '100%',
                padding: '10px 12px',
                border: 'none',
                background: '#f8fafc',
                color: '#0f172a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: '12px',
                fontWeight: 800,
                textAlign: 'left',
              }}
            >
              <span>
                {cardType === 'escort'
                  ? 'Edit Student & Parent Details'
                  : 'Edit Card Details & Authorised Signatory'}
              </span>
              <span style={{ color: '#2563eb', fontSize: '11px' }}>
                {activeEditorOpen ? 'Hide' : 'Customize'}
              </span>
            </button>

            {(activeEditorOpen || cardType === 'escort') && (
              <div style={{ padding: '10px 12px 14px', borderTop: '1px solid #e2e8f0' }}>
                {cardType === 'escort' ? (
                  <EscortFormFields
                    escortActiveTab={escortActiveTab}
                    setEscortActiveTab={setEscortActiveTab}
                    studentName={studentName}
                    setStudentName={setStudentName}
                    className={className}
                    setClassName={setClassName}
                    rollNo={rollNo}
                    setRollNo={setRollNo}
                    photoUrl={photoUrl}
                    setPhotoUrl={setPhotoUrl}
                    visibleStudentPhoto={visibleStudentPhoto}
                    fatherName={fatherName}
                    setFatherName={setFatherName}
                    fatherContact={fatherContact}
                    setFatherContact={setFatherContact}
                    fatherPhotoUrl={fatherPhotoUrl}
                    setFatherPhotoUrl={setFatherPhotoUrl}
                    visibleFatherPhoto={visibleFatherPhoto}
                    motherName={motherName}
                    setMotherName={setMotherName}
                    motherContact={motherContact}
                    setMotherContact={setMotherContact}
                    motherPhotoUrl={motherPhotoUrl}
                    setMotherPhotoUrl={setMotherPhotoUrl}
                    visibleMotherPhoto={visibleMotherPhoto}
                    uploadingTarget={uploadingTarget}
                    studentFileRef={studentFileRef}
                    fatherFileRef={fatherFileRef}
                    motherFileRef={motherFileRef}
                    handlePhotoUploadFor={handlePhotoUploadFor}
                  />
                ) : (
                  <StandardFormFields
                    cardType={cardType}
                    studentName={studentName}
                    setStudentName={setStudentName}
                    admissionNo={admissionNo}
                    setAdmissionNo={setAdmissionNo}
                    className={className}
                    setClassName={setClassName}
                    section={section}
                    setSection={setSection}
                    rollNo={rollNo}
                    setRollNo={setRollNo}
                    dateOfBirth={dateOfBirth}
                    setDateOfBirth={setDateOfBirth}
                    mobile={mobile}
                    setMobile={setMobile}
                    designation={designation}
                    setDesignation={setDesignation}
                    department={department}
                    setDepartment={setDepartment}
                    photoUrl={photoUrl}
                    setPhotoUrl={setPhotoUrl}
                    uploadingTarget={uploadingTarget}
                    handlePhotoUploadFor={handlePhotoUploadFor}
                  />
                )}

                <label style={{ marginTop: '12px' }}>
                  Session
                  <input
                    type="text"
                    placeholder="2026 - 27"
                    value={expiry}
                    onChange={(e) => setExpiry(e.target.value)}
                  />
                </label>

                <SignatoryCustomizer
                  signaturePreview={signaturePreview}
                  visibleSignature={visibleSignature}
                  isCustomSignature={isCustomSignature}
                  handleSignatureUpload={handleSignatureUpload}
                  resetSignature={resetSignature}
                />
              </div>
            )}
          </div>
        </section>

        {/* RIGHT STAGE: ACCURATE 1:1 LIVE CARD PREVIEW + PRIMARY CARD ACTIONS */}
        <section className="preview-stage">
          {selected && (
            <div
              className="no-print"
              style={{
                width: '100%',
                maxWidth: '420px',
                marginBottom: '14px',
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  fontSize: '15px',
                  fontWeight: 800,
                  color: '#0f172a',
                }}
              >
                {studentName || selected.fullName}
              </div>
              <div
                style={{
                  fontSize: '12px',
                  color: '#475569',
                  fontWeight: 600,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {cardType === 'employee'
                  ? [admissionNo || selected.code, designation, department]
                      .filter(Boolean)
                      .join(' · ')
                  : [
                      admissionNo || selected.code
                        ? `Adm No: ${admissionNo || selected.code}`
                        : '',
                      className
                        ? `${className}${section ? ` (${section})` : ''}`
                        : '',
                      rollNo ? `Roll: ${rollNo}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              </div>
            </div>
          )}

          {cardType === 'escort' ? (
            <EscortCardPreview
              cardRef={cardRef}
              studentFileRef={studentFileRef}
              fatherFileRef={fatherFileRef}
              motherFileRef={motherFileRef}
              studentName={studentName}
              selected={selected}
              className={className}
              rollNo={rollNo}
              fatherName={fatherName}
              fatherContact={fatherContact}
              motherName={motherName}
              motherContact={motherContact}
              visibleStudentPhoto={visibleStudentPhoto}
              visibleFatherPhoto={visibleFatherPhoto}
              visibleMotherPhoto={visibleMotherPhoto}
              qr={qr}
              openVerificationModal={openVerificationModal}
              expiry={expiry}
              isCustomSignature={isCustomSignature}
              visibleSignature={visibleSignature}
            />
          ) : (
            <StandardCardPreview
              cardRef={cardRef}
              cardType={cardType}
              selected={selected}
              studentName={studentName}
              admissionNo={admissionNo}
              className={className}
              section={section}
              rollNo={rollNo}
              dateOfBirth={dateOfBirth}
              mobile={mobile}
              designation={designation}
              department={department}
              visibleStudentPhoto={visibleStudentPhoto}
              expiry={expiry}
              qr={qr}
              openVerificationModal={openVerificationModal}
              isCustomSignature={isCustomSignature}
              visibleSignature={visibleSignature}
              schoolSettings={schoolSettings}
            />
          )}

          <div
            className="studio-actions no-print"
            style={{ justifyContent: 'center', marginTop: '18px' }}
          >
            <button
              type="button"
              className="primary"
              onClick={() => downloadSinglePerson()}
              disabled={busy || !selected}
            >
              {busy && !bulkProgress ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <Download size={14} />
              )}
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => {
                const existing = document.getElementById('id-card-only-print-style')
                if (existing) existing.remove()
                const style = document.createElement('style')
                style.id = 'id-card-only-print-style'
                style.textContent = '@page { size: 54mm 85.6mm; margin: 0 !important; }'
                document.head.appendChild(style)
                document.body.classList.add('printing-id-card-only')
                const cleanup = () => {
                  document.body.classList.remove('printing-id-card-only')
                  document.getElementById('id-card-only-print-style')?.remove()
                  window.removeEventListener('afterprint', cleanup)
                }
                window.addEventListener('afterprint', cleanup)
                window.print()
                setTimeout(cleanup, 3000)
              }}
              disabled={!selected || busy}
            >
              <Printer size={14} />
              Print Card
            </button>
            <button type="button" onClick={save} disabled={busy || !selected}>
              <Save size={14} />
              Save Record
            </button>
            <button
              type="button"
              onClick={openVerificationModal}
              disabled={!selected}
              style={{
                borderColor: '#93c5fd',
                color: '#1d4ed8',
                background: '#eff6ff',
              }}
            >
              <ShieldCheck size={14} />
              Test QR Scan
            </button>
          </div>

          <p className="preview-note no-print" style={{ textAlign: 'center' }}>
            Standard CR80 portrait format (54mm × 85.6mm) · Exact 1:1 preview-to-PDF output
          </p>
        </section>

        {/* Digital Identity Verification Certificate Modal */}
        {verificationModalData && (
          <DigitalVerificationModal
            data={verificationModalData}
            onClose={() => setVerificationModalData(null)}
            onScanAgain={() => setIsScannerOpen(true)}
            onSelectInStudio={
              verificationModalData.dbId
                ? () =>
                    handleSelectPersonFromScan(
                      (verificationModalData.type as 'student' | 'employee') ||
                        'student',
                      verificationModalData.dbId!
                    )
                : undefined
            }
          />
        )}

        {/* Real-time Camera QR Code Scanner */}
        <QRScannerModal
          isOpen={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
          onVerified={handleScanVerified}
          onSelectPerson={handleSelectPersonFromScan}
        />
      </div>
    </div>
  )
}
