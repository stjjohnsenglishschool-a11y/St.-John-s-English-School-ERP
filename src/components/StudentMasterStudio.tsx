import React, { useState, useEffect, useMemo, useRef } from 'react'
import {
  Search,
  Plus,
  Filter,
  Eye,
  Edit3,
  Trash2,
  Download,
  Upload,
  RefreshCw,
  X,
  Check,
  CreditCard,
  Calendar,
  FileText,
  User,
  Phone,
  Home,
  ChevronLeft,
  ChevronRight,
  Printer,
  Sparkles,
  CloudUpload,
  FolderGit2,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Link2,
  ExternalLink,
  Camera,
  Image as ImageIcon,
  Copy,
  Info,
  Calculator,
  IndianRupee,
  ArrowUpCircle,
  BookOpen,
  FileCheck2,
} from 'lucide-react'
import { supabase, isUUID, logActivity, deleteDocument, saveDocument, saveBatchDocuments, fetchCollectionData, subscribeToCollection, uploadToFirebaseStorage } from '../lib/supabase'
import { getCurrentAcademicYear, ACADEMIC_YEAR_OPTIONS, CURRENT_ACADEMIC_YEAR } from '../lib/academicYear'
import { modules } from '../modules'
import { downloadSampleCsv } from '../lib/csvUtils'
import { formatImageUrl, handleImageError } from '../lib/imageUtils'
import CsvImportModal from './CsvImportModal'
import StudentGoogleScriptModal from './StudentGoogleScriptModal'
import ClassPromotionModal from './student-studio/ClassPromotionModal'
import StudentLedgerModal from './student-studio/StudentLedgerModal'
import TransferCertificateModal from './student-studio/TransferCertificateModal'
import {
  GOOGLE_DRIVE_FOLDER_ID,
  GOOGLE_DRIVE_FOLDER_NAME,
  GOOGLE_SHEET_ID,
  GOOGLE_SHEET_TAB_NAME,
  STUDENT_SHEET_HEADERS,
  connectGoogleWorkspace,
  disconnectGoogle,
  isGoogleConnected,
  getGoogleUser,
  subscribeGoogleAuth,
  uploadPhotoToGoogleDrive,
  syncAllStudentsToGoogleSheet,
  fetchStudentsFromGoogleSheet,
} from '../lib/googleDriveSheets'

export type Student = {
  student_id?: string
  admission_no?: string
  roll_no?: string
  academic_year?: string
  class_name?: string
  section?: string
  student_status?: string
  full_name?: string
  date_of_birth?: string
  gender?: string
  blood_group?: string
  student_photo_url?: string
  father_name?: string
  father_mobile?: string
  father_occupation?: string
  father_photo_url?: string
  mother_name?: string
  mother_mobile?: string
  mother_occupation?: string
  mother_photo_url?: string
  address?: string
  is_active?: boolean
  created_at?: string
  _docId?: string
  [key: string]: unknown
}

