import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Clock,
  MapPin,
  User,
  BookOpen,
  Layers,
  Edit,
  Trash2,
  RefreshCw,
  Search,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  Upload,
  ArrowUpCircle,
} from 'lucide-react';
import DataTable from '../components/common/DataTable';
import Badge from '../components/common/Badge';
import Button from '../components/common/Button';
import Modal from '../components/common/Modal';
import Input from '../components/common/Input';
import Select from '../components/common/Select';
import BulkImportModal from '../components/importer/BulkImportModal';
import PromoteClassModal from '../components/students/PromoteClassModal';
import Pagination from '../components/common/Pagination';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { autoDistributeMisassignedStudents, repairBatchCourseLinkages } from '../lib/batchRepairService';
import { extractStandardAndSection } from '../lib/classHierarchyHelper';

/**
 * Courses & Batches Management Page — Real Supabase Integration
 */
export default function BatchesPage({ onRefreshCounts }) {
  const [batches, setBatches] = useState([]);
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toastMessage, setToastMessage] = useState('');

  // Pagination & Filters
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('All');

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isPromoteOpen, setIsPromoteOpen] = useState(false);
  const [batchToEdit, setBatchToEdit] = useState(null);
  const [batchToDelete, setBatchToDelete] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  // Form State
  const initialForm = {
    code: '',
    name: '',
    section: 'A',
    course_id: '',
    academic_year: '2026-27',
    shift: 'Morning',
    timing: '07:30 AM – 10:30 AM',
    classroom: 'Room 101',
    max_capacity: 60,
  };
  const [formData, setFormData] = useState(initialForm);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 4000);
  };

  // Fetch batches and courses from Supabase
  const fetchData = async () => {
    if (!isSupabaseConfigured || !supabase) {
      setError('The database is not ready yet.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // 1. Fetch courses
      const { data: coursesData, error: coursesErr } = await supabase
        .from('courses')
        .select('id, name, code, level')
        .order('name');
      if (coursesErr) throw coursesErr;

      // 2. Fetch batches with joined courses and student count
      const { data: batchesData, error: batchesErr } = await supabase
        .from('batches')
        .select(`
          id,
          code,
          name,
          course_id,
          academic_year,
          shift,
          timing,
          classroom,
          max_capacity,
          is_active,
          created_at,
          courses:course_id ( id, name, code, level ),
          students:students ( count )
        `)
        .order('created_at', { ascending: false });

      if (batchesErr) throw batchesErr;

      setCourses(coursesData || []);
      setBatches(batchesData || []);
    } catch (err) {
      console.error('Error fetching classes:', err);
      setError(err.message || 'Failed to load classes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Filtered Batches
  const filteredBatches = useMemo(() => {
    return batches.filter((b) => {
      const search = searchTerm.toLowerCase().trim();
      const matchSearch =
        !search ||
        (b.name && b.name.toLowerCase().includes(search)) ||
        (b.code && b.code.toLowerCase().includes(search)) ||
        (b.classroom && b.classroom.toLowerCase().includes(search)) ||
        (b.courses?.name && b.courses.name.toLowerCase().includes(search));

      const matchCourse =
        selectedCourseId === 'All' || b.course_id === selectedCourseId;

      return matchSearch && matchCourse;
    });
  }, [batches, searchTerm, selectedCourseId]);

  // 20-Row Pagination Calculation
  const totalPages = Math.ceil(filteredBatches.length / pageSize) || 1;
  const paginatedBatches = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredBatches.slice(start, start + pageSize);
  }, [filteredBatches, currentPage, pageSize]);

  // Open Create Modal
  const handleOpenCreate = () => {
    setModalError('');
    setFormData({
      ...initialForm,
      course_id: courses[0]?.id || '',
    });
    setIsCreateModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (batch) => {
    setModalError('');
    setBatchToEdit(batch);
    const { section } = extractStandardAndSection(batch);
    setFormData({
      code: batch.code || '',
      name: batch.name || '',
      section: batch.section || section || 'A',
      course_id: batch.course_id || (courses[0]?.id || ''),
      academic_year: batch.academic_year || '2026-27',
      shift: batch.shift || 'Morning',
      timing: batch.timing || '',
      classroom: batch.classroom || '',
      max_capacity: batch.max_capacity || 60,
    });
  };

  // Save Batch (Create or Edit)
  const handleSaveBatch = async (e) => {
    e.preventDefault();
    setModalError('');

    if (!formData.name.trim()) {
      setModalError('Class name is required.');
      return;
    }
    if (!formData.code.trim()) {
      setModalError('Class code is required.');
      return;
    }
    setIsSubmitting(true);

    try {
      // No course chosen (a new school has none yet): use the one matching this class, or create it from the batch name.
      let courseId = formData.course_id;
      if (!courseId) {
        const { standard } = extractStandardAndSection({ name: formData.name, code: formData.code });
        const existing = courses.find((c) => String(c.name || '').trim().toLowerCase() === standard.trim().toLowerCase());
        if (existing) {
          courseId = existing.id;
        } else {
          const { data: created, error: courseErr } = await supabase
            .from('courses')
            .insert([{ name: standard, code: formData.code.trim().toUpperCase(), level: standard, is_active: true }])
            .select()
            .single();
          if (courseErr) throw courseErr;
          courseId = created?.id;
        }
      }
      const payload = {
        name: formData.name.trim(),
        code: formData.code.trim().toUpperCase(),
        course_id: courseId,
        academic_year: formData.academic_year.trim() || '2026-27',
        shift: formData.shift,
        timing: formData.timing.trim() || null,
        classroom: formData.classroom.trim() || null,
        max_capacity: Number(formData.max_capacity) || 60,
      };

      // Teacher phones and reports group classes by code, so two classes must never share one
      if (batches.some((b) => b.id !== batchToEdit?.id && String(b.code || '').trim().toUpperCase() === payload.code)) {
        throw new Error(`Class code ${payload.code} is already used by another class. Choose a different code.`);
      }

      if (batchToEdit) {
        // UPDATE
        const { error: updateErr } = await supabase
          .from('batches')
          .update(payload)
          .eq('id', batchToEdit.id);

        if (updateErr) throw updateErr;

        showToast(`Class ${payload.name} updated successfully!`);
        setBatchToEdit(null);
      } else {
        // INSERT
        const { error: insertErr } = await supabase
          .from('batches')
          .insert([payload]);

        if (insertErr) throw insertErr;

        showToast(`Class ${payload.name} created successfully!`);
        setIsCreateModalOpen(false);
      }

      await fetchData();
      if (onRefreshCounts) onRefreshCounts();
    } catch (err) {
      console.error('Save class error:', err);
      if (err.message?.includes('duplicate key') || err.message?.includes('batches_code_key')) {
        setModalError('A class with this code already exists. Please use a unique code.');
      } else {
        setModalError(err.message || 'Failed to save the class.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete Batch
  const handleConfirmDelete = async () => {
    if (!batchToDelete) return;
    setIsSubmitting(true);

    try {
      const { error: deleteErr } = await supabase
        .from('batches')
        .delete()
        .eq('id', batchToDelete.id);

      if (deleteErr) throw deleteErr;

      showToast(`Class ${batchToDelete.name} deleted.`);
      setBatchToDelete(null);
      await fetchData();
      if (onRefreshCounts) onRefreshCounts();
    } catch (err) {
      console.error('Delete class error:', err);
      if (err.message?.includes('foreign key constraint') || err.message?.includes('students_batch_id_fkey')) {
        alert('Cannot delete this class because it still contains enrolled students. Reassign or remove students first.');
      } else {
        alert('Failed to delete class: ' + err.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const [isDistributing, setIsDistributing] = useState(false);
  const handleAutoDistributeStudents = async () => {
    setIsDistributing(true);
    try {
      const res = await autoDistributeMisassignedStudents();
      showToast(res.message);
      await fetchData();
      if (onRefreshCounts) onRefreshCounts();
    } catch (err) {
      alert('Failed to distribute students: ' + err.message);
    } finally {
      setIsDistributing(false);
    }
  };

  return (
    <div>
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Batches &amp; Cohorts</h1>
          <p className="page-description">
            Manage academic classes, assign courses, and monitor classroom capacities
          </p>
        </div>

        <div className="page-actions">
          <Button
            variant="gold"
            size="md"
            icon={Sparkles}
            onClick={handleAutoDistributeStudents}
            disabled={isDistributing || loading}
          >
            {isDistributing ? 'Verifying...' : '⚡ Verify Roster & Linkages'}
          </Button>

          <Button
            variant="outline"
            size="sm"
            icon={RefreshCw}
            onClick={fetchData}
            disabled={loading}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </Button>

          <Button
            variant="outline"
            size="md"
            icon={Upload}
            onClick={() => setIsImportModalOpen(true)}
          >
            Bulk Import
          </Button>

          <Button
            variant="outline"
            size="md"
            icon={ArrowUpCircle}
            onClick={() => setIsPromoteOpen(true)}
            disabled={loading || batches.length < 2}
          >
            New year: move class
          </Button>

          <Button
            variant="primary"
            size="md"
            icon={Plus}
            onClick={handleOpenCreate}
          >
            Create Class
          </Button>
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
        <label className="search-field wide">
          <Search size={16} />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search by code, name, classroom or course"
          />
        </label>

        <div style={{ width: '220px' }}>
          <select
            value={selectedCourseId}
            onChange={(e) => {
              setSelectedCourseId(e.target.value);
              setCurrentPage(1);
            }}
            className="form-select"
          >
            <option value="All">All Academic Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>
        </div>

        <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginLeft: 'auto' }}>
          <strong>{filteredBatches.length}</strong> {filteredBatches.length === 1 ? 'batch' : 'batches'}
        </div>
      </div>

      {/* Batches Table */}
      <div className="table-container">
        <div className="erp-table-scroll">
          <table className="erp-table">
            <thead>
              <tr>
                <th>Class Name</th>
                <th>Course</th>
                <th>Schedule</th>
                <th style={{ width: '150px' }}>Students</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    <RefreshCw size={22} className="animate-spin" style={{ marginBottom: '8px' }} />
                    <div>Loading classes...</div>
                  </td>
                </tr>
              ) : filteredBatches.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--text-muted)' }}>
                    <Layers size={32} color="var(--gold-dark)" style={{ marginBottom: '10px' }} />
                    <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--navy-950)' }}>
                      {batches.length === 0
                        ? 'No Classes Found'
                        : 'No matching classes found'}
                    </div>
                    <div style={{ fontSize: '12px', marginTop: '4px', maxWidth: '400px', margin: '4px auto 16px' }}>
                      {batches.length === 0
                        ? 'Your class list is currently empty. Click below to create your first academic class.'
                        : 'Try adjusting your search query or clearing the course filter.'}
                    </div>
                    {batches.length === 0 && (
                      <Button variant="primary" size="sm" icon={Plus} onClick={handleOpenCreate}>
                        Create Class
                      </Button>
                    )}
                  </td>
                </tr>
              ) : (
                paginatedBatches.map((batch) => {
                  const enrolledCount = batch.students?.[0]?.count || 0;
                  const { section } = extractStandardAndSection(batch);

                  return (
                    <tr key={batch.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '11px',
                              fontWeight: 700,
                              backgroundColor: 'var(--navy-900)',
                              color: '#fff',
                              padding: '2px 6px',
                              borderRadius: '3px',
                            }}
                          >
                            {batch.code}
                          </span>
                          <span
                            style={{
                              backgroundColor: '#e0e7ff',
                              color: '#4338ca',
                              padding: '2px 6px',
                              borderRadius: '3px',
                              fontSize: '10px',
                              fontWeight: 800,
                              fontFamily: 'var(--font-mono)',
                            }}
                          >
                            Div {section}
                          </span>
                          <span style={{ fontWeight: 600, color: 'var(--navy-950)' }}>
                            {batch.name}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 500, color: 'var(--navy-800)' }}>
                          {batch.courses?.name || 'Unassigned'}
                        </div>
                        {batch.courses?.code && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            {batch.courses.code}
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ fontSize: '12px', fontWeight: 500 }}>
                          {batch.timing || 'Schedule pending'}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <MapPin size={11} /> {batch.classroom || 'Room TBD'}
                        </div>
                      </td>
                      <td>
                        <div>
                          <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--navy-950)' }}>
                            {enrolledCount} {enrolledCount === 1 ? 'Student' : 'Students'}
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            Capacity: Unlimited
                          </div>
                        </div>
                      </td>
                      <td>
                        <Badge status={batch.is_active ? 'Present' : 'Pending'}>
                          {batch.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <Button
                            variant="outline"
                            size="sm"
                            icon={Edit}
                            onClick={() => handleOpenEdit(batch)}
                            title="Edit Class"
                          >
                            Edit
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            icon={Trash2}
                            onClick={() => setBatchToDelete(batch)}
                            title="Delete Class"
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={filteredBatches.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
        />
      </div>

      {/* CREATE / EDIT BATCH MODAL */}
      <Modal
        isOpen={isCreateModalOpen || Boolean(batchToEdit)}
        onClose={() => {
          setIsCreateModalOpen(false);
          setBatchToEdit(null);
        }}
        title={batchToEdit ? 'Edit Class' : 'Create New Academic Class'}
        subtitle="Class details, timing and room"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setIsCreateModalOpen(false);
                setBatchToEdit(null);
              }}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleSaveBatch}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Saving...' : batchToEdit ? 'Save Changes' : 'Create Class'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveBatch}>
          {modalError && (
            <div
              style={{
                marginBottom: '14px',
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

          <div style={{ display: 'grid', gridTemplateColumns: '130px 100px 1fr', gap: '12px' }}>
            <Input
              label="Class Code"
              value={formData.code}
              onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
              placeholder="11COM-A"
              required
            />
            <Select
              label="Division / Sec"
              value={formData.section || 'A'}
              onChange={(e) => setFormData({ ...formData, section: e.target.value })}
              options={['A', 'B', 'C', 'D', 'E', 'F']}
            />
            <Input
              label="Class Name"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="11th Commerce — Division A"
              required
            />
          </div>

          <Select
            label="Belongs to Course"
            value={formData.course_id}
            onChange={(e) => setFormData({ ...formData, course_id: e.target.value })}
            options={[
              { value: '', label: courses.length ? '— Create automatically from the class name —' : '— Will be created automatically from the class name —' },
              ...courses.map((c) => ({ value: c.id, label: `${c.code} — ${c.name} (${c.level})` })),
            ]}
          />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <Select
              label="Academic Shift"
              value={formData.shift}
              onChange={(e) => setFormData({ ...formData, shift: e.target.value })}
              options={['Morning', 'Afternoon', 'Evening']}
            />
            <Input
              label="Academic Year"
              value={formData.academic_year}
              onChange={(e) => setFormData({ ...formData, academic_year: e.target.value })}
              placeholder="2026-27"
              required
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <Input
              label="Class Timing"
              value={formData.timing}
              onChange={(e) => setFormData({ ...formData, timing: e.target.value })}
              placeholder="07:30 AM – 11:30 AM"
            />
            <Input
              label="Classroom / Hall"
              value={formData.classroom}
              onChange={(e) => setFormData({ ...formData, classroom: e.target.value })}
              placeholder="Lab Alpha / Room 201"
            />
          </div>

          <Input
            label="Student Capacity (Optional)"
            type="number"
            value={formData.max_capacity || ''}
            onChange={(e) => setFormData({ ...formData, max_capacity: e.target.value })}
            placeholder="Unlimited (Leave blank)"
          />
        </form>
      </Modal>

      {/* DELETE CONFIRMATION MODAL */}
      <Modal
        isOpen={Boolean(batchToDelete)}
        onClose={() => setBatchToDelete(null)}
        title="Confirm Class Deletion"
        subtitle="This cannot be undone"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBatchToDelete(null)}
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
              {isSubmitting ? 'Deleting...' : 'Delete Class'}
            </Button>
          </>
        }
      >
        {batchToDelete && (
          <div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              Are you sure you want to delete class <strong>{batchToDelete.name}</strong> (<code>{batchToDelete.code}</code>)?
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
              <strong>Warning:</strong> Deleting a class requires that no students or attendance records reference it. This action cannot be undone.
            </div>
          </div>
        )}
      </Modal>

      {isPromoteOpen && (
        <PromoteClassModal
          batches={batches}
          onClose={() => setIsPromoteOpen(false)}
          onDone={(message) => {
            setIsPromoteOpen(false);
            fetchData();
            if (onRefreshCounts) onRefreshCounts();
            showToast(message);
          }}
        />
      )}

      {/* Bulk Import Modal */}
      <BulkImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        initialEntity="batches"
        onImportSuccess={() => {
          fetchData();
          if (onRefreshCounts) onRefreshCounts();
          showToast('Classes bulk import completed successfully!');
        }}
      />
    </div>
  );
}
