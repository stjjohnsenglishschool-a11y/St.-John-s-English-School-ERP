export type Person = {
  id: string
  code: string
  fullName: string
  secondaryInfo?: string
  dateOfBirth?: string
  mobile?: string
  photoUrl?: string
  type: 'student' | 'employee'
  designation?: string
  department?: string
  className?: string
  section?: string
  rollNo?: string
  bloodGroup?: string
  gender?: string
  address?: string
  academicYear?: string
  emergencyPhone?: string
  fatherName?: string
  fatherContact?: string
  fatherPhotoUrl?: string
  motherName?: string
  motherContact?: string
  motherPhotoUrl?: string
}

export type SchoolCardSettings = {
  schoolName: string
  schoolAddress: string
  emergencyPhone: string
  logoUrl: string
}