export default function StudentMasterStudio({
  setToast,
  onNavigateToIdCard,
  onNavigateToFees,
}: {
  setToast: (msg: string) => void
  onNavigateToIdCard?: (studentId: string) => void
  onNavigateToFees?: (studentId: string) => void
}) {
  const [students, setStudents] = useState<Student[]>(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const cached =
          localStorage.getItem('sjes_table_student_master') ||
          localStorage.getItem('sjes_table_students')
        if (cached) {
          const parsed = JSON.parse(cached)
          if (Array.isArray(parsed) && parsed.length > 0) return parsed
        }
      } catch {}
    }
    return []
  })
  const [classes, setClasses] = useState<string[]>([])
  const [feeStructures, setFeeStructures] = useState<any[]>(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const cached = localStorage.getItem('sjes_table_fees_structure')
        if (cached) {
          const parsed = JSON.parse(cached)
          if (Array.isArray(parsed)) return parsed
        }
      } catch {}
    }
    return []
  })
  const [selectedFeeType, setSelectedFeeType] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filterClass, setFilterClass] = useState('')
  const [filterSection, setFilterSection] = useState('')
  const [filterGender, setFilterGender] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [filterYear, setFilterYear] = useState('')

  const [page, setPage] = useState(1)
  const pageSize = 15

  // Google Workspace state
  const [googleUser, setGoogleUser] = useState<any>(null)
  const [googleConnected, setGoogleConnected] = useState(false)
  const [syncingSheet, setSyncingSheet] = useState(false)
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null)
  const [showScriptModal, setShowScriptModal] = useState(false)
  const [showDomainModal, setShowDomainModal] = useState(false)
  const [domainCopied, setDomainCopied] = useState(false)

  // Form / Profile Modal State
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'view' | null>(null)
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null)
  const [activeTab, setActiveTab] = useState<'personal' | 'contact' | 'academic' | 'parents' | 'health'>('personal')
  const [formState, setFormState] = useState<Student>({})
  const [submitting, setSubmitting] = useState(false)
  const [showCsvModal, setShowCsvModal] = useState(false)

  // Photo upload states
  const [uploadingStudentPhoto, setUploadingStudentPhoto] = useState(false)
  const [uploadingFatherPhoto, setUploadingFatherPhoto] = useState(false)
  const [uploadingMotherPhoto, setUploadingMotherPhoto] = useState(false)

  // Promotion, Ledger & Outstanding, and Transfer Certificate (₹500) states
  const [feeReceipts, setFeeReceipts] = useState<any[]>([])
  const [showPromotionModal, setShowPromotionModal] = useState(false)
  const [ledgerState, setLedgerState] = useState<{ open: boolean; tab: 'outstanding' | 'ledger'; student?: Student | null }>({
    open: false,
    tab: 'outstanding',
    student: null,
  })
  const [tcState, setTcState] = useState<{ open: boolean; student?: Student | null }>({
    open: false,
    student: null,
  })
  const [deleteConfirmStudent, setDeleteConfirmStudent] = useState<Student | null>(null)
  const [deletingStudent, setDeletingStudent] = useState(false)

  useEffect(() => {
    fetchCollectionData('fees_collection').then((rows) => {
      if (Array.isArray(rows)) setFeeReceipts(rows)
    }).catch(() => {})
  }, [])

  // Subscribe to Google Auth state
  useEffect(() => {
    const unsub = subscribeGoogleAuth((user, token) => {
      setGoogleUser(user)
      setGoogleConnected(Boolean(token))
    })
    return () => unsub()
  }, [])

  // Fetch classes from class_master
  useEffect(() => {
    fetchCollectionData('class_master').then((data) => {
      if (data && data.length > 0) {
        const names = data.map((c: any) => c.class_name).filter(Boolean)
        setClasses(
          names.length > 0
            ? names
            : [
                'PG',
                'NURSERY',
                'LKG',
                'UKG',
                'CLASS I',
                'CLASS II',
                'CLASS III',
                'CLASS IV',
                'CLASS V',
                'CLASS VI',
                'CLASS VII',
                'CLASS VIII',
              ]
        )
      }
    })
  }, [])

  // Helper to sanitize student records and unpack stored profile metadata cleanly
  const sanitizeStudentRecord = (record: any): Student => {
    const clean = { ...record }
    delete clean.gr_number
    delete clean.house

    // Parse document_url if present
    let docParsed: any = {}
    if (clean.document_url && typeof clean.document_url === 'string' && clean.document_url.trim().startsWith('{')) {
      try {
        docParsed = JSON.parse(clean.document_url)
      } catch {}
    }

    // Local extra cache lookup
    let extra: any = {}
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const allExtra = JSON.parse(localStorage.getItem('sjes_escort_cards_extra') || '{}')
        extra =
          allExtra[clean.student_id] ||
          allExtra[clean.admission_no] ||
          allExtra[clean.full_name] ||
          {}
      } catch {}
    }

    clean.father_photo_url =
      clean.father_photo_url ||
      docParsed.father_photo_url ||
      docParsed.fatherPhotoUrl ||
      extra.fatherPhotoUrl ||
      extra.father_photo_url ||
      ''

    clean.mother_photo_url =
      clean.mother_photo_url ||
      docParsed.mother_photo_url ||
      docParsed.motherPhotoUrl ||
      extra.motherPhotoUrl ||
      extra.mother_photo_url ||
      ''

    clean.father_name = clean.father_name || docParsed.father_name || extra.fatherName || ''
    clean.father_mobile = clean.father_mobile || docParsed.father_mobile || extra.fatherContact || ''
    clean.mother_name = clean.mother_name || docParsed.mother_name || extra.motherName || ''
    clean.mother_mobile = clean.mother_mobile || docParsed.mother_mobile || extra.motherContact || ''
    clean.mobile_primary = clean.mobile_primary || clean.mobile || ''
    clean.student_email = clean.student_email || clean.email || ''
    clean.emergency_contact_phone = clean.emergency_contact_phone || clean.emergency_phone || ''
    clean.admission_date = clean.admission_date || clean.enrollment_date || ''
    clean.house_name = clean.house_name || clean.house_group || ''
    clean.previous_class = clean.previous_class || clean.previous_marks || ''
    clean.birth_certificate_no = clean.birth_certificate_no || clean.tc_no || ''
    clean.blood_group = clean.blood_group === 'Unknown' ? '' : (clean.blood_group || '')
    if (!clean.whatsapp_no && docParsed.whatsapp_no) clean.whatsapp_no = docParsed.whatsapp_no
    if (!clean.city && docParsed.city) clean.city = docParsed.city
    if (!clean.state && docParsed.state) clean.state = docParsed.state
    if (!clean.pincode && docParsed.pincode) clean.pincode = docParsed.pincode
    if (!clean.aadhaar_no && docParsed.aadhaar_no) clean.aadhaar_no = docParsed.aadhaar_no
    if (!clean.transport_mode && docParsed.transport_mode) clean.transport_mode = docParsed.transport_mode
    if (!clean.bus_route && docParsed.bus_route) clean.bus_route = docParsed.bus_route
    if (!clean.doc_link && docParsed.doc_link) clean.doc_link = docParsed.doc_link

    return clean as Student
  }

  // Load students from database
  const loadStudents = async () => {
    setLoading(true)
    try {
      const data = await fetchCollectionData('student_master')

      // Fetch escort_card table to merge any escort photos
      let escortRows: any[] = []
      if (supabase) {
        try {
          const { data: escorts } = await supabase.from('escort_card').select('*')
          if (escorts) escortRows = escorts
        } catch (e) {
          console.warn('Could not fetch escort_card table:', e)
        }
      }

      // Load local extra cache
      let allExtra: Record<string, any> = {}
      try {
        allExtra = JSON.parse(localStorage.getItem('sjes_escort_cards_extra') || '{}')
      } catch {}

      const sanitized = (data || []).map((s) => {
        const studentObj = sanitizeStudentRecord(s)

        // Find escort matches if not already resolved
        if (!studentObj.father_photo_url) {
          const fatherEscort = escortRows.find(
            (er: any) =>
              (er.student_name === studentObj.full_name ||
                er.student_name?.toLowerCase() === studentObj.full_name?.toLowerCase()) &&
              (er.relation === 'Father' || er.relation?.toLowerCase() === 'father')
          )
          if (fatherEscort?.photo_url) {
            studentObj.father_photo_url = fatherEscort.photo_url
          }
        }

        if (!studentObj.mother_photo_url) {
          const motherEscort = escortRows.find(
            (er: any) =>
              (er.student_name === studentObj.full_name ||
                er.student_name?.toLowerCase() === studentObj.full_name?.toLowerCase()) &&
              (er.relation === 'Mother' || er.relation?.toLowerCase() === 'mother')
          )
          if (motherEscort?.photo_url) {
            studentObj.mother_photo_url = motherEscort.photo_url
          }
        }

        const extra =
          allExtra[studentObj.student_id || ''] ||
          allExtra[studentObj.admission_no || ''] ||
          allExtra[studentObj.full_name || ''] ||
          {}
        if (!studentObj.father_photo_url && (extra.fatherPhotoUrl || extra.father_photo_url)) {
          studentObj.father_photo_url = extra.fatherPhotoUrl || extra.father_photo_url
        }
        if (!studentObj.mother_photo_url && (extra.motherPhotoUrl || extra.mother_photo_url)) {
          studentObj.mother_photo_url = extra.motherPhotoUrl || extra.mother_photo_url
        }

        return studentObj
      })

      setStudents(sanitized)
      try {
        localStorage.setItem('sjes_table_student_master', JSON.stringify(sanitized))
        localStorage.setItem('sjes_table_students', JSON.stringify(sanitized))
      } catch {}
    } catch (err: any) {
      console.warn('Error loading students:', err)
      setToast(err?.message || 'Failed to load students')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadStudents()
    const unsub = subscribeToCollection<Student>('student_master', (data) => {
      let allExtra: Record<string, any> = {}
      try {
        allExtra = JSON.parse(localStorage.getItem('sjes_escort_cards_extra') || '{}')
      } catch {}

      const sanitized = (data || []).map((s) => {
        const studentObj = sanitizeStudentRecord(s)
        const extra =
          allExtra[studentObj.student_id || ''] ||
          allExtra[studentObj.admission_no || ''] ||
          allExtra[studentObj.full_name || ''] ||
          {}
        if (!studentObj.father_photo_url && (extra.fatherPhotoUrl || extra.father_photo_url)) {
          studentObj.father_photo_url = extra.fatherPhotoUrl || extra.father_photo_url
        }
        if (!studentObj.mother_photo_url && (extra.motherPhotoUrl || extra.mother_photo_url)) {
          studentObj.mother_photo_url = extra.motherPhotoUrl || extra.mother_photo_url
        }
        return studentObj
      })
      setStudents(sanitized)
      try {
        localStorage.setItem('sjes_table_student_master', JSON.stringify(sanitized))
        localStorage.setItem('sjes_table_students', JSON.stringify(sanitized))
      } catch {}
    })
    return () => unsub()
  }, [])

  // Fetch and subscribe to fees_structure table for dynamic due calculations
  useEffect(() => {
    fetchCollectionData('fees_structure').then((data) => {
      if (Array.isArray(data) && data.length > 0) {
        setFeeStructures(data)
        try {
          localStorage.setItem('sjes_table_fees_structure', JSON.stringify(data))
        } catch {}
      }
    })
    const unsub = subscribeToCollection('fees_structure', (data) => {
      if (Array.isArray(data)) {
        setFeeStructures(data)
        try {
          localStorage.setItem('sjes_table_fees_structure', JSON.stringify(data))
        } catch {}
      }
    })
    return () => unsub()
  }, [])

  // Push all students to Google Sheet via Web App URL (no Google auth)
  const handleSyncToGoogleSheet = async (studentsList?: Student[]) => {
    const listToSync = studentsList || students
    if (listToSync.length === 0) {
      setToast('No student records to sync')
      return
    }
    setSyncingSheet(true)
    try {
      const res = await syncAllStudentsToGoogleSheet(listToSync)
      if (res.success) {
        const timeStr = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })
        setLastSyncTime(timeStr)
        setToast(`✓ Google Sheet synced (${res.count || listToSync.length} student records) via Web App!`)
      } else {
        setToast(`Google Sheet Sync: ${res.error || 'Failed to sync with Web App'}`)
      }
    } catch (err: any) {
      setToast(`Sheet Sync Failed: ${err.message || 'Unknown error'}`)
    } finally {
      setSyncingSheet(false)
    }
  }

  // Pull records from Google Sheet via Web App URL (no Google auth)
  const handlePullFromGoogleSheet = async () => {
    setSyncingSheet(true)
    try {
      const res = await fetchStudentsFromGoogleSheet()
      if (!res.success || !res.data) {
        throw new Error(res.error || 'Failed to fetch student data from Web App')
      }
      if (res.data.length === 0) {
        setToast(res.error || 'No student rows found in Google Sheet.')
        setSyncingSheet(false)
        return
      }

      const batchRes = await saveBatchDocuments('student_master', 'admission_no', res.data)
      if (!batchRes.success) {
        throw new Error(batchRes.error || 'Failed to save imported students to database')
      }
      const savedIncoming = (batchRes.data && batchRes.data.length > 0 ? batchRes.data : res.data) as Student[]
      setStudents((prev) => {
        const incoming = savedIncoming.map(sanitizeStudentRecord)
        const combined = [...incoming, ...prev]
        const seen = new Set<string>()
        const deduped: Student[] = []
        for (const s of combined) {
          const id = String(s.admission_no || s.student_id || (s as any)._docId || JSON.stringify(s))
          if (!seen.has(id)) {
            seen.add(id)
            deduped.push(s)
          }
        }
        try {
          localStorage.setItem('sjes_table_student_master', JSON.stringify(deduped))
          localStorage.setItem('sjes_table_students', JSON.stringify(deduped))
        } catch {}
        return deduped
      })

      const timeStr = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })
      setLastSyncTime(timeStr)
      setToast(`✓ Successfully imported ${res.data.length} students from Google Sheet via Web App!`)
    } catch (err: any) {
      setToast(`Google Sheet Import Error: ${err.message || err}`)
    } finally {
      setSyncingSheet(false)
    }
  }

  // Connect Google Workspace
  const handleGoogleConnect = async () => {
    try {
      const res = await connectGoogleWorkspace()
      if (res.success) {
        setToast(`Connected to Google Account: ${res.user?.email || 'Authorized'}`)
      } else {
        if (res.isUnauthorizedDomain) {
          setShowDomainModal(true)
        }
        setToast(res.error || 'Google connection failed')
      }
    } catch (err: any) {
      if (String(err?.message || err).includes('unauthorized-domain')) {
        setShowDomainModal(true)
      }
      setToast(err.message || 'Connection error')
    }
  }

  // Quick toggle student Active / Inactive status
  const handleToggleStudentActive = async (student: Student, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    const currentlyActive =
      student.is_active !== false &&
      student.student_status !== 'Inactive' &&
      student.student_status !== 'Left'
    const newActive = !currentlyActive
    const newStatus = newActive ? 'Active' : 'Inactive'

    const updatedStudent: Student = {
      ...student,
      is_active: newActive,
      student_status: newStatus,
      updated_at: new Date().toISOString(),
    }

    const pk = student.admission_no || student.student_id || (student as any)._docId
    const saveRes = await saveDocument('student_master', 'admission_no', {
      ...updatedStudent,
      ...(pk ? { _docId: pk } : {}),
    })

    if (!saveRes.success) {
      setToast(`Failed to update status: ${saveRes.error || 'Database error'}`)
      return
    }

    const persisted = sanitizeStudentRecord({ ...updatedStudent, ...(saveRes.data || {}) })
    setStudents((prev) => {
      const next = prev.map((s) =>
        (student.student_id && s.student_id === student.student_id) ||
        s.admission_no === student.admission_no
          ? persisted
          : s
      )
      try {
        localStorage.setItem('sjes_table_student_master', JSON.stringify(next))
        localStorage.setItem('sjes_table_students', JSON.stringify(next))
      } catch {}
      return next
    })

    setToast(`✓ Student ${student.full_name || student.admission_no} marked as ${newStatus}`)

    if (googleConnected) {
      handleSyncToGoogleSheet()
    }
  }

  // Quick change student status
  const handleQuickChangeStatus = async (student: Student, newStatus: string) => {
    const isActive = newStatus !== 'Inactive' && newStatus !== 'Left'
    const updatedStudent: Student = {
      ...student,
      is_active: isActive,
      student_status: newStatus,
      updated_at: new Date().toISOString(),
    }

    const pk = student.admission_no || student.student_id || (student as any)._docId
    const saveRes = await saveDocument('student_master', 'admission_no', {
      ...updatedStudent,
      ...(pk ? { _docId: pk } : {}),
    })

    if (!saveRes.success) {
      setToast(`Failed to change status: ${saveRes.error || 'Database error'}`)
      return
    }

    const persisted = sanitizeStudentRecord({ ...updatedStudent, ...(saveRes.data || {}) })
    setStudents((prev) => {
      const next = prev.map((s) =>
        (student.student_id && s.student_id === student.student_id) ||
        s.admission_no === student.admission_no
          ? persisted
          : s
      )
      try {
        localStorage.setItem('sjes_table_student_master', JSON.stringify(next))
        localStorage.setItem('sjes_table_students', JSON.stringify(next))
      } catch {}
      return next
    })

    setToast(`✓ ${student.full_name || student.admission_no} status changed to '${newStatus}'`)

    if (googleConnected) {
      handleSyncToGoogleSheet()
    }
  }

  // Filtering
  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      const q = search.toLowerCase()
      const matchSearch =
        !q ||
        (s.full_name && s.full_name.toLowerCase().includes(q)) ||
        (s.admission_no && s.admission_no.toLowerCase().includes(q)) ||
        (s.roll_no && s.roll_no.toLowerCase().includes(q)) ||
        (s.father_name && s.father_name.toLowerCase().includes(q)) ||
        (s.father_mobile && s.father_mobile.includes(q)) ||
        (s.mother_name && s.mother_name.toLowerCase().includes(q)) ||
        (s.mother_mobile && s.mother_mobile.includes(q))

      const matchClass = !filterClass || s.class_name === filterClass
      const matchSection = !filterSection || s.section === filterSection
      const matchGender = !filterGender || s.gender === filterGender
      const matchStatus =
        !filterStatus ||
        (filterStatus.toLowerCase() === 'active'
          ? s.is_active !== false && s.student_status !== 'Inactive'
          : filterStatus.toLowerCase() === 'inactive'
          ? s.is_active === false || s.student_status === 'Inactive'
          : s.student_status?.toLowerCase() === filterStatus.toLowerCase())
      const matchYear = !filterYear || s.academic_year === filterYear

      return matchSearch && matchClass && matchSection && matchGender && matchStatus && matchYear
    })
  }, [students, search, filterClass, filterSection, filterGender, filterStatus, filterYear])

  // Available fee types for the currently selected class
  const availableFeeTypesForClass = useMemo(() => {
    if (!filterClass) return []
    const normClass = filterClass.trim().toUpperCase()
    const matching = feeStructures.filter(
      (fs) => String(fs.class_name || '').trim().toUpperCase() === normClass
    )
    const typesFromStruct = matching
      .map((fs) => String(fs.fee_type || '').trim())
      .filter(Boolean)
    if (typesFromStruct.length > 0) {
      return Array.from(new Set(typesFromStruct))
    }
    return [
      'Monthly Tuition Fee',
      'Admission Fee',
      'Annual / Session Fee',
      'Examination Fee',
      'Computer / Smart Class Fee',
      'Transport Fee',
      'Activity / Sports Fee',
      'Development Fee',
      'Miscellaneous',
    ]
  }, [filterClass, feeStructures])

  // Automatically select the first available fee type when a class is selected
  useEffect(() => {
    if (filterClass && availableFeeTypesForClass.length > 0) {
      if (!selectedFeeType || !availableFeeTypesForClass.includes(selectedFeeType)) {
        setSelectedFeeType(availableFeeTypesForClass[0])
      }
    } else if (!filterClass) {
      setSelectedFeeType('')
    }
  }, [filterClass, availableFeeTypesForClass, selectedFeeType])

  // Look up the specific fee structure for selected (class, feeType)
  const selectedFeeStructure = useMemo(() => {
    if (!filterClass || !selectedFeeType) return null
    const normClass = filterClass.trim().toUpperCase()
    const normType = selectedFeeType.trim().toLowerCase()
    return (
      feeStructures.find(
        (fs) =>
          String(fs.class_name || '').trim().toUpperCase() === normClass &&
          String(fs.fee_type || '').trim().toLowerCase() === normType
      ) || null
    )
  }, [filterClass, selectedFeeType, feeStructures])

  const feeRatePerStudent = useMemo(() => {
    if (selectedFeeStructure && selectedFeeStructure.amount !== undefined && selectedFeeStructure.amount !== null) {
      return Number(selectedFeeStructure.amount) || 0
    }
    return 0
  }, [selectedFeeStructure])

  const studentsInSelectedClass = useMemo(() => {
    if (!filterClass) return []
    return students.filter((s) => s.class_name === filterClass)
  }, [students, filterClass])

  const totalClassDueAmount = useMemo(() => {
    return studentsInSelectedClass.length * feeRatePerStudent
  }, [studentsInSelectedClass.length, feeRatePerStudent])

  const totalPages = Math.ceil(filteredStudents.length / pageSize) || 1
  const paginatedStudents = useMemo(() => {
    const start = (page - 1) * pageSize
    return filteredStudents.slice(start, start + pageSize)
  }, [filteredStudents, page])

  // Open Create / Edit / View
  const openModal = (mode: 'create' | 'edit' | 'view', student?: Student) => {
    setModalMode(mode)
    setSelectedStudent(student || null)
    setActiveTab('personal')
    if (mode === 'create') {
      const year = getCurrentAcademicYear()
      const admNo = `ADM-${Date.now().toString().slice(-4)}`
      setFormState({
        admission_no: admNo,
        admission_date: new Date().toISOString().split('T')[0],
        academic_year: year,
        class_name: classes[0] || 'CLASS I',
        section: 'A',
        student_status: 'New Admission',
        gender: 'Male',
        blood_group: '',
        is_active: true,
        first_name: '',
        middle_name: '',
        last_name: '',
        full_name: '',
      })
    } else if (student) {
      let first = (student as any).first_name || ''
      let middle = (student as any).middle_name || ''
      let last = (student as any).last_name || ''
      if (!first && !last && student.full_name) {
        const tokens = student.full_name.trim().split(/\s+/)
        if (tokens.length === 1) {
          first = tokens[0]
        } else if (tokens.length === 2) {
          first = tokens[0]
          last = tokens[1]
        } else if (tokens.length >= 3) {
          first = tokens[0]
          middle = tokens.slice(1, -1).join(' ')
          last = tokens[tokens.length - 1]
        }
      }

      let fPhoto = student.father_photo_url || ''
      let mPhoto = student.mother_photo_url || ''
      let docObj: Record<string, any> = {}

      // Check document_url
      if (student.document_url && typeof student.document_url === 'string' && student.document_url.trim().startsWith('{')) {
        try {
          docObj = JSON.parse(student.document_url)
          if (!fPhoto) fPhoto = docObj.father_photo_url || docObj.fatherPhotoUrl || ''
          if (!mPhoto) mPhoto = docObj.mother_photo_url || docObj.motherPhotoUrl || ''
        } catch {}
      }

      // Check localStorage extra cache
      if (!fPhoto || !mPhoto) {
        try {
          const allExtra = JSON.parse(localStorage.getItem('sjes_escort_cards_extra') || '{}')
          const ex = allExtra[student.student_id || ''] || allExtra[student.admission_no || ''] || allExtra[student.full_name || '']
          if (ex) {
            if (!fPhoto) fPhoto = ex.fatherPhotoUrl || ex.father_photo_url || ''
            if (!mPhoto) mPhoto = ex.motherPhotoUrl || ex.mother_photo_url || ''
          }
        } catch {}
      }

      setFormState({
        ...student,
        first_name: first,
        middle_name: middle,
        last_name: last,
        blood_group: student.blood_group === 'Unknown' ? '' : (student.blood_group || ''),
        mobile_primary: (student as any).mobile_primary || (student as any).mobile || '',
        student_email: (student as any).student_email || (student as any).email || '',
        emergency_contact_phone: (student as any).emergency_contact_phone || (student as any).emergency_phone || '',
        admission_date: (student as any).admission_date || (student as any).enrollment_date || '',
        previous_class: (student as any).previous_class || (student as any).previous_marks || '',
        birth_certificate_no: (student as any).birth_certificate_no || (student as any).tc_no || '',
        house_name: (student as any).house_name || (student as any).house_group || '',
        whatsapp_no: (student as any).whatsapp_no || docObj.whatsapp_no || '',
        city: (student as any).city || docObj.city || '',
        state: (student as any).state || docObj.state || '',
        pincode: (student as any).pincode || docObj.pincode || '',
        aadhaar_no: (student as any).aadhaar_no || docObj.aadhaar_no || '',
        transport_mode: (student as any).transport_mode || docObj.transport_mode || '',
        bus_route: (student as any).bus_route || docObj.bus_route || '',
        father_photo_url: fPhoto,
        mother_photo_url: mPhoto,
      })
    }
  }

  const closeModal = () => {
    setModalMode(null)
    setSelectedStudent(null)
    setFormState({})
  }

  // Update Field helper
  const updateForm = (key: keyof Student, value: unknown) => {
    setFormState((prev) => ({
      ...prev,
      [key]: value,
    }))
  }

  // Synchronize first, middle, last name with full_name
  const handleNameChange = (field: 'first_name' | 'middle_name' | 'last_name', value: string) => {
    setFormState((prev) => {
      const updated = { ...prev, [field]: value }
      const parts = [
        updated.first_name || '',
        updated.middle_name || '',
        updated.last_name || '',
      ].filter(Boolean)
      updated.full_name = parts.join(' ')
      return updated
    })
  }

  // Google Drive Photo Upload Handler
  const handlePhotoUpload = async (
    file: File | null,
    photoType: 'student' | 'father' | 'mother'
  ) => {
    if (!file) return

    // Immediately show instant object preview
    const instantPreview = URL.createObjectURL(file)
    if (photoType === 'student') updateForm('student_photo_url', instantPreview)
    if (photoType === 'father') updateForm('father_photo_url', instantPreview)
    if (photoType === 'mother') updateForm('mother_photo_url', instantPreview)

    const setLoader =
      photoType === 'student'
        ? setUploadingStudentPhoto
        : photoType === 'father'
        ? setUploadingFatherPhoto
        : setUploadingMotherPhoto

    setLoader(true)
    try {
      const studentIdentifier = formState.full_name || formState.admission_no || 'Student'
      const res = await uploadPhotoToGoogleDrive(file, photoType, studentIdentifier)

      if (res.success && res.url) {
        if (photoType === 'student') updateForm('student_photo_url', res.url)
        if (photoType === 'father') updateForm('father_photo_url', res.url)
        if (photoType === 'mother') updateForm('mother_photo_url', res.url)
        setToast(`${photoType === 'student' ? 'Student' : photoType === 'father' ? "Father's" : "Mother's"} photo saved to Google Drive!`)
      } else {
        // Fallback to storage if Google Drive API is not active
        const identifier = formState.admission_no || formState.full_name || 'student'
        const fallbackUrl = await uploadToFirebaseStorage(
          file,
          `student_${identifier}_${photoType}.jpg`,
          'studen_photo_master'
        )
        if (photoType === 'student') updateForm('student_photo_url', fallbackUrl)
        if (photoType === 'father') updateForm('father_photo_url', fallbackUrl)
        if (photoType === 'mother') updateForm('mother_photo_url', fallbackUrl)
        setToast(`${photoType === 'student' ? 'Student' : photoType === 'father' ? "Father's" : "Mother's"} photo saved successfully!`)
      }
    } catch (err: any) {
      setToast(err.message || 'Photo upload error')
    } finally {
      setLoader(false)
    }
  }

  // Cloud Storage Photo Upload Handler
  const handleCloudPhotoUpload = async (
    file: File | null,
    photoType: 'student' | 'father' | 'mother'
  ) => {
    if (!file) return

    // Immediately show instant object preview
    const instantPreview = URL.createObjectURL(file)
    if (photoType === 'student') updateForm('student_photo_url', instantPreview)
    if (photoType === 'father') updateForm('father_photo_url', instantPreview)
    if (photoType === 'mother') updateForm('mother_photo_url', instantPreview)

    const setLoader =
      photoType === 'student'
        ? setUploadingStudentPhoto
        : photoType === 'father'
        ? setUploadingFatherPhoto
        : setUploadingMotherPhoto

    setLoader(true)
    try {
      const identifier = formState.admission_no || 'student'
      const url = await uploadToFirebaseStorage(
        file,
        `student_${identifier}_${photoType}.jpg`,
        'student_photos'
      )
      if (photoType === 'student') updateForm('student_photo_url', url)
      if (photoType === 'father') updateForm('father_photo_url', url)
      if (photoType === 'mother') updateForm('mother_photo_url', url)
      setToast(`${photoType === 'student' ? 'Student' : photoType === 'father' ? "Father's" : "Mother's"} photo uploaded to Cloud Storage`)
    } catch (err: any) {
      setToast(err.message || 'Photo upload failed')
    } finally {
      setLoader(false)
    }
  }

  // Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const calculatedFullName =
      formState.full_name?.trim() ||
      [formState.first_name, formState.middle_name, formState.last_name]
        .filter(Boolean)
        .join(' ')
        .trim()

    if (!formState.admission_no?.trim() || !calculatedFullName || !formState.class_name) {
      setToast('Please fill in Admission No, Name, and Class.')
      return
    }

    setSubmitting(true)
    try {
      const cleanedAdmissionNo = String(formState.admission_no).trim()
      const cleanBloodGroup =
        formState.blood_group && String(formState.blood_group).trim().toLowerCase() !== 'unknown'
          ? String(formState.blood_group).trim().slice(0, 5)
          : null

      // 1. Pack father_photo_url, mother_photo_url and extra contact/health metadata into document_url JSON
      let docParsed: Record<string, any> = {}
      if (formState.document_url && typeof formState.document_url === 'string' && formState.document_url.trim().startsWith('{')) {
        try { docParsed = JSON.parse(formState.document_url) } catch {}
      } else if (formState.document_url && typeof formState.document_url === 'string' && formState.document_url.trim()) {
        docParsed.doc_link = formState.document_url.trim()
      }
      const docPayload = {
        ...docParsed,
        father_photo_url: formState.father_photo_url || '',
        mother_photo_url: formState.mother_photo_url || '',
        father_name: formState.father_name || '',
        father_mobile: formState.father_mobile || '',
        mother_name: formState.mother_name || '',
        mother_mobile: formState.mother_mobile || '',
        whatsapp_no: (formState as any).whatsapp_no || '',
        city: (formState as any).city || '',
        state: (formState as any).state || '',
        pincode: (formState as any).pincode || '',
        aadhaar_no: (formState as any).aadhaar_no || '',
        transport_mode: (formState as any).transport_mode || '',
        bus_route: (formState as any).bus_route || '',
        updated_at: new Date().toISOString(),
      }

      const payload: Record<string, unknown> = {
        ...formState,
        admission_no: cleanedAdmissionNo,
        full_name: calculatedFullName,
        first_name: formState.first_name ? String(formState.first_name).trim() : null,
        middle_name: formState.middle_name ? String(formState.middle_name).trim() : null,
        last_name: formState.last_name ? String(formState.last_name).trim() : null,
        date_of_birth: formState.date_of_birth ? String(formState.date_of_birth).trim() : null,
        admission_date: (formState as any).admission_date
          ? String((formState as any).admission_date).trim()
          : (formState as any).enrollment_date
          ? String((formState as any).enrollment_date).trim()
          : null,
        blood_group: cleanBloodGroup,
        mobile_primary: (formState as any).mobile_primary || (formState as any).mobile || null,
        student_email: (formState as any).student_email || (formState as any).email || null,
        emergency_contact_phone: (formState as any).emergency_contact_phone || (formState as any).emergency_phone || null,
        previous_class: (formState as any).previous_class || (formState as any).previous_marks || null,
        birth_certificate_no: (formState as any).birth_certificate_no || (formState as any).tc_no || null,
        house_name: (formState as any).house_name || (formState as any).house_group || null,
        document_url: JSON.stringify(docPayload),
        roll_no: formState.roll_no ? String(formState.roll_no).trim() : null,
        academic_year: formState.academic_year || getCurrentAcademicYear(),
        student_status: formState.student_status || 'Active',
        is_active: formState.is_active !== false && formState.student_status !== 'Inactive' && formState.student_status !== 'Left',
      }

      // Preserve existing UUID student_id only if it is actually a valid UUID
      const existingUuid =
        (selectedStudent?.student_id && isUUID(selectedStudent.student_id) ? selectedStudent.student_id : null) ||
        (formState.student_id && isUUID(formState.student_id) ? formState.student_id : null)

      if (existingUuid) {
        payload.student_id = existingUuid
      } else {
        delete payload.student_id
      }
      delete payload._docId

      // 2. Save to Supabase student_master and verify result
      const saveRes = await saveDocument('student_master', 'admission_no', payload)
      if (!saveRes.success) {
        throw new Error(saveRes.error || 'Failed to save student record to database')
      }

      const savedRow = saveRes.data || {}
      const resolvedStudentId = savedRow.student_id || existingUuid

      // 3. Save/Update Father & Mother escort records into Supabase escort_card table without creating duplicates
      const todayIso = new Date().toISOString().slice(0, 10)
      const upsertEscortRelation = async (
        relation: 'Father' | 'Mother',
        escortName: string,
        mobile: string,
        photoUrl: string
      ) => {
        if (!supabase) return
        try {
          const { data: existingEscorts } = await supabase
            .from('escort_card')
            .select('card_id')
            .eq('student_name', calculatedFullName)
            .eq('relation', relation)
            .limit(1)

          const escortData = {
            student_name: calculatedFullName,
            class_name: formState.class_name,
            escort_name: escortName || relation,
            relation,
            mobile: mobile || null,
            photo_url: photoUrl || null,
            issue_date: todayIso,
            is_active: true,
          }

          if (existingEscorts && existingEscorts.length > 0 && existingEscorts[0].card_id) {
            await supabase
              .from('escort_card')
              .update(escortData)
              .eq('card_id', existingEscorts[0].card_id)
          } else {
            await supabase.from('escort_card').insert([escortData])
          }
        } catch (escErr) {
          console.warn(`Escort card ${relation.toLowerCase()} save error:`, escErr)
        }
      }

      if (formState.father_name || formState.father_photo_url) {
        await upsertEscortRelation(
          'Father',
          String(formState.father_name || 'Father'),
          String(formState.father_mobile || ''),
          String(formState.father_photo_url || '')
        )
      }

      if (formState.mother_name || formState.mother_photo_url) {
        await upsertEscortRelation(
          'Mother',
          String(formState.mother_name || 'Mother'),
          String(formState.mother_mobile || ''),
          String(formState.mother_photo_url || '')
        )
      }

      // 4. Update sjes_escort_cards_extra cache in localStorage
      try {
        const allExtra = JSON.parse(localStorage.getItem('sjes_escort_cards_extra') || '{}')
        const extraObj = {
          fatherName: formState.father_name || '',
          fatherContact: formState.father_mobile || '',
          fatherPhotoUrl: formState.father_photo_url || '',
          motherName: formState.mother_name || '',
          motherContact: formState.mother_mobile || '',
          motherPhotoUrl: formState.mother_photo_url || '',
          studentName: calculatedFullName,
          className: formState.class_name || '',
          updatedAt: new Date().toISOString(),
        }
        if (resolvedStudentId) allExtra[String(resolvedStudentId)] = extraObj
        if (cleanedAdmissionNo) allExtra[cleanedAdmissionNo] = extraObj
        allExtra[calculatedFullName] = extraObj
        localStorage.setItem('sjes_escort_cards_extra', JSON.stringify(allExtra))
      } catch {}

      await logActivity({
        action: `${modalMode === 'create' ? 'Admitted' : 'Updated'} student: ${calculatedFullName} (${cleanedAdmissionNo})`,
        module: 'student_master',
      })

      // 5. Update local state and cache from persisted DB row
      const studentResult: Student = sanitizeStudentRecord({
        ...payload,
        ...savedRow,
        father_photo_url: formState.father_photo_url || '',
        mother_photo_url: formState.mother_photo_url || '',
      })

      const previousAdm = selectedStudent?.admission_no
      const updatedList =
        modalMode === 'create'
          ? [studentResult, ...students.filter((s) => s.admission_no !== studentResult.admission_no)]
          : students.map((s) =>
              (resolvedStudentId && s.student_id === resolvedStudentId) ||
              s.admission_no === studentResult.admission_no ||
              (previousAdm && s.admission_no === previousAdm)
                ? studentResult
                : s
            )

      setStudents(updatedList)
      try {
        localStorage.setItem('sjes_table_student_master', JSON.stringify(updatedList))
        localStorage.setItem('sjes_table_students', JSON.stringify(updatedList))
      } catch {}

      closeModal()
      setToast(`Student ${calculatedFullName} saved permanently to database!`)

      // Background Google Sheet Sync
      syncAllStudentsToGoogleSheet(updatedList).then((res) => {
        if (res.success) {
          setLastSyncTime(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }))
        }
      })
    } catch (err: any) {
      console.error('Save student error:', err)
      setToast(err?.message || 'Operation failed — student was not saved.')
    } finally {
      setSubmitting(false)
    }
  }

  // Delete Student
  const handleDelete = (student: Student) => {
    const sId = (student as any)._docId || student.student_id || student.admission_no
    if (!sId) return
    setDeleteConfirmStudent(student)
  }

  const confirmDeleteStudent = async () => {
    const student = deleteConfirmStudent
    if (!student) return
    const sId = (student as any)._docId || student.student_id || student.admission_no
    if (!sId) {
      setDeleteConfirmStudent(null)
      return
    }
    setDeletingStudent(true)
    try {
      const delRes = await deleteDocument('student_master', sId, student, student.student_id ? 'student_id' : 'admission_no')
      if (!delRes.success) {
        throw new Error(delRes.error || 'Failed to delete student from database')
      }
      await logActivity({
        action: `Deleted student: ${student.full_name} (${student.admission_no})`,
        module: 'student_master',
      })

      const remaining = students.filter(
        (s) =>
          !(
            (student.student_id && s.student_id === student.student_id) ||
            (student.admission_no && s.admission_no === student.admission_no)
          )
      )
      setStudents(remaining)
      try {
        localStorage.setItem('sjes_table_student_master', JSON.stringify(remaining))
        localStorage.setItem('sjes_table_students', JSON.stringify(remaining))
      } catch {}
      setDeleteConfirmStudent(null)
      setToast('Student record deleted from database.')

      // Sync remaining to Google Sheet
      syncAllStudentsToGoogleSheet(remaining).then((res) => {
        if (res.success) {
          setLastSyncTime(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }))
        }
      })
    } catch (err: any) {
      setToast(err?.message || 'Delete failed')
    } finally {
      setDeletingStudent(false)
    }
  }

  // Export CSV (Clean matching headers)
  const handleExportCsv = () => {
    const rows = filteredStudents.map((s) => [
      `"${String(s.admission_no || '').replace(/"/g, '""')}"`,
      `"${String(s.roll_no || '').replace(/"/g, '""')}"`,
      `"${String(s.academic_year || '2026-27').replace(/"/g, '""')}"`,
      `"${String(s.class_name || '').replace(/"/g, '""')}"`,
      `"${String(s.section || 'A').replace(/"/g, '""')}"`,
      `"${String(s.student_status || 'Active').replace(/"/g, '""')}"`,
      `"${String(s.full_name || '').replace(/"/g, '""')}"`,
      `"${String(s.date_of_birth || '').replace(/"/g, '""')}"`,
      `"${String(s.gender || 'Male').replace(/"/g, '""')}"`,
      `"${String(s.blood_group || '').replace(/"/g, '""')}"`,
      `"${String(s.student_photo_url || '').replace(/"/g, '""')}"`,
      `"${String(s.father_name || '').replace(/"/g, '""')}"`,
      `"${String(s.father_mobile || '').replace(/"/g, '""')}"`,
      `"${String(s.father_occupation || '').replace(/"/g, '""')}"`,
      `"${String(s.father_photo_url || '').replace(/"/g, '""')}"`,
      `"${String(s.mother_name || '').replace(/"/g, '""')}"`,
      `"${String(s.mother_mobile || '').replace(/"/g, '""')}"`,
      `"${String(s.mother_occupation || '').replace(/"/g, '""')}"`,
      `"${String(s.mother_photo_url || '').replace(/"/g, '""')}"`,
      `"${String(s.address || '').replace(/"/g, '""')}"`,
    ])

    const csv = [STUDENT_SHEET_HEADERS.slice(0, 20).join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `Student_Data_Roster_${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    setToast('Student roster exported to clean CSV')
  }

  // Clean Sample CSV Download
  const handleDownloadCleanSample = () => {
    const headers = STUDENT_SHEET_HEADERS.slice(0, 20)
    const sampleRow1 = [
      'ADM-2026-001',
      '1',
      '2026-27',
      'CLASS I',
      'A',
      'Active',
      'Aarav Sharma',
      '2016-05-15',
      'Male',
      'A+',
      'https://lh3.googleusercontent.com/d/1sample_student_id',
      'Rajesh Sharma',
      '9876543210',
      'Business',
      'https://lh3.googleusercontent.com/d/1sample_father_id',
      'Sunita Sharma',
      '9876543220',
      'Homemaker',
      'https://lh3.googleusercontent.com/d/1sample_mother_id',
      'Station Road, Dankuni, Hooghly, WB',
    ]

    const csvContent = [headers.join(','), sampleRow1.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `Student_Data_Sample_Template.csv`
    link.click()
    setToast('Downloaded clean Student Data CSV template')
  }

  return (
    <div className="module-view">
      <div className={ledgerState.open || tcState.open ? 'no-print' : ''}>
      {/* Studio Header */}
      <div className="module-hero">
        <div className="hero-left">
          <div className="hero-title-row">
            <h1>Student Master Studio</h1>
            <span className="count-badge">{filteredStudents.length} Students</span>
          </div>
        </div>
        <div className="hero-actions" style={{ flexWrap: 'wrap' }}>
          <button
            className="btn-secondary"
            onClick={() => setShowPromotionModal(true)}
            title="Promote students to next class & academic session"
            style={{ background: '#eff6ff', color: '#1e40af', borderColor: '#bfdbfe', fontWeight: 700 }}
          >
            <ArrowUpCircle size={16} /> Promote Class
          </button>
          <button
            className="btn-secondary"
            onClick={() => setLedgerState({ open: true, tab: 'outstanding', student: null })}
            title="View Student Ledgers & School-Wide Outstanding Dues"
            style={{ background: '#fff7ed', color: '#c2410c', borderColor: '#fed7aa', fontWeight: 700 }}
          >
            <BookOpen size={16} /> Ledger &amp; Dues
          </button>
          <button
            className="btn-secondary"
            onClick={() => setTcState({ open: true, student: null })}
            title="Generate Transfer Certificate (₹500 Chargeable)"
            style={{ background: '#f0fdf4', color: '#15803d', borderColor: '#bbf7d0', fontWeight: 700 }}
          >
            <FileCheck2 size={16} /> Issue TC (₹500)
          </button>
          <button
            className="btn-secondary"
            onClick={handleDownloadCleanSample}
            title="Download clean sample CSV template without unneeded fields"
          >
            <Download size={16} /> Sample CSV
          </button>
          <button
            className="btn-secondary"
            onClick={() => setShowCsvModal(true)}
            title="Import student roster from CSV"
          >
            <Upload size={16} /> Import CSV
          </button>
          <button
            className="btn-secondary"
            onClick={handleExportCsv}
            title="Export full filtered roster to CSV"
          >
            <Download size={16} /> Export
          </button>
          <button className="btn-secondary" onClick={loadStudents} title="Reload records">
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
          </button>
          <button className="btn-primary" onClick={() => openModal('create')}>
            <Plus size={16} /> New Admission
          </button>
        </div>
      </div>

      {/* Quick Status Filter Tabs */}
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap' }}>
        <button
          onClick={() => {
            setFilterStatus('')
            setPage(1)
          }}
          style={{
            padding: '6px 14px',
            borderRadius: '20px',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
            border: !filterStatus ? '2px solid #1e40af' : '1px solid #cbd5e1',
            background: !filterStatus ? '#eff6ff' : '#ffffff',
            color: !filterStatus ? '#1e40af' : '#475569',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            transition: 'all 0.15s ease',
          }}
        >
          <span>All Students</span>
          <span
            style={{
              background: !filterStatus ? '#1e40af' : '#e2e8f0',
              color: !filterStatus ? '#ffffff' : '#475569',
              padding: '1px 6px',
              borderRadius: '10px',
              fontSize: '11px',
            }}
          >
            {students.length}
          </span>
        </button>

        <button
          onClick={() => {
            setFilterStatus('Active')
            setPage(1)
          }}
          style={{
            padding: '6px 14px',
            borderRadius: '20px',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
            border: filterStatus === 'Active' ? '2px solid #16a34a' : '1px solid #cbd5e1',
            background: filterStatus === 'Active' ? '#f0fdf4' : '#ffffff',
            color: filterStatus === 'Active' ? '#15803d' : '#475569',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            transition: 'all 0.15s ease',
          }}
        >
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#16a34a' }} />
          <span>Active (Enrolled)</span>
          <span
            style={{
              background: filterStatus === 'Active' ? '#16a34a' : '#e2e8f0',
              color: filterStatus === 'Active' ? '#ffffff' : '#475569',
              padding: '1px 6px',
              borderRadius: '10px',
              fontSize: '11px',
            }}
          >
            {students.filter((s) => s.is_active !== false && s.student_status !== 'Inactive' && s.student_status !== 'Left').length}
          </span>
        </button>

        <button
          onClick={() => {
            setFilterStatus('Inactive')
            setPage(1)
          }}
          style={{
            padding: '6px 14px',
            borderRadius: '20px',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
            border: filterStatus === 'Inactive' ? '2px solid #dc2626' : '1px solid #cbd5e1',
            background: filterStatus === 'Inactive' ? '#fef2f2' : '#ffffff',
            color: filterStatus === 'Inactive' ? '#b91c1c' : '#475569',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            transition: 'all 0.15s ease',
          }}
        >
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#dc2626' }} />
          <span>Inactive / Left</span>
          <span
            style={{
              background: filterStatus === 'Inactive' ? '#dc2626' : '#e2e8f0',
              color: filterStatus === 'Inactive' ? '#ffffff' : '#475569',
              padding: '1px 6px',
              borderRadius: '10px',
              fontSize: '11px',
            }}
          >
            {students.filter((s) => s.is_active === false || s.student_status === 'Inactive' || s.student_status === 'Left').length}
          </span>
        </button>

        <button
          onClick={() => {
            setFilterStatus('New Admission')
            setPage(1)
          }}
          style={{
            padding: '6px 14px',
            borderRadius: '20px',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
            border: filterStatus === 'New Admission' ? '2px solid #2563eb' : '1px solid #cbd5e1',
            background: filterStatus === 'New Admission' ? '#eff6ff' : '#ffffff',
            color: filterStatus === 'New Admission' ? '#1d4ed8' : '#475569',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            transition: 'all 0.15s ease',
          }}
        >
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#2563eb' }} />
          <span>New Admissions</span>
          <span
            style={{
              background: filterStatus === 'New Admission' ? '#2563eb' : '#e2e8f0',
              color: filterStatus === 'New Admission' ? '#ffffff' : '#475569',
              padding: '1px 6px',
              borderRadius: '10px',
              fontSize: '11px',
            }}
          >
            {students.filter((s) => s.student_status === 'New Admission').length}
          </span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="studio-filters-card">
        <div className="search-box">
          <Search size={18} />
          <input
            type="text"
            placeholder="Search by name, admission no, roll no, mobile, father or mother name..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
          />
          {search && (
            <button className="clear-search" onClick={() => setSearch('')}>
              <X size={14} />
            </button>
          )}
        </div>

        <div className="filter-group">
          <select
            value={filterClass}
            onChange={(e) => {
              setFilterClass(e.target.value)
              setPage(1)
            }}
          >
            <option value="">All Classes</option>
            {classes.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={filterSection}
            onChange={(e) => {
              setFilterSection(e.target.value)
              setPage(1)
            }}
          >
            <option value="">All Sections</option>
            <option value="A">Section A</option>
            <option value="B">Section B</option>
            <option value="C">Section C</option>
            <option value="D">Section D</option>
          </select>

          <select
            value={filterGender}
            onChange={(e) => {
              setFilterGender(e.target.value)
              setPage(1)
            }}
          >
            <option value="">All Genders</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
            <option value="Other">Other</option>
          </select>

          <select
            value={filterStatus}
            onChange={(e) => {
              setFilterStatus(e.target.value)
              setPage(1)
            }}
          >
            <option value="">All Statuses</option>
            <option value="Active">Active (Enrolled)</option>
            <option value="Inactive">Inactive</option>
            <option value="New Admission">New Admission</option>
            <option value="Promoted">Promoted</option>
            <option value="Left">Left</option>
            <option value="Alumni">Alumni</option>
          </select>

          <select
            value={filterYear}
            onChange={(e) => {
              setFilterYear(e.target.value)
              setPage(1)
            }}
          >
            <option value="">All Academic Years</option>
            {ACADEMIC_YEAR_OPTIONS.map((yr) => (
              <option key={yr} value={yr}>
                {yr} {yr === CURRENT_ACADEMIC_YEAR ? '(Current)' : ''}
              </option>
            ))}
          </select>

          {(filterClass || filterSection || filterGender || filterStatus || filterYear || search) && (
            <button
              className="btn-reset-filters"
              onClick={() => {
                setSearch('')
                setFilterClass('')
                setFilterSection('')
                setFilterGender('')
                setFilterStatus('')
                setFilterYear('')
                setPage(1)
              }}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Class & Fee Structure Assessment Banner */}
      <div
        style={{
          background: filterClass ? '#f0fdf4' : '#f8fafc',
          border: `1.5px solid ${filterClass ? '#86efac' : '#e2e8f0'}`,
          borderRadius: '12px',
          padding: '14px 18px',
          marginBottom: '16px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '14px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              background: filterClass ? '#15803d' : '#64748b',
              color: '#fff',
              flexShrink: 0,
            }}
          >
            <Calculator size={20} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '13px', fontWeight: 800, color: '#0f172a' }}>
                Class Fee Structure &amp; Due Calculator
              </span>
              {filterClass && (
                <span
                  style={{
                    background: '#dcfce7',
                    color: '#166534',
                    padding: '2px 8px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    fontWeight: 800,
                  }}
                >
                  Class: {filterClass} ({studentsInSelectedClass.length} Students)
                </span>
              )}
            </div>
            <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
              {filterClass
                ? 'Select a Fee Type below to calculate student fee dues based on fees_structure master table'
                : 'Select a class in the filter dropdown above or below to review students and calculate dues'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>Filter Class:</span>
            <select
              value={filterClass}
              onChange={(e) => {
                setFilterClass(e.target.value)
                setPage(1)
              }}
              style={{
                padding: '7px 12px',
                borderRadius: '8px',
                border: '1.5px solid #cbd5e1',
                fontSize: '13px',
                fontWeight: 700,
                background: '#fff',
                color: '#0f172a',
                cursor: 'pointer',
              }}
            >
              <option value="">-- Choose Class --</option>
              {classes.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {filterClass && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#166534' }}>Fee Type:</span>
                <select
                  value={selectedFeeType}
                  onChange={(e) => setSelectedFeeType(e.target.value)}
                  style={{
                    padding: '7px 12px',
                    borderRadius: '8px',
                    border: '1.5px solid #16a34a',
                    fontSize: '13px',
                    fontWeight: 700,
                    background: '#fff',
                    color: '#166534',
                    cursor: 'pointer',
                  }}
                >
                  {availableFeeTypesForClass.map((ft) => (
                    <option key={ft} value={ft}>
                      {ft}
                    </option>
                  ))}
                </select>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  background: '#ffffff',
                  padding: '6px 14px',
                  borderRadius: '8px',
                  border: '1px solid #bbf7d0',
                }}
              >
                <div>
                  <div style={{ fontSize: '10px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                    Fee Rate
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 900, color: '#15803d' }}>
                    ₹{feeRatePerStudent.toLocaleString('en-IN')}
                  </div>
                </div>
                <div style={{ height: '24px', width: '1px', background: '#e2e8f0' }} />
                <div>
                  <div style={{ fontSize: '10px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                    Total Class Due ({studentsInSelectedClass.length} Students)
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 900, color: '#0f172a' }}>
                    ₹{totalClassDueAmount.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Student Data Table */}
      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ width: '48px' }}>Photo</th>
              <th>Adm No</th>
              <th>Student Name</th>
              <th>Class &amp; Sec</th>
              <th>Roll</th>
              <th>Father Details &amp; Photo</th>
              <th>Mother Details &amp; Photo</th>
              <th>Status</th>
              {filterClass && (
                <th style={{ color: '#166534', background: '#f0fdf4' }}>
                  Due Amount ({selectedFeeType || 'Fee'})
                </th>
              )}
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={filterClass ? 10 : 9} style={{ textAlign: 'center', padding: '40px' }}>
                  <RefreshCw size={24} className="spin" style={{ margin: '0 auto 8px' }} />
                  <div>Loading student directory...</div>
                </td>
              </tr>
            ) : paginatedStudents.length === 0 ? (
              <tr>
                <td colSpan={filterClass ? 10 : 9} style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                  <User size={36} style={{ margin: '0 auto 8px', opacity: 0.4 }} />
                  <div style={{ fontWeight: 600 }}>No students found matching current filters.</div>
                  <div style={{ fontSize: '13px', marginTop: '4px' }}>
                    Click &ldquo;New Admission&rdquo; or &ldquo;Import CSV&rdquo; to add student records.
                  </div>
                </td>
              </tr>
            ) : (
              paginatedStudents.map((student) => {
                const studentImg = formatImageUrl(student.student_photo_url)
                const fatherImg = formatImageUrl(student.father_photo_url)
                const motherImg = formatImageUrl(student.mother_photo_url)

                return (
                  <tr key={student.admission_no || student.student_id}>
                    <td>
                      <div
                        style={{
                          width: '38px',
                          height: '38px',
                          borderRadius: '50%',
                          overflow: 'hidden',
                          background: '#f1f5f9',
                          border: '1px solid #e2e8f0',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {studentImg ? (
                          <img
                            src={studentImg}
                            alt={student.full_name}
                            onError={handleImageError}
                            referrerPolicy="no-referrer"
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <User size={18} color="#94a3b8" />
                        )}
                      </div>
                    </td>
                    <td>
                      <b style={{ color: '#1e40af' }}>{student.admission_no}</b>
                      {student.academic_year && (
                        <div style={{ fontSize: '11px', color: '#64748b' }}>{student.academic_year}</div>
                      )}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{student.full_name}</div>
                    </td>
                    <td>
                      <span
                        style={{
                          background: '#e0f2fe',
                          color: '#0369a1',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          fontWeight: 700,
                          fontSize: '12px',
                        }}
                      >
                        {student.class_name} - {student.section || 'A'}
                      </span>
                    </td>
                    <td>
                      <span style={{ fontWeight: 600 }}>{student.roll_no || '-'}</span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div
                          style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '50%',
                            overflow: 'hidden',
                            background: '#f8fafc',
                            border: '1px solid #cbd5e1',
                            flexShrink: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {fatherImg ? (
                            <img
                              src={fatherImg}
                              alt="Father"
                              onError={handleImageError}
                              referrerPolicy="no-referrer"
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          ) : (
                            <User size={14} color="#94a3b8" />
                          )}
                        </div>
                        <div>
                          <div style={{ fontSize: '13px', fontWeight: 600 }}>{student.father_name || '-'}</div>
                          <div style={{ fontSize: '11px', color: '#64748b' }}>
                            {student.father_occupation ? `${student.father_occupation} • ` : ''}
                            {student.father_mobile || ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div
                          style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '50%',
                            overflow: 'hidden',
                            background: '#f8fafc',
                            border: '1px solid #cbd5e1',
                            flexShrink: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {motherImg ? (
                            <img
                              src={motherImg}
                              alt="Mother"
                              onError={handleImageError}
                              referrerPolicy="no-referrer"
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          ) : (
                            <User size={14} color="#94a3b8" />
                          )}
                        </div>
                        <div>
                          <div style={{ fontSize: '13px', fontWeight: 600 }}>{student.mother_name || '-'}</div>
                          <div style={{ fontSize: '11px', color: '#64748b' }}>
                            {student.mother_occupation ? `${student.mother_occupation} • ` : ''}
                            {student.mother_mobile || ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      {(() => {
                        const isActive =
                          student.is_active !== false &&
                          student.student_status !== 'Inactive' &&
                          student.student_status !== 'Left'
                        const statusLabel = student.student_status || (isActive ? 'Active' : 'Inactive')
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                            <button
                              type="button"
                              onClick={(e) => handleToggleStudentActive(student, e)}
                              title={`Click to set ${isActive ? 'Inactive' : 'Active'}`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                padding: '3px 9px',
                                borderRadius: '12px',
                                fontSize: '11px',
                                fontWeight: 700,
                                background:
                                  isActive && statusLabel === 'Active'
                                    ? '#dcfce7'
                                    : statusLabel === 'New Admission'
                                    ? '#dbeafe'
                                    : statusLabel === 'Promoted'
                                    ? '#fef3c7'
                                    : '#fee2e2',
                                color:
                                  isActive && statusLabel === 'Active'
                                    ? '#15803d'
                                    : statusLabel === 'New Admission'
                                    ? '#1d4ed8'
                                    : statusLabel === 'Promoted'
                                    ? '#b45309'
                                    : '#b91c1c',
                                border: `1px solid ${
                                  isActive && statusLabel === 'Active'
                                    ? '#86efac'
                                    : statusLabel === 'New Admission'
                                    ? '#93c5fd'
                                    : statusLabel === 'Promoted'
                                    ? '#fde68a'
                                    : '#fca5a5'
                                }`,
                                cursor: 'pointer',
                                transition: 'all 0.15s ease',
                              }}
                            >
                              <span
                                style={{
                                  width: '6px',
                                  height: '6px',
                                  borderRadius: '50%',
                                  background:
                                    isActive && statusLabel === 'Active'
                                      ? '#16a34a'
                                      : statusLabel === 'New Admission'
                                      ? '#2563eb'
                                      : statusLabel === 'Promoted'
                                      ? '#d97706'
                                      : '#dc2626',
                                }}
                              />
                              {statusLabel}
                            </button>
                            <span style={{ fontSize: '10px', color: '#64748b' }}>
                              {isActive ? 'Enrolled' : 'Not Active'}
                            </span>
                          </div>
                        )
                      })()}
                    </td>
                    {filterClass && (
                      <td style={{ background: '#fcfdfc' }}>
                        <div style={{ fontWeight: 800, color: '#15803d', fontSize: '13px' }}>
                          ₹{feeRatePerStudent.toLocaleString('en-IN')}
                        </div>
                        {selectedFeeStructure && selectedFeeStructure.frequency && (
                          <div style={{ fontSize: '10px', color: '#64748b' }}>
                            {selectedFeeStructure.frequency}
                          </div>
                        )}
                      </td>
                    )}
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '4px' }}>
                        <button
                          className="action-btn"
                          title={`View Fee Ledger for ${student.full_name}`}
                          onClick={() => setLedgerState({ open: true, tab: 'ledger', student })}
                          style={{ color: '#c2410c' }}
                        >
                          <BookOpen size={15} />
                        </button>
                        <button
                          className="action-btn"
                          title={`Issue Transfer Certificate (₹500) for ${student.full_name}`}
                          onClick={() => setTcState({ open: true, student })}
                          style={{ color: '#0f3661' }}
                        >
                          <FileCheck2 size={15} />
                        </button>
                        {onNavigateToFees && (
                          <button
                            className="action-btn"
                            title={`Collect Fee for ${student.full_name}`}
                            onClick={() => onNavigateToFees(student.student_id || student.admission_no || '')}
                            style={{ color: '#16a34a' }}
                          >
                            <IndianRupee size={15} />
                          </button>
                        )}
                        <button
                          className="action-btn"
                          title="View Profile"
                          onClick={() => openModal('view', student)}
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          className="action-btn"
                          title="Edit Student"
                          onClick={() => openModal('edit', student)}
                        >
                          <Edit3 size={15} />
                        </button>
                        {onNavigateToIdCard && (
                          <button
                            className="action-btn"
                            title="Generate Student ID Card"
                            onClick={() => onNavigateToIdCard(student.admission_no || '')}
                          >
                            <CreditCard size={15} color="#2563eb" />
                          </button>
                        )}
                        <button
                          className="action-btn delete-btn"
                          title="Delete Record"
                          onClick={() => handleDelete(student)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="pagination-bar">
          <div className="page-info">
            Showing {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, filteredStudents.length)} of{' '}
            {filteredStudents.length} students
          </div>
          <div className="page-controls">
            <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <ChevronLeft size={16} /> Prev
            </button>
            <span className="current-page">
              {page} / {totalPages}
            </span>
            <button disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
              Next <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}
      </div>

      {/* CREATE / EDIT / VIEW STUDENT MODAL */}
      {modalMode && (
        <div className="modal-bg modal-backdrop">
          <div className="multi-section-modal">
            <div className="modal-header">
              <div>
                <span className="modal-tag">STUDENT MASTER</span>
                <h2>
                  {modalMode === 'create'
                    ? 'Add New Student / Admission'
                    : modalMode === 'edit'
                    ? `Edit Student: ${formState.full_name || formState.admission_no}`
                    : `Student Profile: ${selectedStudent?.full_name || selectedStudent?.admission_no}`}
                </h2>
              </div>
              <button type="button" className="close-btn" onClick={closeModal}>
                <X size={20} />
              </button>
            </div>

            {/* Modal Navigation Tabs */}
            <div className="modal-tab-bar">
              <button
                type="button"
                className={`tab-btn ${activeTab === 'personal' ? 'active' : ''}`}
                onClick={() => setActiveTab('personal')}
              >
                1. Personal
              </button>
              <button
                type="button"
                className={`tab-btn ${activeTab === 'contact' ? 'active' : ''}`}
                onClick={() => setActiveTab('contact')}
              >
                2. Contact & Address
              </button>
              <button
                type="button"
                className={`tab-btn ${activeTab === 'academic' ? 'active' : ''}`}
                onClick={() => setActiveTab('academic')}
              >
                3. Academic & Class
              </button>
              <button
                type="button"
                className={`tab-btn ${activeTab === 'parents' ? 'active' : ''}`}
                onClick={() => setActiveTab('parents')}
              >
                4. Parents & Guardian
              </button>
              <button
                type="button"
                className={`tab-btn ${activeTab === 'health' ? 'active' : ''}`}
                onClick={() => setActiveTab('health')}
              >
                5. Health & Documents
              </button>
            </div>

            {/* Modal Body / Tab Content */}
            <form onSubmit={handleSubmit} className="modal-body-form" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* TAB 1: PERSONAL */}
              {activeTab === 'personal' && (
                <div className="tab-pane">
                  {/* Photo Upload Box matching Employee style */}
                  <div className="photo-upload-section">
                    <div
                      className="avatar-preview-box"
                      style={{ position: 'relative', cursor: modalMode !== 'view' ? 'pointer' : 'default' }}
                      title={modalMode !== 'view' ? 'Click to upload Student photo' : 'Student photo'}
                      onClick={() => {
                        if (modalMode !== 'view') {
                          const input = document.getElementById('student-photo-input') as HTMLInputElement
                          input?.click()
                        }
                      }}
                    >
                      {formState.student_photo_url ? (
                        <img
                          src={formatImageUrl(formState.student_photo_url)}
                          alt="Student"
                          referrerPolicy="no-referrer"
                          onError={handleImageError}
                        />
                      ) : (
                        <User size={40} opacity={0.35} />
                      )}
                      {modalMode !== 'view' && (
                        <div
                          style={{
                            position: 'absolute',
                            bottom: 0,
                            left: 0,
                            right: 0,
                            background: 'rgba(15, 23, 42, 0.75)',
                            color: '#ffffff',
                            fontSize: '9px',
                            textAlign: 'center',
                            padding: '2px 0',
                            fontWeight: 600,
                          }}
                        >
                          <Camera size={10} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '2px' }} />
                          Edit
                        </div>
                      )}
                    </div>
                    {modalMode !== 'view' && (
                      <div className="photo-actions" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                          <label
                            className="btn-upload-label"
                            style={{
                              background: '#2563eb',
                              color: '#ffffff',
                              border: 'none',
                              padding: '7px 14px',
                              borderRadius: '8px',
                              fontSize: '12px',
                              fontWeight: 700,
                              cursor: uploadingStudentPhoto ? 'wait' : 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                            }}
                            title="Upload photograph to Google Drive folder 'student_data_photo'"
                          >
                            <CloudUpload size={14} />
                            {uploadingStudentPhoto ? 'Saving to Drive...' : 'Drive (student_photo)'}
                            <input
                              id="student-photo-input"
                              type="file"
                              accept="image/*"
                              onChange={(e) => handlePhotoUpload(e.target.files?.[0] || null, 'student')}
                              disabled={uploadingStudentPhoto}
                              style={{ display: 'none' }}
                            />
                          </label>

                          <label
                            className="btn-upload-label"
                            style={{
                              background: '#f1f5f9',
                              color: '#334155',
                              border: '1px solid #cbd5e1',
                              padding: '7px 14px',
                              borderRadius: '8px',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: uploadingStudentPhoto ? 'wait' : 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                            }}
                          >
                            <Upload size={14} />
                            Cloud Storage
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleCloudPhotoUpload(e.target.files?.[0] || null, 'student')}
                              disabled={uploadingStudentPhoto}
                              style={{ display: 'none' }}
                            />
                          </label>

                          {formState.student_photo_url && (
                            <button
                              type="button"
                              onClick={() => updateForm('student_photo_url', '')}
                              style={{
                                background: '#fee2e2',
                                color: '#dc2626',
                                border: '1px solid #fecaca',
                                padding: '6px 12px',
                                borderRadius: '8px',
                                fontSize: '11px',
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              title="Clear Student Photo"
                            >
                              <X size={12} /> Clear
                            </button>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                          <input
                            type="text"
                            placeholder="Or paste Google Drive Photo link / Direct image URL / File ID..."
                            value={
                              formState.student_photo_url?.startsWith('data:')
                                ? '[Uploaded Image File - Active]'
                                : formState.student_photo_url || ''
                            }
                            onChange={(e) => updateForm('student_photo_url', e.target.value)}
                            style={{
                              padding: '8px 12px',
                              fontSize: '12px',
                              borderRadius: '8px',
                              border: '1px solid #cbd5e1',
                              flex: 1,
                            }}
                          />
                          {formState.student_photo_url && !formState.student_photo_url.startsWith('data:') && (
                            <a
                              href={formatImageUrl(formState.student_photo_url)}
                              target="_blank"
                              rel="noreferrer"
                              style={{
                                padding: '8px 10px',
                                borderRadius: '8px',
                                border: '1px solid #cbd5e1',
                                background: '#ffffff',
                                color: '#475569',
                                display: 'inline-flex',
                                alignItems: 'center',
                              }}
                              title="Open image in new tab"
                            >
                              <ExternalLink size={14} />
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="form-row-3">
                    <label>
                      <span>
                        Admission Code / No <b>*</b>
                      </span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        required
                        placeholder="e.g. ADM-2026-001"
                        value={formState.admission_no || ''}
                        onChange={(e) => updateForm('admission_no', e.target.value)}
                      />
                    </label>
                    <label>
                      <span>
                        Academic Year <b>*</b>
                      </span>
                      <select
                        disabled={modalMode === 'view'}
                        value={formState.academic_year || getCurrentAcademicYear()}
                        onChange={(e) => updateForm('academic_year', e.target.value)}
                      >
                        {ACADEMIC_YEAR_OPTIONS.map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>Roll Number</span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        placeholder="e.g. 15"
                        value={formState.roll_no || ''}
                        onChange={(e) => updateForm('roll_no', e.target.value)}
                      />
                    </label>
                  </div>

                  <div className="form-row-3">
                    <label>
                      <span>
                        First Name <b>*</b>
                      </span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        required
                        placeholder="First Name"
                        value={formState.first_name || ''}
                        onChange={(e) => handleNameChange('first_name', e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Middle Name</span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        placeholder="Middle Name"
                        value={formState.middle_name || ''}
                        onChange={(e) => handleNameChange('middle_name', e.target.value)}
                      />
                    </label>
                    <label>
                      <span>
                        Last Name <b>*</b>
                      </span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        required
                        placeholder="Last Name"
                        value={formState.last_name || ''}
                        onChange={(e) => handleNameChange('last_name', e.target.value)}
                      />
                    </label>
                  </div>

                  <div className="form-row-3">
                    <label>
                      <span>Date of Birth</span>
                      <input
                        type="date"
                        disabled={modalMode === 'view'}
                        value={formState.date_of_birth || ''}
                        onChange={(e) => updateForm('date_of_birth', e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Gender</span>
                      <select
                        disabled={modalMode === 'view'}
                        value={formState.gender || 'Male'}
                        onChange={(e) => updateForm('gender', e.target.value)}
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                    </label>
                    <label>
                      <span>Blood Group</span>
                      <select
                        disabled={modalMode === 'view'}
                        value={formState.blood_group === 'Unknown' ? '' : (formState.blood_group || '')}
                        onChange={(e) => updateForm('blood_group', e.target.value)}
                      >
                        <option value="">Not Specified</option>
                        <option value="A+">A+</option>
                        <option value="A-">A-</option>
                        <option value="B+">B+</option>
                        <option value="B-">B-</option>
                        <option value="AB+">AB+</option>
                        <option value="AB-">AB-</option>
                        <option value="O+">O+</option>
                        <option value="O-">O-</option>
                      </select>
                    </label>
                  </div>
                </div>
              )}

              {/* TAB 2: CONTACT & ADDRESS */}
              {activeTab === 'contact' && (
                <div className="tab-pane">
                  <div className="form-row-3">
                    <label>
                      <span>
                        Primary Contact / Mobile <b>*</b>
                      </span>
                      <input
                        type="tel"
                        disabled={modalMode === 'view'}
                        placeholder="e.g. 9876543210"
                        value={(formState as any).mobile_primary || (formState as any).mobile || formState.father_mobile || ''}
                        onChange={(e) => updateForm('mobile_primary' as keyof Student, e.target.value)}
                      />
                    </label>
                    <label>
                      <span>WhatsApp Number</span>
                      <input
                        type="tel"
                        disabled={modalMode === 'view'}
                        placeholder="e.g. 9876543210"
                        value={(formState as any).whatsapp_no || ''}
                        onChange={(e) => updateForm('whatsapp_no' as keyof Student, e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Email Address</span>
                      <input
                        type="email"
                        disabled={modalMode === 'view'}
                        placeholder="student@school.com"
                        value={(formState as any).student_email || (formState as any).email || ''}
                        onChange={(e) => updateForm('student_email' as keyof Student, e.target.value)}
                      />
                    </label>
                  </div>

                  <label style={{ display: 'block' }}>
                    <span>Residential Address</span>
                    <textarea
                      disabled={modalMode === 'view'}
                      rows={3}
                      placeholder="Enter complete house / street residential address..."
                      value={formState.address || ''}
                      onChange={(e) => updateForm('address', e.target.value)}
                    />
                  </label>

                  <div className="form-row-3">
                    <label>
                      <span>City / Town</span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        placeholder="e.g. City Name"
                        value={formState.city || ''}
                        onChange={(e) => updateForm('city', e.target.value)}
                      />
                    </label>
                    <label>
                      <span>District / State</span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        placeholder="e.g. State"
                        value={formState.state || ''}
                        onChange={(e) => updateForm('state', e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Pincode</span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        placeholder="e.g. 110001"
                        value={formState.pincode || ''}
                        onChange={(e) => updateForm('pincode', e.target.value)}
                      />
                    </label>
                  </div>

                  <div className="form-row-2">
                    <label>
                      <span>Emergency Contact Person</span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        placeholder="Name of relative / guardian"
                        value={formState.emergency_contact_name || ''}
                        onChange={(e) => updateForm('emergency_contact_name', e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Emergency Phone Number</span>
                      <input
                        type="tel"
                        disabled={modalMode === 'view'}
                        placeholder="Emergency contact mobile"
                        value={(formState as any).emergency_contact_phone || (formState as any).emergency_phone || ''}
                        onChange={(e) => updateForm('emergency_contact_phone' as keyof Student, e.target.value)}
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* TAB 3: ACADEMIC & CLASS */}
              {activeTab === 'academic' && (
                <div className="tab-pane">
                  {/* Enrollment Status Banner */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 16px',
                      background: formState.is_active !== false && formState.student_status !== 'Inactive' ? '#f0fdf4' : '#fef2f2',
                      border: `1px solid ${formState.is_active !== false && formState.student_status !== 'Inactive' ? '#bbf7d0' : '#fecaca'}`,
                      borderRadius: '10px',
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: '13px',
                          color: formState.is_active !== false && formState.student_status !== 'Inactive' ? '#15803d' : '#b91c1c',
                        }}
                      >
                        Enrollment Status:{' '}
                        {formState.is_active !== false && formState.student_status !== 'Inactive'
                          ? 'Active (Currently Enrolled)'
                          : 'Inactive'}
                      </div>
                      <div style={{ fontSize: '11px', color: '#64748b' }}>
                        {formState.is_active !== false && formState.student_status !== 'Inactive'
                          ? 'Student appears on active registers, fee billing, and class rosters.'
                          : 'Student is suspended, left, or inactive.'}
                      </div>
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', margin: 0 }}>
                      <input
                        type="checkbox"
                        disabled={modalMode === 'view'}
                        checked={formState.is_active !== false && formState.student_status !== 'Inactive'}
                        onChange={(e) => {
                          const active = e.target.checked
                          updateForm('is_active', active)
                          updateForm('student_status', active ? 'Active' : 'Inactive')
                        }}
                        style={{ width: '18px', height: '18px', accentColor: '#16a34a' }}
                      />
                      <span style={{ fontWeight: 700, fontSize: '13px', color: '#0f172a' }}>
                        {formState.is_active !== false && formState.student_status !== 'Inactive' ? 'Active' : 'Inactive'}
                      </span>
                    </label>
                  </div>

                  <div className="form-row-3">
                    <label>
                      <span>
                        Class <b>*</b>
                      </span>
                      <select
                        disabled={modalMode === 'view'}
                        required
                        value={formState.class_name || ''}
                        onChange={(e) => updateForm('class_name', e.target.value)}
                      >
                        <option value="">Select Class</option>
                        {classes.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>
                        Section <b>*</b>
                      </span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        required
                        placeholder="e.g. A"
                        value={formState.section || 'A'}
                        onChange={(e) => updateForm('section', e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Student Status</span>
                      <select
                        disabled={modalMode === 'view'}
                        value={formState.student_status || 'New Admission'}
                        onChange={(e) => {
                          const st = e.target.value
                          updateForm('student_status', st)
                          updateForm('is_active', st !== 'Inactive' && st !== 'Left')
                        }}
                      >
                        <option value="New Admission">New Admission</option>
                        <option value="Active">Active</option>
                        <option value="Promoted">Promoted</option>
                        <option value="Inactive">Inactive</option>
                        <option value="Left">Left</option>
                        <option value="Alumni">Alumni</option>
                      </select>
                    </label>
                  </div>

                  <div className="form-row-3">
                    <label>
                      <span>Enrollment Date</span>
                      <input
                        type="date"
                        disabled={modalMode === 'view'}
                        value={(formState as any).admission_date || (formState as any).enrollment_date || ''}
                        onChange={(e) => updateForm('admission_date' as keyof Student, e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Previous School Name</span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        placeholder="e.g. Model Public School"
                        value={formState.previous_school || ''}
                        onChange={(e) => updateForm('previous_school', e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Previous Class / Grade</span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        placeholder="e.g. UKG / 85%"
                        value={(formState as any).previous_class || (formState as any).previous_marks || ''}
                        onChange={(e) => updateForm('previous_class' as keyof Student, e.target.value)}
                      />
                    </label>
                  </div>

                  <div className="form-row-2">
                    <label>
                      <span>Birth Certificate / TC Number</span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        placeholder="TC-99210"
                        value={(formState as any).birth_certificate_no || (formState as any).tc_no || ''}
                        onChange={(e) => updateForm('birth_certificate_no' as keyof Student, e.target.value)}
                      />
                    </label>
                    <label>
                      <span>House / Activity Group</span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        placeholder="e.g. Blue House / Red House"
                        value={(formState as any).house_name || (formState as any).house_group || ''}
                        onChange={(e) => updateForm('house_name' as keyof Student, e.target.value)}
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* TAB 4: PARENTS & GUARDIAN */}
              {activeTab === 'parents' && (
                <div className="tab-pane">
                  {/* Father Details Section */}
                  <div
                    style={{
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      padding: '16px',
                    }}
                  >
                    <div className="section-title">Father&apos;s Information</div>
                    <div className="photo-upload-section" style={{ marginBottom: '14px' }}>
                      <div
                        className="avatar-preview-box"
                        style={{ position: 'relative', cursor: modalMode !== 'view' ? 'pointer' : 'default' }}
                        title={modalMode !== 'view' ? 'Click to upload Father photo' : 'Father photo'}
                        onClick={() => {
                          if (modalMode !== 'view') {
                            const input = document.getElementById('father-photo-input') as HTMLInputElement
                            input?.click()
                          }
                        }}
                      >
                        {formState.father_photo_url ? (
                          <img
                            src={formatImageUrl(formState.father_photo_url)}
                            alt="Father"
                            referrerPolicy="no-referrer"
                            onError={handleImageError}
                          />
                        ) : (
                          <User size={36} opacity={0.35} />
                        )}
                        {modalMode !== 'view' && (
                          <div
                            style={{
                              position: 'absolute',
                              bottom: 0,
                              left: 0,
                              right: 0,
                              background: 'rgba(15, 23, 42, 0.75)',
                              color: '#ffffff',
                              fontSize: '9px',
                              textAlign: 'center',
                              padding: '2px 0',
                              fontWeight: 600,
                            }}
                          >
                            <Camera size={10} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '2px' }} />
                            Edit
                          </div>
                        )}
                      </div>
                      {modalMode !== 'view' && (
                        <div className="photo-actions" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                            <label
                              className="btn-upload-label"
                              style={{
                                background: '#1e40af',
                                color: '#ffffff',
                                border: 'none',
                                padding: '6px 12px',
                                borderRadius: '6px',
                                fontSize: '11px',
                                fontWeight: 700,
                                cursor: uploadingFatherPhoto ? 'wait' : 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                              }}
                            >
                              <CloudUpload size={13} />
                              {uploadingFatherPhoto ? 'Uploading...' : 'Drive (father_photo)'}
                              <input
                                id="father-photo-input"
                                type="file"
                                accept="image/*"
                                onChange={(e) => handlePhotoUpload(e.target.files?.[0] || null, 'father')}
                                disabled={uploadingFatherPhoto}
                                style={{ display: 'none' }}
                              />
                            </label>

                            <label
                              className="btn-upload-label"
                              style={{
                                background: '#ffffff',
                                color: '#334155',
                                border: '1px solid #cbd5e1',
                                padding: '6px 12px',
                                borderRadius: '6px',
                                fontSize: '11px',
                                fontWeight: 600,
                                cursor: uploadingFatherPhoto ? 'wait' : 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                              }}
                            >
                              <Upload size={13} />
                              Cloud Storage
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => handleCloudPhotoUpload(e.target.files?.[0] || null, 'father')}
                                disabled={uploadingFatherPhoto}
                                style={{ display: 'none' }}
                              />
                            </label>

                            {formState.father_photo_url && (
                              <button
                                type="button"
                                onClick={() => updateForm('father_photo_url', '')}
                                style={{
                                  background: '#fee2e2',
                                  color: '#dc2626',
                                  border: '1px solid #fecaca',
                                  padding: '5px 10px',
                                  borderRadius: '6px',
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}
                                title="Clear Father Photo"
                              >
                                <X size={12} /> Clear
                              </button>
                            )}
                          </div>
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                            <input
                              type="text"
                              placeholder="Father Drive link / file ID / photo URL..."
                              value={
                                formState.father_photo_url?.startsWith('data:')
                                  ? '[Uploaded Image File - Active]'
                                  : formState.father_photo_url || ''
                              }
                              onChange={(e) => updateForm('father_photo_url', e.target.value)}
                              style={{ flex: 1, padding: '6px 10px', fontSize: '11px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                            />
                            {formState.father_photo_url && !formState.father_photo_url.startsWith('data:') && (
                              <a
                                href={formatImageUrl(formState.father_photo_url)}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  padding: '6px 8px',
                                  borderRadius: '6px',
                                  border: '1px solid #cbd5e1',
                                  background: '#ffffff',
                                  color: '#475569',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                }}
                                title="Open in new tab"
                              >
                                <ExternalLink size={12} />
                              </a>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="form-row-3">
                      <label>
                        <span>Father Name</span>
                        <input
                          type="text"
                          disabled={modalMode === 'view'}
                          placeholder="Father's full name"
                          value={formState.father_name || ''}
                          onChange={(e) => updateForm('father_name', e.target.value)}
                        />
                      </label>
                      <label>
                        <span>Father Mobile</span>
                        <input
                          type="tel"
                          disabled={modalMode === 'view'}
                          placeholder="Father's phone"
                          value={formState.father_mobile || ''}
                          onChange={(e) => updateForm('father_mobile', e.target.value)}
                        />
                      </label>
                      <label>
                        <span>Father Occupation</span>
                        <input
                          type="text"
                          disabled={modalMode === 'view'}
                          placeholder="e.g. Business / Engineer"
                          value={formState.father_occupation || ''}
                          onChange={(e) => updateForm('father_occupation', e.target.value)}
                        />
                      </label>
                    </div>
                  </div>

                  {/* Mother Details Section */}
                  <div
                    style={{
                      background: '#fdf4ff',
                      border: '1px solid #f0abfc',
                      borderRadius: '10px',
                      padding: '16px',
                    }}
                  >
                    <div className="section-title" style={{ color: '#86198f', borderColor: '#f5d0fe' }}>Mother&apos;s Information</div>
                    <div className="photo-upload-section" style={{ marginBottom: '14px', background: '#ffffff', borderColor: '#f0abfc' }}>
                      <div
                        className="avatar-preview-box"
                        style={{ background: '#fdf2f8', borderColor: '#f472b6', position: 'relative', cursor: modalMode !== 'view' ? 'pointer' : 'default' }}
                        title={modalMode !== 'view' ? 'Click to upload Mother photo' : 'Mother photo'}
                        onClick={() => {
                          if (modalMode !== 'view') {
                            const input = document.getElementById('mother-photo-input') as HTMLInputElement
                            input?.click()
                          }
                        }}
                      >
                        {formState.mother_photo_url ? (
                          <img
                            src={formatImageUrl(formState.mother_photo_url)}
                            alt="Mother"
                            referrerPolicy="no-referrer"
                            onError={handleImageError}
                          />
                        ) : (
                          <User size={36} opacity={0.35} color="#db2777" />
                        )}
                        {modalMode !== 'view' && (
                          <div
                            style={{
                              position: 'absolute',
                              bottom: 0,
                              left: 0,
                              right: 0,
                              background: 'rgba(15, 23, 42, 0.75)',
                              color: '#ffffff',
                              fontSize: '9px',
                              textAlign: 'center',
                              padding: '2px 0',
                              fontWeight: 600,
                            }}
                          >
                            <Camera size={10} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '2px' }} />
                            Edit
                          </div>
                        )}
                      </div>
                      {modalMode !== 'view' && (
                        <div className="photo-actions" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                            <label
                              className="btn-upload-label"
                              style={{
                                background: '#a21caf',
                                color: '#ffffff',
                                border: 'none',
                                padding: '6px 12px',
                                borderRadius: '6px',
                                fontSize: '11px',
                                fontWeight: 700,
                                cursor: uploadingMotherPhoto ? 'wait' : 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                              }}
                            >
                              <CloudUpload size={13} />
                              {uploadingMotherPhoto ? 'Uploading...' : 'Drive (mother_photo)'}
                              <input
                                id="mother-photo-input"
                                type="file"
                                accept="image/*"
                                onChange={(e) => handlePhotoUpload(e.target.files?.[0] || null, 'mother')}
                                disabled={uploadingMotherPhoto}
                                style={{ display: 'none' }}
                              />
                            </label>

                            <label
                              className="btn-upload-label"
                              style={{
                                background: '#ffffff',
                                color: '#334155',
                                border: '1px solid #cbd5e1',
                                padding: '6px 12px',
                                borderRadius: '6px',
                                fontSize: '11px',
                                fontWeight: 600,
                                cursor: uploadingMotherPhoto ? 'wait' : 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                              }}
                            >
                              <Upload size={13} />
                              Cloud Storage
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => handleCloudPhotoUpload(e.target.files?.[0] || null, 'mother')}
                                disabled={uploadingMotherPhoto}
                                style={{ display: 'none' }}
                              />
                            </label>

                            {formState.mother_photo_url && (
                              <button
                                type="button"
                                onClick={() => updateForm('mother_photo_url', '')}
                                style={{
                                  background: '#fee2e2',
                                  color: '#dc2626',
                                  border: '1px solid #fecaca',
                                  padding: '5px 10px',
                                  borderRadius: '6px',
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}
                                title="Clear Mother Photo"
                              >
                                <X size={12} /> Clear
                              </button>
                            )}
                          </div>
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                            <input
                              type="text"
                              placeholder="Mother Drive link / file ID / photo URL..."
                              value={
                                formState.mother_photo_url?.startsWith('data:')
                                  ? '[Uploaded Image File - Active]'
                                  : formState.mother_photo_url || ''
                              }
                              onChange={(e) => updateForm('mother_photo_url', e.target.value)}
                              style={{ flex: 1, padding: '6px 10px', fontSize: '11px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                            />
                            {formState.mother_photo_url && !formState.mother_photo_url.startsWith('data:') && (
                              <a
                                href={formatImageUrl(formState.mother_photo_url)}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  padding: '6px 8px',
                                  borderRadius: '6px',
                                  border: '1px solid #cbd5e1',
                                  background: '#ffffff',
                                  color: '#475569',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                }}
                                title="Open in new tab"
                              >
                                <ExternalLink size={12} />
                              </a>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="form-row-3">
                      <label>
                        <span>Mother Name</span>
                        <input
                          type="text"
                          disabled={modalMode === 'view'}
                          placeholder="Mother's full name"
                          value={formState.mother_name || ''}
                          onChange={(e) => updateForm('mother_name', e.target.value)}
                        />
                      </label>
                      <label>
                        <span>Mother Mobile</span>
                        <input
                          type="tel"
                          disabled={modalMode === 'view'}
                          placeholder="Mother's phone"
                          value={formState.mother_mobile || ''}
                          onChange={(e) => updateForm('mother_mobile', e.target.value)}
                        />
                      </label>
                      <label>
                        <span>Mother Occupation</span>
                        <input
                          type="text"
                          disabled={modalMode === 'view'}
                          placeholder="e.g. Homemaker / Teacher"
                          value={formState.mother_occupation || ''}
                          onChange={(e) => updateForm('mother_occupation', e.target.value)}
                        />
                      </label>
                    </div>
                  </div>

                  {/* Guardian Section */}
                  <div className="form-row-3" style={{ marginTop: '12px' }}>
                    <label>
                      <span>Guardian Name</span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        placeholder="Guardian full name"
                        value={formState.guardian_name || ''}
                        onChange={(e) => updateForm('guardian_name', e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Guardian Relation</span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        placeholder="e.g. Uncle / Grandfather"
                        value={formState.guardian_relation || ''}
                        onChange={(e) => updateForm('guardian_relation', e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Guardian Mobile</span>
                      <input
                        type="tel"
                        disabled={modalMode === 'view'}
                        placeholder="Guardian phone number"
                        value={formState.guardian_mobile || ''}
                        onChange={(e) => updateForm('guardian_mobile', e.target.value)}
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* TAB 5: HEALTH & DOCUMENTS */}
              {activeTab === 'health' && (
                <div className="tab-pane">
                  <div className="form-row-2">
                    <label>
                      <span>Aadhaar Card / Student ID Number</span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        placeholder="e.g. 1234 5678 9012"
                        value={formState.aadhaar_no || ''}
                        onChange={(e) => updateForm('aadhaar_no', e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Medical Conditions / Allergies</span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        placeholder="e.g. Asthma, Peanut Allergy, None"
                        value={formState.medical_conditions || ''}
                        onChange={(e) => updateForm('medical_conditions', e.target.value)}
                      />
                    </label>
                  </div>

                  <div className="form-row-2">
                    <label>
                      <span>Transport Mode</span>
                      <select
                        disabled={modalMode === 'view'}
                        value={formState.transport_mode || 'Private'}
                        onChange={(e) => updateForm('transport_mode', e.target.value)}
                      >
                        <option value="Private">Private / Self</option>
                        <option value="School Bus">School Bus</option>
                        <option value="Van">School Van / Cab</option>
                        <option value="Walking">Walking</option>
                      </select>
                    </label>
                    <label>
                      <span>Bus Route / Stop Name</span>
                      <input
                        type="text"
                        disabled={modalMode === 'view'}
                        placeholder="e.g. Route 4 - Main Gate"
                        value={formState.bus_route || ''}
                        onChange={(e) => updateForm('bus_route', e.target.value)}
                      />
                    </label>
                  </div>

                  <label style={{ display: 'block' }}>
                    <span>Document Link / Drive URL (Aadhaar / Birth Cert / TC)</span>
                    <input
                      type="url"
                      disabled={modalMode === 'view'}
                      placeholder="Paste Drive link or Document URL..."
                      value={(() => {
                        const raw = String(formState.document_url || '');
                        if (raw.trim().startsWith('{')) {
                          try {
                            return String(JSON.parse(raw).doc_link || '');
                          } catch {
                            return '';
                          }
                        }
                        return raw;
                      })()}
                      onChange={(e) => {
                        const nextUrl = e.target.value;
                        const raw = String(formState.document_url || '');
                        if (raw.trim().startsWith('{')) {
                          try {
                            const parsed = JSON.parse(raw);
                            updateForm('document_url', JSON.stringify({ ...parsed, doc_link: nextUrl }));
                            return;
                          } catch {}
                        }
                        updateForm('document_url', nextUrl);
                      }}
                    />
                  </label>
                </div>
              )}

              {/* Modal Action Bar / Footer */}
              <div
                style={{
                  padding: '14px 20px',
                  background: '#f8fafc',
                  borderTop: '1px solid #e2e8f0',
                  borderRadius: '0 0 16px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginTop: '12px',
                }}
              >
                <div style={{ display: 'flex', gap: '8px' }}>
                  {activeTab !== 'personal' && (
                    <button
                      type="button"
                      onClick={() => {
                        const tabs = ['personal', 'contact', 'academic', 'parents', 'health']
                        const idx = tabs.indexOf(activeTab)
                        if (idx > 0) setActiveTab(tabs[idx - 1] as any)
                      }}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        background: '#ffffff',
                        color: '#475569',
                        fontWeight: 600,
                        fontSize: '12px',
                        cursor: 'pointer',
                      }}
                    >
                      &larr; Previous Tab
                    </button>
                  )}
                  {activeTab !== 'health' && (
                    <button
                      type="button"
                      onClick={() => {
                        const tabs = ['personal', 'contact', 'academic', 'parents', 'health']
                        const idx = tabs.indexOf(activeTab)
                        if (idx < tabs.length - 1) setActiveTab(tabs[idx + 1] as any)
                      }}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        background: '#ffffff',
                        color: '#475569',
                        fontWeight: 600,
                        fontSize: '12px',
                        cursor: 'pointer',
                      }}
                    >
                      Next Tab &rarr;
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={closeModal}
                    style={{
                      padding: '8px 18px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#475569',
                      fontWeight: 700,
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    {modalMode === 'view' ? 'Close' : 'Cancel'}
                  </button>
                  {modalMode !== 'view' && (
                    <button
                      type="submit"
                      disabled={submitting}
                      style={{
                        padding: '8px 22px',
                        borderRadius: '8px',
                        border: 'none',
                        background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: '13px',
                        cursor: submitting ? 'wait' : 'pointer',
                        boxShadow: '0 4px 12px rgba(37, 99, 235, 0.25)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      {submitting ? (
                        <>
                          <RefreshCw size={15} className="spin" />
                          Saving Student...
                        </>
                      ) : (
                        <>
                          <Check size={16} />
                          {modalMode === 'create' ? 'Add Student' : 'Save Student Record'}
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* GOOGLE APPS SCRIPT CODE MODAL */}
      <StudentGoogleScriptModal
        isOpen={showScriptModal}
        onClose={() => setShowScriptModal(false)}
        setToast={setToast}
      />

      {/* CSV Import Modal */}
      {showCsvModal && (
        <CsvImportModal
          mod={modules.student_master}
          onClose={() => setShowCsvModal(false)}
          onSuccess={async (count, insertedItems) => {
            setShowCsvModal(false)
            setToast(`✓ Imported ${count} student records! Synchronizing Google Sheet...`)
            if (insertedItems && insertedItems.length > 0) {
              setStudents((prev) => {
                const combined = [...(insertedItems as unknown as Student[]), ...prev]
                const seen = new Set<string>()
                const deduped: Student[] = []
                for (const s of combined) {
                  const sid = String(s.admission_no || s.student_id || (s as any)._docId || JSON.stringify(s))
                  if (!seen.has(sid)) {
                    seen.add(sid)
                    deduped.push(s)
                  }
                }
                try {
                  localStorage.setItem('sjes_table_student_master', JSON.stringify(deduped))
                } catch {}

                if (googleConnected) {
                  syncAllStudentsToGoogleSheet(deduped).then((res) => {
                    if (res.success) {
                      setLastSyncTime(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }))
                    }
                  })
                }

                return deduped
              })
            }
          }}
        />
      )}
      {/* Class Promotion Modal */}
      <ClassPromotionModal
        isOpen={showPromotionModal}
        onClose={() => setShowPromotionModal(false)}
        students={students}
        feeReceipts={feeReceipts}
        classesList={classes}
        onPromoted={(updatedAll) => {
          setStudents(updatedAll as Student[])
          try {
            localStorage.setItem('sjes_table_student_master', JSON.stringify(updatedAll))
            localStorage.setItem('sjes_table_students', JSON.stringify(updatedAll))
          } catch {}
        }}
        setToast={setToast}
      />

      {/* Student Ledger & School-Wide Outstanding Modal */}
      <StudentLedgerModal
        isOpen={ledgerState.open}
        onClose={() => setLedgerState({ open: false, tab: 'outstanding', student: null })}
        students={students}
        feeStructures={feeStructures}
        feeReceipts={feeReceipts}
        initialStudent={ledgerState.student}
        initialTab={ledgerState.tab}
        onCollectFee={onNavigateToFees}
      />

      {/* Transfer Certificate (₹500 Chargeable) Modal */}
      <TransferCertificateModal
        isOpen={tcState.open}
        onClose={() => setTcState({ open: false, student: null })}
        students={students}
        feeReceipts={feeReceipts}
        initialStudent={tcState.student}
        onTcIssued={(updatedStu, newReceipt) => {
          if (newReceipt) {
            setFeeReceipts((prev) => [newReceipt, ...prev])
          }
          setStudents((prev) => {
            const next = prev.map((s) =>
              s.admission_no === updatedStu.admission_no ? (updatedStu as Student) : s
            )
            try {
              localStorage.setItem('sjes_table_student_master', JSON.stringify(next))
              localStorage.setItem('sjes_table_students', JSON.stringify(next))
            } catch {}
            return next
          })
        }}
        setToast={setToast}
      />

      {deleteConfirmStudent && (
        <div
          className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => !deletingStudent && setDeleteConfirmStudent(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl"
          >
            <h3 className="text-sm font-bold text-slate-900">Delete Student Record</h3>
            <p className="mt-2 text-xs text-slate-600">
              Are you sure you want to permanently remove <b>{deleteConfirmStudent.full_name}</b> ({deleteConfirmStudent.admission_no}) from Supabase?
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingStudent}
                onClick={() => setDeleteConfirmStudent(null)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingStudent}
                onClick={() => void confirmDeleteStudent()}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingStudent ? 'Deleting...' : 'Delete Student'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
