import React, { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { useCan } from '../lib/permissions';
const ParentsPage = lazy(() => import('./ParentsPage'));
import {
  Plus,
  Eye,
  Edit,
  Trash2,
  Phone,
  Mail,
  UserCheck,
  AlertTriangle,
  RefreshCw,
  Search,
  BookOpen,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  Layers,
  Upload,
  Download,
  FileSpreadsheet,
  FileText,
  Users,
  MessageSquare,
} from 'lucide-react';
import DataTable from '../components/common/DataTable';
import Badge from '../components/common/Badge';
import Button from '../components/common/Button';
import Modal from '../components/common/Modal';
import Input from '../components/common/Input';
import Select from '../components/common/Select';
import BulkImportModal from '../components/importer/BulkImportModal';
import MasterImportModal from '../components/importer/MasterImportModal';
import StudentAcademicDossier from '../components/students/StudentAcademicDossier';
import Pagination from '../components/common/Pagination';
import { computeFeeStatus, setStudentTotalFee } from '../lib/feeService';
import { todayLocal } from '../lib/dateUtils';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { exportStudentsToExcel, exportStudentsToCSV } from '../lib/studentExporter';
import { getStoredAcademySettings } from '../lib/academySettings';
import {
  checkStudentCapacityAllowed,
  getMaxStudentCapacity,
  getStudentCapacityTier,
} from '../lib/licenseService';

/**
 * Students and their parents in one place: two tabs on the same page.
 */
export default function StudentsPage({ initialTab = 'students', onRefreshCounts, onSendNotice }) {
  const can = useCan();
  const [tab, setTab] = useState(initialTab === 'parents' && can('manage_parents') ? 'parents' : 'students');
  return (
    <div>
      {can('manage_parents') && (
        <div className="page-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'students'} className={tab === 'students' ? 'active' : ''} onClick={() => setTab('students')}>
            Students
          </button>
          <button type="button" role="tab" aria-selected={tab === 'parents'} className={tab === 'parents' ? 'active' : ''} onClick={() => setTab('parents')}>
            Parents, Telegram invites and alerts
          </button>
        </div>
      )}
      {tab === 'parents' ? (
        <Suspense fallback={null}>
          <ParentsPage onSendNotice={onSendNotice} onRefreshCounts={onRefreshCounts} />
        </Suspense>
      ) : (
        <StudentsList onRefreshCounts={onRefreshCounts} />
      )}
    </div>
  );
}

function StudentsList({ onRefreshCounts }) {
  const can = useCan();
  // Supabase Data State
  const [students, setStudents] = useState([]);
  const [courses, setCourses] = useState([]);
  const [batches, setBatches] = useState([]);
  const [parents, setParents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toastMessage, setToastMessage] = useState('');

  // Pagination & Filter States
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('All');
  const [selectedBatchId, setSelectedBatchId] = useState('All');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [selectedFeeStatus, setSelectedFeeStatus] = useState('All');

  // Modal States
  const [activeViewStudent, setActiveViewStudent] = useState(null);
  const [studentToEdit, setStudentToEdit] = useState(null);
  const [studentToDelete, setStudentToDelete] = useState(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isMasterModalOpen, setIsMasterModalOpen] = useState(false);
  const [isImportMenuOpen, setIsImportMenuOpen] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');
  const [showAdvancedFields, setShowAdvancedFields] = useState(false);
  const [capacityNotice, setCapacityNotice] = useState(null);
  const maxCapacity = getMaxStudentCapacity();

  // Form State for Add / Edit
  const initialFormState = {
    full_name: '',
    admission_no: '',
    roll_no: '',
    course_id: '',
    batch_id: '',
    phone: '',
    email: '',
    gender: '', // never assume: an untouched box must not become a fact in the school's records
    dob: '',
    enrollment_date: todayLocal(),
    blood_group: '',
    tuition_fee: '',
    status: 'active',
    address: '',
    guardian_mode: 'existing',
    guardian_id: '',
    guardian_name: '',
    guardian_phone: '',
    guardian_relationship: 'Father',
  };
  const [formData, setFormData] = useState(initialFormState);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 4000);
  };

  // Helper to compute student tuition fee details and status
  const getStudentFeeInfo = (student) => {
    const total = Number(student?.tuition_fee) || 0; // 0 = the school has not set this student's fee
    const paid = Number(student?.fee_paid) || 0;
    const dueDate = student?.fee_due_date || null;
    const computed = computeFeeStatus(total, paid, [], dueDate);
    return {
      total,
      paid,
      pending: Math.max(0, total - paid),
      dueDate,
      ...computed,
      ...(total ? {} : { label: 'Fee Not Set' }),
    };
  };

  // 1. Fetch Students, Courses, and Batches from Supabase
  const fetchData = async () => {
    if (!isSupabaseConfigured || !supabase) {
      setError('The database is not ready yet.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // Fetch Courses
      const { data: coursesData, error: coursesErr } = await supabase
        .from('courses')
        .select('id, name, code, level')
        .order('name');
      if (coursesErr) throw coursesErr;

      // Fetch Batches
      const { data: batchesData, error: batchesErr } = await supabase
        .from('batches')
        .select('id, name, code, course_id, timing, classroom')
        .order('name');
      if (batchesErr) throw batchesErr;

      // Fetch Students with relational joins to Course and Batch (with fee columns and resilient fallback)
      let studentsData = null;
      try {
        const { data, error: sErr } = await supabase
          .from('students')
          .select(`
            id,
            admission_no,
            full_name,
            roll_no,
            course_id,
            batch_id,
            gender,
            dob,
            email,
            phone,
            blood_group,
            address,
            enrollment_date,
            status,
            tuition_fee,
            fee_paid,
            fee_status,
            fee_due_date,
            created_at,
            courses:course_id ( id, name, code, level ),
            batches:batch_id ( id, name, code, timing, classroom )
          `)
          .order('created_at', { ascending: false });

        if (sErr) throw sErr;
        studentsData = data;
      } catch (colErr) {
        // Fallback to core columns if migration columns aren't in schema cache
        const { data, error: fallbackErr } = await supabase
          .from('students')
          .select(`
            id,
            admission_no,
            full_name,
            roll_no,
            course_id,
            batch_id,
            gender,
            dob,
            email,
            phone,
            blood_group,
            address,
            enrollment_date,
            status,
            created_at,
            courses:course_id ( id, name, code, level ),
            batches:batch_id ( id, name, code, timing, classroom )
          `)
          .order('created_at', { ascending: false });

        if (fallbackErr) throw fallbackErr;
        studentsData = data;
      }

      // Fetch Parents for Guardian Association
      const { data: parentsData } = await supabase
        .from('parents')
        .select('id, full_name, phone, relationship')
        .order('full_name');

      setCourses(coursesData || []);
      setBatches(batchesData || []);
      setStudents(studentsData || []);
      setParents(parentsData || []);
    } catch (err) {
      console.error('Error fetching student data:', err);
      setError(err.message || 'Failed to load students.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Helper to initialize default starter batches if batches table is empty
  const handleInitializeDefaultBatches = async () => {
    if (courses.length === 0) {
      alert('Please wait for courses to load.');
      return;
    }

    try {
      setIsSubmitting(true);
      const bcaCourse = courses.find((c) => c.code === 'FY-BCA') || courses[0];
      const sciCourse = courses.find((c) => c.code === '11TH-SCI') || courses[0];

      const starterBatches = [
        {
          course_id: bcaCourse.id,
          name: 'FY-BCA Morning Class A',
          code: 'FYBCA-A',
          timing: '07:30 AM – 11:30 AM',
          classroom: 'Lab Alpha (Room 201)',
          max_capacity: 60,
        },
        {
          course_id: sciCourse.id,
          name: '11th Science Morning Class S1',
          code: '11SCI-S1',
          timing: '08:00 AM – 12:00 PM',
          classroom: 'Lecture Hall 1',
          max_capacity: 60,
        },
      ];

      const { data, error: insertErr } = await supabase.from('batches').insert(starterBatches).select();
      if (insertErr) throw insertErr;

      showToast('Starter classes created successfully!');
      await fetchData();
    } catch (err) {
      alert('Failed to initialize classes: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // 2. Client-side Search and Filtering
  const filteredStudents = useMemo(() => {
    return students.filter((student) => {
      // Keyword Search
      const search = searchTerm.toLowerCase().trim();
      const matchSearch =
        !search ||
        (student.full_name && String(student.full_name).toLowerCase().includes(search)) ||
        (student.admission_no != null && String(student.admission_no).toLowerCase().includes(search)) ||
        (student.roll_no != null && String(student.roll_no).toLowerCase().includes(search)) ||
        (student.phone != null && String(student.phone).includes(search)) ||
        (student.email && String(student.email).toLowerCase().includes(search));

      // Course Filter
      const matchCourse =
        selectedCourseId === 'All' || student.course_id === selectedCourseId;

      // Batch Filter
      const matchBatch =
        selectedBatchId === 'All' || student.batch_id === selectedBatchId;

      // Status Filter
      const matchStatus =
        selectedStatus === 'All' || student.status === selectedStatus;

      // Fee Status Filter
      const feeInfo = getStudentFeeInfo(student);
      const matchFee =
        selectedFeeStatus === 'All' || feeInfo.status === selectedFeeStatus;

      return matchSearch && matchCourse && matchBatch && matchStatus && matchFee;
    });
  }, [students, searchTerm, selectedCourseId, selectedBatchId, selectedStatus, selectedFeeStatus]);

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / pageSize));
  const paginatedStudents = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredStudents.slice(start, start + pageSize);
  }, [filteredStudents, currentPage, pageSize]);

  // Adjust page if data length shrinks
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [totalPages, currentPage]);

  // Close export menu on outside click
  useEffect(() => {
    if (!isExportMenuOpen) return;
    const handleClickOutside = (e) => {
      const container = document.getElementById('export-directory-container');
      if (container && !container.contains(e.target)) {
        setIsExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isExportMenuOpen]);

  // Handle Export Directory (Excel or CSV)
  const handleExportDirectory = async (format) => {
    setIsExportMenuOpen(false);
    setIsExporting(true);
    try {
      const listToExport = filteredStudents.length > 0 ? filteredStudents : students;
      if (listToExport.length === 0) {
        alert('No students available to export.');
        return;
      }
      const branding = getStoredAcademySettings();
      const academyName = branding?.academy_name || 'SMS — Student Management System';

      if (format === 'excel') {
        const file = await exportStudentsToExcel(listToExport, academyName);
        showToast(`Exported ${listToExport.length} students to Excel (${file})`);
      } else {
        const file = await exportStudentsToCSV(listToExport, academyName);
        showToast(`Exported ${listToExport.length} students to CSV (${file})`);
      }
    } catch (err) {
      console.error('Export error:', err);
      alert('Failed to export students: ' + err.message);
    } finally {
      setIsExporting(false);
    }
  };

  // Open Add Modal
  const handleOpenAdd = () => {
    const cap = checkStudentCapacityAllowed(students.length, 1);
    if (!cap.allowed) {
      setCapacityNotice({
        title: 'Student Capacity Limit Reached',
        message: `Your current license plan allows up to ${cap.maxStudents} students (${cap.tier.name}). You currently have ${students.length} students enrolled. To add more students, please contact developer Dhruv Shah (+91 8866039007) to upgrade your plan tier.`,
      });
      return;
    }
    setModalError('');
    setFormData({
      ...initialFormState,
      course_id: courses[0]?.id || '',
      batch_id: batches[0]?.id || '',
      admission_no: `SMS-2026-${Math.floor(1000 + Math.random() * 9000)}`,
    });
    setShowAdvancedFields(false);
    setIsAddModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (student) => {
    setModalError('');
    setStudentToEdit(student);
    setFormData({
      full_name: student.full_name || '',
      admission_no: student.admission_no || '',
      roll_no: student.roll_no != null ? String(student.roll_no) : '',
      course_id: student.course_id || (courses[0]?.id || ''),
      batch_id: student.batch_id || (batches[0]?.id || ''),
      phone: student.phone || '',
      email: student.email || '',
      gender: student.gender || '',
      dob: student.dob || '',
      enrollment_date: student.enrollment_date || todayLocal(),
      blood_group: student.blood_group || '',
      tuition_fee: student.tuition_fee ? String(student.tuition_fee) : '',
      status: student.status || 'active',
      address: student.address || '',
    });
    setShowAdvancedFields(Boolean(student.dob || student.blood_group || student.address));
  };

  // Save Student (Add or Edit)
  const handleSaveStudent = async (e) => {
    e.preventDefault();
    setModalError('');

    if (!formData.full_name.trim()) {
      setModalError('Student full name is required.');
      return;
    }
    if (!formData.admission_no.trim()) {
      setModalError('Admission number / Student ID is required.');
      return;
    }
    if (!formData.course_id) {
      setModalError('Please select a course.');
      return;
    }
    if (!formData.batch_id) {
      setModalError('Please select a class.');
      return;
    }

    if (!studentToEdit) {
      if (formData.guardian_mode === 'existing') {
        if (!formData.guardian_id) {
          setModalError('Please select a parent to link with this student.');
          return;
        }
      } else {
        if (!formData.guardian_name.trim() || !formData.guardian_phone.trim()) {
          setModalError('Parent full name and contact phone number are required.');
          return;
        }
      }
    }

    // Catch typing mistakes before anything is saved
    const digits = (v) => String(v || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    const badPhone = (v) => String(v || '').trim() !== '' && digits(v).length !== 10;
    if (badPhone(formData.phone)) {
      setModalError('Student phone number must have 10 digits (or leave it empty).');
      return;
    }
    if (!studentToEdit && formData.guardian_mode !== 'existing' && badPhone(formData.guardian_phone)) {
      setModalError('Parent phone number must have 10 digits. It is used for WhatsApp and Telegram.');
      return;
    }
    if (formData.email.trim() && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(formData.email.trim())) {
      setModalError('This email address is not valid (or leave it empty).');
      return;
    }
    const today = todayLocal();
    if (formData.dob && formData.dob >= today) {
      setModalError('Date of birth cannot be today or in the future.');
      return;
    }
    if (formData.dob && formData.dob < `${Number(today.slice(0, 4)) - 60}-01-01`) {
      setModalError('Please check the date of birth: the year looks wrong.');
      return;
    }
    if (formData.enrollment_date && formData.enrollment_date > today) {
      setModalError('Admission date cannot be in the future.');
      return;
    }
    if (Number(formData.tuition_fee) < 0) {
      setModalError('Fee cannot be less than zero.');
      return;
    }
    const roll = String(formData.roll_no ?? '').trim();
    const sameRoll = roll && students.find((x) => x.id !== studentToEdit?.id && x.batch_id === formData.batch_id && String(x.roll_no ?? '').trim() === roll);
    if (sameRoll) {
      setModalError(`Roll number ${roll} is already given to ${sameRoll.full_name} in this class. Use another roll number.`);
      return;
    }
    // Same parent phone already saved: brothers and sisters should share one parent, not two copies
    let guardianMode = formData.guardian_mode;
    let guardianId = formData.guardian_id;
    if (!studentToEdit && guardianMode !== 'existing') {
      const existing = parents.find((x) => digits(x.phone) === digits(formData.guardian_phone));
      if (existing) {
        if (!confirm(`${existing.full_name} is already saved with phone ${existing.phone}.\n\nPress OK to link this student to ${existing.full_name} (recommended for brothers and sisters).\nPress Cancel to go back and check the number.`)) return;
        guardianMode = 'existing';
        guardianId = existing.id;
      }
    }

    setIsSubmitting(true);

    try {
      const payload = {
        full_name: formData.full_name.trim().replace(/\s+/g, ' '),
        admission_no: formData.admission_no.trim(),
        roll_no: formData.roll_no != null ? String(formData.roll_no).trim() || null : null,
        course_id: formData.course_id,
        batch_id: formData.batch_id,
        phone: formData.phone.trim() ? digits(formData.phone) : null,
        email: formData.email.trim().toLowerCase() || null,
        gender: formData.gender,
        dob: formData.dob || null,
        enrollment_date: formData.enrollment_date || new Date().toISOString().split('T')[0],
        blood_group: formData.blood_group || null,
        status: formData.status,
        address: formData.address.trim() || null,
      };

      // Two students with one admission number would share attendance marks
      const admission = payload.admission_no.toLowerCase();
      if (students.some((s) => s.id !== studentToEdit?.id && String(s.admission_no || '').trim().toLowerCase() === admission)) {
        throw new Error('A student with this Admission Number already exists. Please use a unique ID.');
      }

      if (studentToEdit) {
        // UPDATE existing student in Supabase
        const { error: updateErr } = await supabase
          .from('students')
          .update(payload)
          .eq('id', studentToEdit.id);

        if (updateErr) throw updateErr;
        if (Number(formData.tuition_fee || 0) !== Number(studentToEdit.tuition_fee || 0)) {
          await setStudentTotalFee(studentToEdit.id, formData.tuition_fee);
        }

        showToast(`Student record for ${payload.full_name} updated successfully!`);
        setStudentToEdit(null);
      } else {
        // Enforce Student Capacity Tier Limit
        const cap = checkStudentCapacityAllowed(students.length, 1);
        if (!cap.allowed) {
          setModalError(`Plan Limit Exceeded: Maximum allowed students is ${cap.maxStudents} (${cap.tier.name}). Please contact developer Dhruv Shah (+91 8866039007) to upgrade your plan.`);
          setIsSubmitting(false);
          return;
        }

        // INSERT new student in Supabase
        const { data: newStudent, error: insertErr } = await supabase
          .from('students')
          .insert([payload])
          .select()
          .single();

        if (insertErr) throw insertErr;
        if (newStudent && Number(formData.tuition_fee) > 0) await setStudentTotalFee(newStudent.id, formData.tuition_fee);

        // Associate Guardian in parent_students
        let parentId = guardianId;
        if (guardianMode === 'new') {
          const { data: newParent, error: pErr } = await supabase
            .from('parents')
            .insert([{
              full_name: formData.guardian_name.trim(),
              phone: digits(formData.guardian_phone),
              relationship: formData.guardian_relationship || 'Father',
              preferred_notification_channel: 'telegram',
            }])
            .select()
            .single();

          if (!pErr && newParent) {
            parentId = newParent.id;
          }
        }

        if (parentId && newStudent) {
          try {
            await supabase.from('parent_students').insert([{
              parent_id: parentId,
              student_id: newStudent.id,
              relationship: formData.guardian_relationship || 'Father',
              is_primary_contact: true,
              contact_priority: 'primary',
              alert_preference: 'all',
            }]);
          } catch (psErr) {
            console.warn('Could not insert parent_students junction:', psErr.message);
          }
        }

        showToast(`Student ${payload.full_name} enrolled and linked with parent!`);
        setIsAddModalOpen(false);
      }

      await fetchData();
      if (onRefreshCounts) onRefreshCounts();
    } catch (err) {
      console.error('Save student error:', err);
      if (err.message?.includes('duplicate key') || err.message?.includes('students_admission_no_key')) {
        setModalError('A student with this Admission Number already exists. Please use a unique ID.');
      } else {
        setModalError(err.message || 'Failed to save the student record.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete Student
  const handleConfirmDelete = async () => {
    if (!studentToDelete) return;
    setIsSubmitting(true);

    try {
      const { error: deleteErr } = await supabase
        .from('students')
        .delete()
        .eq('id', studentToDelete.id);

      if (deleteErr) throw deleteErr;

      showToast(`Student ${studentToDelete.full_name} deleted from database.`);
      setStudentToDelete(null);
      await fetchData();
      if (onRefreshCounts) onRefreshCounts();
    } catch (err) {
      console.error('Delete student error:', err);
      alert('Failed to delete student: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Batches filtered by chosen course for the Form
  const availableBatchesForCourse = useMemo(() => {
    if (!formData.course_id) return batches;
    return batches.filter((b) => b.course_id === formData.course_id);
  }, [batches, formData.course_id]);

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h1 className="page-title" style={{ margin: 0 }}>Students</h1>
            <span
              style={{
                fontSize: '12px',
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: '12px',
                backgroundColor: getMaxStudentCapacity() >= 5000 ? '#f0fdf4' : (students.length >= getMaxStudentCapacity() ? '#fef2f2' : '#eff6ff'),
                color: getMaxStudentCapacity() >= 5000 ? '#15803d' : (students.length >= getMaxStudentCapacity() ? '#dc2626' : '#1e40af'),
                border: `1px solid ${getMaxStudentCapacity() >= 5000 ? '#bbf7d0' : (students.length >= getMaxStudentCapacity() ? '#fecaca' : '#bfdbfe')}`,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px'
              }}
            >
              <Users size={13} />
              <span>
                {students.length} / {getMaxStudentCapacity() >= 5000 ? '5,000+ Unlimited' : `${getMaxStudentCapacity()} Enrolled`} ({getStudentCapacityTier(getMaxStudentCapacity()).name})
              </span>
            </span>

            {getMaxStudentCapacity() < 5000 && students.length >= getMaxStudentCapacity() && (
              <button
                type="button"
                onClick={() => {
                  setCapacityNotice({
                    title: 'Student Capacity Limit Reached',
                    message: `Your current license plan allows up to ${getMaxStudentCapacity()} students (${getStudentCapacityTier(getMaxStudentCapacity()).name}). You currently have ${students.length} students enrolled. To add more students, please contact developer Dhruv Shah (+91 8866039007) to upgrade your plan tier.`,
                  });
                }}
                style={{
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '12px',
                  padding: '3px 10px',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <span>⚡ Upgrade Plan</span>
              </button>
            )}
          </div>
          <p className="page-description">
            Manage enrolled students, inspect academic profiles, and track tuition status
          </p>
        </div>

        <div className="page-actions">
          <Button
            variant="outline"
            size="sm"
            icon={RefreshCw}
            onClick={fetchData}
            disabled={loading}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </Button>

          {/* Export Directory Dropdown */}
          {can('export_data') && <div id="export-directory-container" style={{ position: 'relative' }}>
            <Button
              variant="outline"
              size="md"
              icon={Download}
              onClick={() => setIsExportMenuOpen((prev) => !prev)}
              disabled={loading || isExporting || students.length === 0}
            >
              {isExporting ? 'Exporting...' : 'Export Directory'}
            </Button>

            {isExportMenuOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: '100%',
                  right: 0,
                  marginTop: '6px',
                  backgroundColor: '#ffffff',
                  border: '1px solid var(--border-color)',
                  borderRadius: '8px',
                  boxShadow: 'var(--shadow-md)',
                  minWidth: '220px',
                  zIndex: 50,
                  padding: '6px',
                }}
              >
                <div
                  style={{
                    padding: '6px 10px',
                    fontSize: '11px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    color: 'var(--text-light)',
                    letterSpacing: '0.5px',
                  }}
                >
                  Download Options
                </div>

                <button
                  type="button"
                  onClick={() => handleExportDirectory('excel')}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '8px 12px',
                    fontSize: '13px',
                    fontWeight: 500,
                    color: 'var(--text-primary)',
                    backgroundColor: 'transparent',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'background-color 0.15s ease',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--bg-subtle)')}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                >
                  <FileSpreadsheet size={16} style={{ color: '#16a34a', flexShrink: 0 }} />
                  <div>
                    <div style={{ fontWeight: 600 }}>Excel Spreadsheet</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Format: .xlsx (formatted)</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleExportDirectory('csv')}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '8px 12px',
                    fontSize: '13px',
                    fontWeight: 500,
                    color: 'var(--text-primary)',
                    backgroundColor: 'transparent',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    textAlign: 'left',
                    marginTop: '2px',
                    transition: 'background-color 0.15s ease',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--bg-subtle)')}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                >
                  <FileText size={16} style={{ color: '#2563eb', flexShrink: 0 }} />
                  <div>
                    <div style={{ fontWeight: 600 }}>CSV Text File</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Format: .csv (standard)</div>
                  </div>
                </button>
              </div>
            )}
          </div>}

          {/* Import Dropdown Menu */}
          {can('import_data') && <div style={{ position: 'relative' }}>
            <Button
              variant="outline"
              size="md"
              icon={Upload}
              onClick={() => setIsImportMenuOpen(!isImportMenuOpen)}
            >
              Import Data ▾
            </Button>

            {isImportMenuOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: '100%',
                  right: 0,
                  marginTop: '6px',
                  backgroundColor: '#ffffff',
                  border: '1px solid var(--border-color)',
                  borderRadius: '8px',
                  boxShadow: 'var(--shadow-md)',
                  minWidth: '240px',
                  zIndex: 50,
                  padding: '6px',
                }}
              >
                <div
                  style={{
                    padding: '6px 10px',
                    fontSize: '11px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    color: 'var(--text-light)',
                    letterSpacing: '0.5px',
                  }}
                >
                  Import Options
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsImportMenuOpen(false);
                    setIsMasterModalOpen(true);
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '8px 12px',
                    fontSize: '13px',
                    fontWeight: 500,
                    color: 'var(--text-primary)',
                    backgroundColor: 'transparent',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'background-color 0.15s ease',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--bg-subtle)')}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                >
                  <Sparkles size={16} style={{ color: '#6366f1', flexShrink: 0 }} />
                  <div>
                    <div style={{ fontWeight: 600 }}>Master File Auto-Import</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Excel, CSV, JSON, .smsdb</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsImportMenuOpen(false);
                    setIsImportModalOpen(true);
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '8px 12px',
                    fontSize: '13px',
                    fontWeight: 500,
                    color: 'var(--text-primary)',
                    backgroundColor: 'transparent',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    textAlign: 'left',
                    marginTop: '2px',
                    transition: 'background-color 0.15s ease',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--bg-subtle)')}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                >
                  <Layers size={16} style={{ color: '#0ea5e9', flexShrink: 0 }} />
                  <div>
                    <div style={{ fontWeight: 600 }}>Per-Table Wizard</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Step-by-step table mapping</div>
                  </div>
                </button>
              </div>
            )}
          </div>}

          {can('edit_students') && (
            <Button
              variant="primary"
              size="md"
              icon={Plus}
              onClick={handleOpenAdd}
            >
              Add Student
            </Button>
          )}
        </div>
      </div>

      {/* Toast Notification */}
      {toastMessage && (
        <div
          style={{
            marginBottom: '16px',
            padding: '10px 16px',
            backgroundColor: 'var(--status-present-bg)',
            border: '1px solid var(--status-present-border)',
            borderRadius: '6px',
            color: 'var(--status-present)',
            fontSize: '13px',
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Sparkles size={16} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Database Error Banner */}
      {error && (
        <div
          style={{
            marginBottom: '16px',
            padding: '12px 16px',
            backgroundColor: 'var(--status-absent-bg)',
            border: '1px solid var(--status-absent-border)',
            borderRadius: '6px',
            color: 'var(--status-absent)',
            fontSize: '13px',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px',
          }}
        >
          <AlertCircle size={18} style={{ marginTop: '2px', flexShrink: 0 }} />
          <div>
            <strong>Database Error:</strong> {error}
          </div>
        </div>
      )}

      {/* If No Batches in DB prompt */}
      {!loading && batches.length === 0 && (
        <div
          style={{
            marginBottom: '16px',
            padding: '12px 16px',
            backgroundColor: '#fffbeb',
            border: '1px solid #fde68a',
            borderRadius: '6px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#92400e' }}>
            <Layers size={18} />
            <span>
              <strong>Note:</strong> No class has been created yet. Students require an assigned class.
            </span>
          </div>
          <Button
            variant="gold"
            size="sm"
            onClick={handleInitializeDefaultBatches}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Creating...' : 'Initialize Starter Classes'}
          </Button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div
        className="erp-card"
        style={{
          padding: '16px',
          marginBottom: '20px',
          display: 'flex',
          gap: '12px',
          alignItems: 'center',
          flexWrap: 'wrap',
          backgroundColor: '#ffffff',
        }}
      >
        {/* Search */}
        <label className="search-field wide">
          <Search size={16} />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search by name, admission no, roll no or phone"
          />
        </label>

        {/* Course Filter */}
        <div style={{ width: '180px' }}>
          <select
            value={selectedCourseId}
            onChange={(e) => {
              setSelectedCourseId(e.target.value);
              setCurrentPage(1);
            }}
            className="form-select"
          >
            <option value="All">All Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Batch Filter */}
        <div style={{ width: '180px' }}>
          <select
            value={selectedBatchId}
            onChange={(e) => {
              setSelectedBatchId(e.target.value);
              setCurrentPage(1);
            }}
            className="form-select"
          >
            <option value="All">All Classes</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>
        </div>

        {/* Status Filter */}
        <div style={{ width: '140px' }}>
          <select
            value={selectedStatus}
            onChange={(e) => {
              setSelectedStatus(e.target.value);
              setCurrentPage(1);
            }}
            className="form-select"
          >
            <option value="All">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="suspended">Suspended</option>
            <option value="graduated">Graduated</option>
          </select>
        </div>

        {/* Fee Status Filter */}
        <div style={{ width: '160px' }}>
          <select
            value={selectedFeeStatus}
            onChange={(e) => {
              setSelectedFeeStatus(e.target.value);
              setCurrentPage(1);
            }}
            className="form-select"
          >
            <option value="All">All Fee Status</option>
            <option value="paid">Fees Cleared</option>
            <option value="partial">Partial Paid</option>
            <option value="pending">Pending</option>
            <option value="overdue">Overdue</option>
          </select>
        </div>

        <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginLeft: 'auto' }}>
          <strong>{filteredStudents.length}</strong> {filteredStudents.length === 1 ? 'student' : 'students'}
        </div>
      </div>

      {/* Main Student Data Table */}
      <div className="table-container">
        <div className="erp-table-scroll">
          <table className="erp-table">
            <thead>
              <tr>
                <th style={{ width: '130px' }}>Admission No.</th>
                <th>Name</th>
                <th>Class</th>
                <th>Phone</th>
                <th>Fee Status</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    <RefreshCw size={22} className="animate-spin" style={{ marginBottom: '8px' }} />
                    <div>Loading records from database...</div>
                  </td>
                </tr>
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--text-muted)' }}>
                    <UserCheck size={32} color="var(--gold-dark)" style={{ marginBottom: '10px' }} />
                    <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--navy-950)' }}>
                      {students.length === 0
                        ? 'No Student Records Found'
                        : 'No matching student records found'}
                    </div>
                    <div style={{ fontSize: '12px', marginTop: '4px', maxWidth: '400px', margin: '4px auto 16px' }}>
                      {students.length === 0
                        ? 'Your student registry is currently empty. Click below to add your first student record.'
                        : 'Try adjusting your search keyword or clearing the filters.'}
                    </div>
                    {students.length === 0 && can('edit_students') && (
                      <Button variant="primary" size="sm" icon={Plus} onClick={handleOpenAdd}>
                        Add Student
                      </Button>
                    )}
                  </td>
                </tr>
              ) : (
                paginatedStudents.map((student) => (
                  <tr key={student.id}>
                    <td>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 600, color: 'var(--navy-900)' }}>
                        {student.admission_no}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--navy-950)' }}>
                        {student.full_name}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {student.roll_no ? `Roll: ${student.roll_no}` : ''}
                        {student.roll_no && student.email ? ' • ' : ''}
                        {student.email || ''}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--navy-800)' }}>
                        {student.batches?.name || 'Unassigned Class'}
                      </div>
                      {student.courses?.code && (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {student.courses.code}
                        </div>
                      )}
                    </td>
                    <td style={{ fontSize: '12px' }}>
                      {student.phone ? (
                        <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <Phone size={11} color="var(--navy-700)" /> {student.phone}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-light)' }}>—</span>
                      )}
                    </td>
                    <td>
                      {(() => {
                        const fee = getStudentFeeInfo(student);
                        return (
                          <div>
                            <Badge status={fee.badgeStatus}>
                              {fee.label}
                            </Badge>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
                              ₹{fee.paid.toLocaleString('en-IN')} / ₹{fee.total.toLocaleString('en-IN')}
                            </div>
                          </div>
                        );
                      })()}
                    </td>
                    <td>
                      <Badge
                        status={
                          student.status === 'active'
                            ? 'Present'
                            : student.status === 'suspended'
                            ? 'Absent'
                            : 'Pending'
                        }
                      >
                        {student.status}
                      </Badge>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <Button
                          variant="outline"
                          size="sm"
                          icon={Eye}
                          onClick={() => setActiveViewStudent(student)}
                          title="View Profile Profile"
                        >
                          View
                        </Button>
                        {can('edit_students') && (
                          <Button
                            variant="outline"
                            size="sm"
                            icon={Edit}
                            onClick={() => handleOpenEdit(student)}
                            title="Edit Student"
                          >
                            Edit
                          </Button>
                        )}
                        {can('delete_students') && (
                          <Button
                            variant="danger"
                            size="sm"
                            icon={Trash2}
                            onClick={() => setStudentToDelete(student)}
                            title="Delete Student"
                          >
                            Delete
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={filteredStudents.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
        />
      </div>

      {/* STUDENT ACADEMIC DOSSIER MODAL (Phase 4) */}
      {activeViewStudent && (
        <StudentAcademicDossier
          student={activeViewStudent}
          isOpen={Boolean(activeViewStudent)}
          onClose={() => setActiveViewStudent(null)}
          onUpdateStudent={() => {
            fetchData();
            if (onRefreshCounts) onRefreshCounts();
          }}
        />
      )}

      {/* ADD / EDIT STUDENT MODAL */}
      <Modal
        isOpen={isAddModalOpen || Boolean(studentToEdit)}
        onClose={() => {
          setIsAddModalOpen(false);
          setStudentToEdit(null);
        }}
        title={studentToEdit ? 'Edit Student Record' : 'Register New Student Admission'}
        subtitle="Admission details"
        size="lg"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setIsAddModalOpen(false);
                setStudentToEdit(null);
              }}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleSaveStudent}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Saving...' : studentToEdit ? 'Save Changes' : 'Confirm Admission'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveStudent} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {modalError && (
            <div
              style={{
                padding: '10px 14px',
                backgroundColor: 'var(--status-absent-bg)',
                border: '1px solid var(--status-absent-border)',
                borderRadius: '6px',
                color: 'var(--status-absent)',
                fontSize: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <AlertCircle size={15} />
              <span>{modalError}</span>
            </div>
          )}

          {/* Section 1: Basic Details */}
          <div>
            <div
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: 'var(--navy-900)',
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
                marginBottom: '10px',
                borderBottom: '1px solid var(--border-subtle)',
                paddingBottom: '4px',
              }}
            >
              1. Basic Information
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
              <Input
                label="Student Full Name"
                value={formData.full_name}
                onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                placeholder="e.g. Aarav Sharma"
                required
              />

              <Input
                label="Admission Number / Student ID"
                value={formData.admission_no}
                onChange={(e) => setFormData({ ...formData, admission_no: e.target.value })}
                placeholder="e.g. SMS-2026-0101"
                required
              />

              <Input
                label="Roll Number"
                value={formData.roll_no}
                onChange={(e) => setFormData({ ...formData, roll_no: e.target.value })}
                placeholder="e.g. 15 (Optional)"
              />

              <Select
                label="Gender"
                value={formData.gender}
                onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                options={['Male', 'Female', 'Other']}
              />
            </div>
          </div>

          {/* Section 2: Academic Details */}
          <div>
            <div
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: 'var(--navy-900)',
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
                marginBottom: '10px',
                borderBottom: '1px solid var(--border-subtle)',
                paddingBottom: '4px',
              }}
            >
              2. Academic Stream &amp; Cohort
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
              <Select
                label="Academic Course"
                value={formData.course_id}
                onChange={(e) => {
                  const newCourseId = e.target.value;
                  const matchingBatches = batches.filter((b) => b.course_id === newCourseId);
                  setFormData({
                    ...formData,
                    course_id: newCourseId,
                    batch_id: matchingBatches[0]?.id || (batches[0]?.id || ''),
                  });
                }}
                options={courses.map((c) => ({
                  value: c.id,
                  label: `${c.code} — ${c.name}`,
                }))}
                required
              />

              <Select
                label="Assigned Class"
                value={formData.batch_id}
                onChange={(e) => setFormData({ ...formData, batch_id: e.target.value })}
                options={
                  availableBatchesForCourse.length > 0
                    ? availableBatchesForCourse.map((b) => ({
                        value: b.id,
                        label: `${b.code} — ${b.name}`,
                      }))
                    : batches.map((b) => ({
                        value: b.id,
                        label: `${b.code} — ${b.name}`,
                      }))
                }
                placeholder={batches.length === 0 ? 'No classes available' : 'Select Class...'}
                required
              />

              <Input
                label="Admission Date"
                type="date"
                value={formData.enrollment_date}
                onChange={(e) => setFormData({ ...formData, enrollment_date: e.target.value })}
                required
              />

              <Select
                label="Academic Status"
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                options={[
                  { value: 'active', label: 'Active' },
                  { value: 'inactive', label: 'Inactive' },
                  { value: 'suspended', label: 'Suspended' },
                  { value: 'graduated', label: 'Graduated' },
                ]}
              />
            </div>
          </div>

          {/* Section 3: Contact Details */}
          <div>
            <div
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: 'var(--navy-900)',
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
                marginBottom: '10px',
                borderBottom: '1px solid var(--border-subtle)',
                paddingBottom: '4px',
              }}
            >
              3. Contact Details
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
              <Input
                label="Primary Contact Phone"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="+91 98401 23450"
              />

              <Input
                label="Student Email Address"
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="student@domain.com"
              />
            </div>
          </div>

          <Input
            label="Total Course Fee for this Year (₹)"
            type="number"
            min="0"
            value={formData.tuition_fee}
            onChange={(e) => setFormData({ ...formData, tuition_fee: e.target.value })}
            placeholder="e.g. 25000"
            helperText="Optional here; it can also be entered when the first payment is recorded"
          />

          {/* Section: Guardian & Emergency Contact (Mandatory) */}
          {!studentToEdit && (
            <div>
              <div
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  color: 'var(--navy-900)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px',
                  marginBottom: '10px',
                  borderBottom: '1px solid var(--border-subtle)',
                  paddingBottom: '4px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '6px',
                }}
              >
                <span>4. Guardian &amp; Parent Association (Required *)</span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, guardian_mode: 'existing' })}
                    style={{
                      fontSize: '11px',
                      padding: '3px 8px',
                      borderRadius: '4px',
                      border: '1px solid',
                      cursor: 'pointer',
                      backgroundColor: formData.guardian_mode === 'existing' ? 'var(--navy-900)' : '#f8fafc',
                      color: formData.guardian_mode === 'existing' ? '#ffffff' : 'var(--text-muted)',
                      borderColor: formData.guardian_mode === 'existing' ? 'var(--navy-900)' : '#cbd5e1',
                      fontWeight: 600,
                    }}
                  >
                    Select Existing Parent
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, guardian_mode: 'new' })}
                    style={{
                      fontSize: '11px',
                      padding: '3px 8px',
                      borderRadius: '4px',
                      border: '1px solid',
                      cursor: 'pointer',
                      backgroundColor: formData.guardian_mode === 'new' ? 'var(--navy-900)' : '#f8fafc',
                      color: formData.guardian_mode === 'new' ? '#ffffff' : 'var(--text-muted)',
                      borderColor: formData.guardian_mode === 'new' ? 'var(--navy-900)' : '#cbd5e1',
                      fontWeight: 600,
                    }}
                  >
                    + Add New Parent
                  </button>
                </div>
              </div>

              {formData.guardian_mode === 'existing' ? (
                <Select
                  label="Select Registered Parent *"
                  value={formData.guardian_id}
                  onChange={(e) => setFormData({ ...formData, guardian_id: e.target.value })}
                  options={parents.map((p) => ({
                    value: p.id,
                    label: `${p.full_name} (${p.phone || 'No phone'}) — ${p.relationship || 'Guardian'}`,
                  }))}
                  placeholder={parents.length === 0 ? 'No parents registered yet (click + Add New Parent above)' : 'Choose a registered parent...'}
                  required
                />
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                  <Input
                    label="Parent Full Name *"
                    value={formData.guardian_name}
                    onChange={(e) => setFormData({ ...formData, guardian_name: e.target.value })}
                    placeholder="e.g. Ramesh Patel"
                    required
                  />
                  <Input
                    label="Parent Phone Number *"
                    value={formData.guardian_phone}
                    onChange={(e) => setFormData({ ...formData, guardian_phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    required
                  />
                  <Select
                    label="Relationship"
                    value={formData.guardian_relationship}
                    onChange={(e) => setFormData({ ...formData, guardian_relationship: e.target.value })}
                    options={['Father', 'Mother', 'Local Guardian', 'Guardian', 'Other']}
                  />
                </div>
              )}
            </div>
          )}

          {/* Section 5: Collapsible Optional Details */}
          <div style={{ borderTop: '1px dashed var(--border-subtle)', paddingTop: '10px' }}>
            <button
              type="button"
              onClick={() => setShowAdvancedFields(!showAdvancedFields)}
              style={{
                background: 'none',
                border: 'none',
                padding: '4px 0',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12px',
                fontWeight: 600,
                color: 'var(--navy-800)',
                cursor: 'pointer',
              }}
            >
              <span>{showAdvancedFields ? '▾ Hide Additional Details' : '▸ Add Optional Details (DOB, Blood Group, Address)'}</span>
            </button>

            {showAdvancedFields && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '10px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
                  <Input
                    label="Date of Birth"
                    type="date"
                    value={formData.dob}
                    onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                  />

                  <Select
                    label="Blood Group"
                    value={formData.blood_group}
                    onChange={(e) => setFormData({ ...formData, blood_group: e.target.value })}
                    options={['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-']}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>
                    Residential Address
                  </label>
                  <textarea
                    className="form-textarea"
                    rows={2}
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    placeholder="e.g. Matunga West, Mumbai"
                    style={{ width: '100%', resize: 'vertical' }}
                  />
                </div>
              </div>
            )}
          </div>
        </form>
      </Modal>

      {/* DELETE CONFIRMATION MODAL */}
      <Modal
        isOpen={Boolean(studentToDelete)}
        onClose={() => setStudentToDelete(null)}
        title="Confirm Student Removal"
        subtitle="This cannot be undone"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setStudentToDelete(null)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleConfirmDelete}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Deleting...' : 'Delete Student Record'}
            </Button>
          </>
        }
      >
        {studentToDelete && (
          <div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              Are you sure you want to delete student <strong>{studentToDelete.full_name}</strong> (Admission ID: <code>{studentToDelete.admission_no}</code>)?
            </div>
            <div
              style={{
                marginTop: '12px',
                padding: '10px 14px',
                backgroundColor: 'var(--status-absent-bg)',
                borderRadius: '6px',
                border: '1px solid var(--status-absent-border)',
                fontSize: '12px',
                color: 'var(--status-absent)',
              }}
            >
              <strong>Warning:</strong> This will permanently delete the student and remove any associated attendance or parent links. This action cannot be undone.
            </div>
          </div>
        )}
      </Modal>

      {/* Master File Auto-Import Modal */}
      <MasterImportModal
        isOpen={isMasterModalOpen}
        onClose={() => setIsMasterModalOpen(false)}
        onSuccess={() => {
          fetchData();
          if (onRefreshCounts) onRefreshCounts();
          showToast('Master file imported & personal database updated successfully!');
        }}
      />

      {/* Bulk Import Modal */}
      <BulkImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        initialEntity="students"
        onImportSuccess={() => {
          fetchData();
          if (onRefreshCounts) onRefreshCounts();
          showToast('Bulk student import completed successfully!');
        }}
      />

      {/* Capacity Upgrade Prompt Modal */}
      {capacityNotice && (
        <Modal
          isOpen={true}
          onClose={() => setCapacityNotice(null)}
          title="Plan Capacity Reached — Upgrade Required"
          size="sm"
        >
          <div style={{ padding: '8px 0', textAlign: 'center' }}>
            <div style={{ width: '52px', height: '52px', borderRadius: '50%', backgroundColor: '#fef2f2', border: '1px solid #fecaca', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px auto', color: '#dc2626' }}>
              <AlertCircle size={28} />
            </div>
            <h3 style={{ margin: '0 0 8px 0', fontSize: '16px', fontWeight: 800, color: 'var(--navy-950)' }}>
              {capacityNotice.title}
            </h3>
            <p style={{ margin: '0 0 16px 0', fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              {capacityNotice.message}
            </p>
            <div style={{ padding: '12px', backgroundColor: 'var(--bg-subtle)', borderRadius: '8px', border: '1px solid var(--border-subtle)', textAlign: 'left', marginBottom: '16px', fontSize: '12.5px' }}>
              <div style={{ fontWeight: 700, color: 'var(--navy-950)', marginBottom: '4px' }}>
                📞 Developer Contact for Instant Upgrade:
              </div>
              <div style={{ color: 'var(--text-secondary)' }}>
                Phone / WhatsApp: <b>+91 8866039007</b><br />
                Email: <b>dushah2007@gmail.com</b>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <Button
                variant="gold"
                size="md"
                style={{
                  width: '100%',
                  backgroundColor: '#16a34a',
                  borderColor: '#15803d',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  fontWeight: 700
                }}
                onClick={() => {
                  const schoolName = localStorage.getItem('erp_institute_name') || 'Our School';
                  const maxCap = getMaxStudentCapacity();
                  const text = `Hello Dhruv Shah, our school (${schoolName}) has reached the student capacity limit (${maxCap} students) on SMS. We would like to upgrade our plan to the next slab. Please help us upgrade.`;
                  const url = `https://api.whatsapp.com/send?phone=918866039007&text=${encodeURIComponent(text)}`;
                  if (typeof window !== 'undefined') {
                    window.open(url, '_blank');
                  }
                }}
              >
                <MessageSquare size={16} />
                <span>Message Developer on WhatsApp (+91 8866039007)</span>
              </Button>
              <Button
                variant="outline"
                size="md"
                style={{ width: '100%' }}
                onClick={() => setCapacityNotice(null)}
              >
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
