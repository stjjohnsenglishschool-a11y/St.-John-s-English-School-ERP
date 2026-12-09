import React, { ChangeEvent } from 'react'
import { Upload } from 'lucide-react'

type StandardFormFieldsProps = {
  cardType: 'student' | 'employee'
  studentName?: string
  setStudentName?: (val: string) => void
  admissionNo?: string
  setAdmissionNo?: (val: string) => void
  className: string
  setClassName: (val: string) => void
  section?: string
  setSection?: (val: string) => void
  rollNo?: string
  setRollNo?: (val: string) => void
  dateOfBirth?: string
  setDateOfBirth?: (val: string) => void
  mobile?: string
  setMobile?: (val: string) => void
  designation: string
  setDesignation: (val: string) => void
  department: string
  setDepartment: (val: string) => void
  photoUrl: string
  setPhotoUrl: (val: string) => void
  uploadingTarget: 'student' | 'father' | 'mother' | null
  handlePhotoUploadFor: (
    target: 'student' | 'father' | 'mother',
    event: ChangeEvent<HTMLInputElement>
  ) => void
}

export const StandardFormFields: React.FC<StandardFormFieldsProps> = ({
  cardType,
  studentName,
  setStudentName,
  admissionNo,
  setAdmissionNo,
  className,
  setClassName,
  section,
  setSection,
  rollNo,
  setRollNo,
  dateOfBirth,
  setDateOfBirth,
  mobile,
  setMobile,
  designation,
  setDesignation,
  department,
  setDepartment,
  photoUrl,
  setPhotoUrl,
  uploadingTarget,
  handlePhotoUploadFor,
}) => {
  return (
    <>
      {cardType === 'student' ? (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1.35fr 1fr',
              gap: '10px',
            }}
          >
            {setStudentName && (
              <label>
                Student Full Name
                <input
                  value={studentName || ''}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="e.g. ASTHA RANI"
                />
              </label>
            )}
            {setAdmissionNo && (
              <label>
                Admission No. / ID
                <input
                  value={admissionNo || ''}
                  onChange={(e) => setAdmissionNo(e.target.value)}
                  placeholder="e.g. ADM-2026-080"
                />
              </label>
            )}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1.2fr 0.8fr 0.8fr',
              gap: '8px',
            }}
          >
            <label>
              Class Name
              <input
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="e.g. CLASS IV"
              />
            </label>
            {setSection && (
              <label>
                Section
                <input
                  value={section || ''}
                  onChange={(e) => setSection(e.target.value)}
                  placeholder="e.g. A"
                />
              </label>
            )}
            {setRollNo && (
              <label>
                Roll No.
                <input
                  value={rollNo || ''}
                  onChange={(e) => setRollNo(e.target.value)}
                  placeholder="e.g. 4"
                />
              </label>
            )}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '10px',
            }}
          >
            {setDateOfBirth && (
              <label>
                Date of Birth (DOB)
                <input
                  value={dateOfBirth || ''}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  placeholder="YYYY-MM-DD"
                />
              </label>
            )}
            {setMobile && (
              <label>
                Mobile Number
                <input
                  value={mobile || ''}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="e.g. 9876543210"
                />
              </label>
            )}
          </div>
        </>
      ) : (
        <>
          <label>
            Designation
            <input
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              placeholder="e.g. Teacher"
            />
          </label>
          <label>
            Department
            <input
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="e.g. Teaching Staff"
            />
          </label>
        </>
      )}

      <label>
        Photo URL
        <input
          type="url"
          value={photoUrl}
          onChange={(e) => setPhotoUrl(e.target.value)}
          placeholder="https://..."
        />
      </label>

      <label className="photo-upload">
        <Upload />
        <span>
          {uploadingTarget === 'student'
            ? 'Uploading to Cloud Storage...'
            : 'Upload photograph or portrait'}
        </span>
        <input
          type="file"
          accept="image/*"
          disabled={uploadingTarget !== null}
          onChange={(e) => handlePhotoUploadFor('student', e)}
        />
      </label>
    </>
  )
}
