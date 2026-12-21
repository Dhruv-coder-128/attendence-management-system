import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import AbsenteeModal from '../components/attendance/AbsenteeModal';
import {
  Calendar,
  CheckCircle,
  XCircle,
  Clock,
  Send,
  CheckSquare,
  AlertCircle,
  Sparkles,
  RefreshCw,
  Users,
  Search,
  UserCheck,
  ExternalLink,
  ShieldCheck,
  Copy,
  MessageCircle,
  CheckCircle2,
  CalendarCheck,
  FileSpreadsheet,
  Download,
  Share2,
  ChevronDown,
  ChevronUp,
  Smartphone,
  Radio,
} from 'lucide-react';
import Button from '../components/common/Button';
import Badge from '../components/common/Badge';
import Modal from '../components/common/Modal';
import Input from '../components/common/Input';
import MonthlyAttendanceRegister from '../components/attendance/MonthlyAttendanceRegister';
import { holidayOn, formatDay, HOLIDAYS_EVENT } from '../lib/holidays';
import { useCan } from '../lib/permissions';
import Pagination from '../components/common/Pagination';
import TeacherAppConnectModal from '../components/attendance/TeacherAppConnectModal';
import { exportDailyRegisterToExcel } from '../lib/attendanceExporter';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getActiveHubBaseUrl } from '../lib/useSchoolDatabaseSync';
import {
  getParentTelegramDeepLink,
  linkParentTelegramAccount,
  sendVerifiedAttendanceNotice,
  sendBatchAttendanceNotifications,
  TELEGRAM_BOT_USERNAME,
  getWhatsAppShareUrl,
} from '../lib/telegramClient';

import { todayLocal } from '../lib/dateUtils';
/**
 * Daily Attendance Register — Real Supabase Database Connection
 */
export default function AttendancePage({ onRefreshCounts }) {
  const [batches, setBatches] = useState([]);
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const can = useCan();
  const [selectedDate, setSelectedDate] = useState(todayLocal());
  const [holidayTick, setHolidayTick] = useState(0);
  useEffect(() => {
    const bump = () => setHolidayTick((n) => n + 1);
    window.addEventListener(HOLIDAYS_EVENT, bump);
    return () => window.removeEventListener(HOLIDAYS_EVENT, bump);
  }, []);
  const holiday = useMemo(() => holidayOn(selectedDate), [selectedDate, holidayTick]); // eslint-disable-line react-hooks/exhaustive-deps
  // Attendance can only be changed by people allowed to, and never on a holiday
  const markBlocked = () => {
    if (holiday) {
      alert(`${formatDay(selectedDate)} is a holiday (${holiday.name}). Attendance cannot be taken on a holiday.

To change this, open Monthly Register and click the date.`);
      return true;
    }
    if (!can('mark_attendance')) {
      alert('You can see attendance but not change it. Ask the owner for "Take attendance" permission.');
      return true;
    }
    return false;
  };

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;
  const [studentSearch, setStudentSearch] = useState('');
  const [showAbsentees, setShowAbsentees] = useState(false);
  // Search looks through every class, so it keeps its own list of all students and their marks for the date
  const searching = studentSearch.trim() !== '';
  const [everyone, setEveryone] = useState({ students: [], map: {}, date: '' });
  const [everyoneTick, setEveryoneTick] = useState(0);
  useEffect(() => {
    if (!searching || !isSupabaseConfigured || !supabase) return undefined;
    let active = true;
    (async () => {
      const [{ data: all, error: studentsErr }, { data: marks }] = await Promise.all([
        supabase
          .from('students')
          .select('id, admission_no, full_name, roll_no, status, batch_id, parent_students ( id, relationship, is_primary_contact, can_receive_alerts, parents:parent_id ( id, full_name, phone, email, telegram_chat_id, is_verified ) )'),
        supabase.from('attendance').select('*').eq('date', selectedDate),
      ]);
      if (!active) return;
      if (studentsErr) console.warn('Could not search all classes:', studentsErr.message);
      const classOf = new Map((all || []).map((x) => [x.id, x.batch_id]));
      const map = {};
      (marks || []).forEach((m) => {
        if (classOf.get(m.student_id) !== m.batch_id) return; // only the mark in the student's present class
        const old = map[m.student_id];
        if (!old || new Date(m.updated_at || m.created_at || 0) >= new Date(old.updated_at || old.created_at || 0)) map[m.student_id] = m;
      });
      setEveryone({ students: all || [], map, date: selectedDate });
    })();
    return () => { active = false; };
  }, [searching, selectedDate, everyoneTick]);

  // Students in selected batch & Attendance records
  const [students, setStudents] = useState([]);
  const [attendanceMap, setAttendanceMap] = useState({}); // { student_id: record }
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState(null);
  const [toastMessage, setToastMessage] = useState('');
  const lastUserActionTimestampRef = useRef(new Map());

  // Bulk Attendance Notification State
  const [isBulkNotifyModalOpen, setIsBulkNotifyModalOpen] = useState(false);
  const [isDispatchingBatch, setIsDispatchingBatch] = useState(false);
  const [bulkNotifyResults, setBulkNotifyResults] = useState(null);
  const [retryFailedOnly, setRetryFailedOnly] = useState(false);

  // Test Student & Telegram Modal State
  const [isTelegramModalOpen, setIsTelegramModalOpen] = useState(false);
  const [activeTestStudent, setActiveTestStudent] = useState(null);
  const [testChatIdInput, setTestChatIdInput] = useState('');
  const [isLinkingTelegram, setIsLinkingTelegram] = useState(false);
  const [telegramDispatchStatus, setTelegramDispatchStatus] = useState(null);
  const [showManualLinking, setShowManualLinking] = useState(false);

  // View Switcher & Export State
  const [registerMode, setRegisterMode] = useState('daily'); // 'daily' | 'monthly'
  const [isExportingDaily, setIsExportingDaily] = useState(false);
  const [isTeacherConnectModalOpen, setIsTeacherConnectModalOpen] = useState(false);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 4000);
  };

  const handleExportDaily = async () => {
    if (students.length === 0) return;
    setIsExportingDaily(true);
    try {
      await exportDailyRegisterToExcel({
        batch: activeBatch,
        date: selectedDate,
        students,
        attendanceMap,
      });
      showToast('Daily attendance saved as an Excel file.');
    } catch (err) {
      console.error('Daily export error:', err);
      alert('Could not make the Excel file: ' + err.message);
    } finally {
      setIsExportingDaily(false);
    }
  };

  // 1. Fetch available batches (all cohorts from public.batches)
  const fetchBatches = async () => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    try {
      // Query all batches in database without restrictive filters
      const { data, error: err } = await supabase
        .from('batches')
        .select('id, name, code, timing, classroom, is_active')
        .order('name');

      if (err) throw err;

      const batchList = data || [];
      setBatches(batchList);

      if (batchList.length > 0) {
        setSelectedBatchId((prev) => {
          if (prev && batchList.some((b) => b.id === prev)) {
            return prev;
          }
          return batchList[0].id;
        });
      } else {
        setSelectedBatchId('');
        setStudents([]);
        setLoading(false);
      }
    } catch (err) {
      console.error('Error fetching classes for attendance:', err);
      setBatches([]);
      setSelectedBatchId('');
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBatches();
  }, []);

  // 2. Fetch students in the selected batch and existing attendance for the date
  const fetchBatchAttendance = async (isSilent = false) => {
    if (!selectedBatchId) {
      if (!isSilent) setLoading(false);
      return;
    }

    if (!isSupabaseConfigured || !supabase) {
      if (!isSilent) setLoading(false);
      return;
    }

    if (!isSilent) {
      setLoading(true);
    }
    setError(null);

    try {
      // Fetch students in this batch with linked parent details for Telegram routing
      const { data: studentsData, error: studentsErr } = await supabase
        .from('students')
        .select(`
          id,
          admission_no,
          full_name,
          roll_no,
          status,
          parent_students (
            id,
            relationship,
            is_primary_contact,
            can_receive_alerts,
            parents:parent_id (
              id,
              full_name,
              phone,
              email,
              telegram_chat_id,
              is_verified
            )
          )
        `)
        .eq('batch_id', selectedBatchId)
        .order('roll_no', { ascending: true });

      let resolvedStudents = (studentsData && studentsData.length > 0) ? studentsData : [];
      // Ensure sequential numerical ordering by roll_no (1 to 20)
      resolvedStudents.sort((a, b) => Number(a.roll_no || 0) - Number(b.roll_no || 0));

      // Fetch attendance records for this batch and date from Supabase / IndexedDB
      const { data: attendanceData, error: attendanceErr } = await supabase
        .from('attendance')
        .select('*')
        .eq('batch_id', selectedBatchId)
        .eq('date', selectedDate);

      // Map attendance by student_id (keep newest if duplicates exist)
      const map = {};
      (attendanceData || []).forEach((att) => {
        if (!att || !att.student_id) return;
        const existing = map[att.student_id];
        if (!existing) {
          map[att.student_id] = att;
        } else {
          const existingTime = new Date(existing.updated_at || existing.created_at || 0).getTime();
          const attTime = new Date(att.updated_at || att.created_at || 0).getTime();
          if (attTime >= existingTime) {
            map[att.student_id] = att;
          }
        }
      });

      // Also merge from Local Wi-Fi Hub so mobile roll calls appear immediately
      try {
        const hubBase = getHubBaseUrl();
        const currentBatch = batches.find((b) => b.id === selectedBatchId || b.code === selectedBatchId);
        const batchCode = currentBatch?.code || selectedBatchId || '';
        const batchName = currentBatch?.name || '';
        const hubRes = await fetch(
          `${hubBase}/api/local-hub?action=attendance&batch_id=${encodeURIComponent(selectedBatchId)}&batch_code=${encodeURIComponent(batchCode)}&batch_name=${encodeURIComponent(batchName)}&date=${encodeURIComponent(selectedDate)}`
        );
        if (hubRes.ok) {
          const hubData = await hubRes.json();
          if (Array.isArray(hubData.records) && hubData.records.length > 0) {
            hubData.records.forEach((hr) => {
              const hrAdm = String(hr.admission_no || hr.student_id || '').trim().toUpperCase();
              const matchedStudent = resolvedStudents.find((s) => {
                const sAdm = String(s.admission_no || s.id || '').trim().toUpperCase();
                const sId = String(s.id || '').trim().toUpperCase();
                if (hrAdm && (sAdm === hrAdm || sId === hrAdm)) return true;
                if (hr.full_name && s.full_name && s.full_name.trim().toLowerCase() === hr.full_name.trim().toLowerCase()) return true;
                return false;
              });

              if (matchedStudent) {
                // Newest mark wins (the hub stamps every mark with this PC's clock), from PC or phone alike.
                const existingLocal = map[matchedStudent.id];
                if (existingLocal) {
                  const existingLocalTime = new Date(existingLocal.updated_at || 0).getTime();
                  const hrTime = new Date(hr.updated_at || 0).getTime();
                  if (hrTime <= existingLocalTime) {
                    return; // Skip older record from hub
                  }
                }

                map[matchedStudent.id] = {
                  ...(map[matchedStudent.id] || {}),
                  student_id: matchedStudent.id,
                  admission_no: matchedStudent.admission_no,
                  batch_id: selectedBatchId,
                  date: selectedDate,
                  session_name: 'Regular',
                  status: hr.status,
                  time_in: hr.time_in || '11:00',
                  updated_at: hr.updated_at || new Date().toISOString(),
                };
              }
            });
          }
        }
      } catch {}

      setStudents(resolvedStudents);
      setAttendanceMap(map);
      if (onRefreshCounts) onRefreshCounts();
    } catch (err) {
      console.error('Error fetching attendance:', err);
      setStudents([]);
    } finally {
      if (!isSilent) {
        setLoading(false);
      }
    }
  };

  const getHubBaseUrl = useCallback(() => {
    return getActiveHubBaseUrl();
  }, []);

  useEffect(() => {
    if (selectedBatchId) {
      fetchBatchAttendance(false);
    }
  }, [selectedBatchId, selectedDate]);

  // Live real-time reactivity: Refresh attendance register silently when phone attendance is ingested
  const dbMutationTimerRef = useRef(null);
  useEffect(() => {
    const handleDbMutation = (e) => {
      if (
        !e?.detail?.tableName ||
        e?.detail?.tableName === 'attendance' ||
        e?.detail?.tableName === 'students' ||
        e?.detail?.tableName === 'batches'
      ) {
        if (selectedBatchId) {
          if (dbMutationTimerRef.current) clearTimeout(dbMutationTimerRef.current);
          dbMutationTimerRef.current = setTimeout(() => {
            fetchBatchAttendance(true);
            setEveryoneTick((n) => n + 1);
          }, 400);
        }
      }
    };
    window.addEventListener('sms-db-mutation', handleDbMutation);
    return () => {
      if (dbMutationTimerRef.current) clearTimeout(dbMutationTimerRef.current);
      window.removeEventListener('sms-db-mutation', handleDbMutation);
    };
  }, [selectedBatchId, selectedDate]);

  // 2.1. Live Wi-Fi Hub Synchronization from Teacher Mobile App
  useEffect(() => {
    if (!selectedBatchId) return;

    let isMounted = true;
    const currentBatch = batches.find((b) => b.id === selectedBatchId || b.code === selectedBatchId);
    const batchCode = currentBatch?.code || selectedBatchId || '';
    const batchName = currentBatch?.name || '';

    // Periodically poll local hub updates every 1 second for instant PC screen update
    const interval = setInterval(async () => {
      try {
        // Just this batch's marks (action=attendance), not the whole day: small and fast every second.
        const queryParams = new URLSearchParams({
          action: 'attendance',
          date: selectedDate,
          batch_id: selectedBatchId,
          batch_code: batchCode,
          batch_name: batchName,
        });

        const hubBase = getHubBaseUrl();
        const res = await fetch(`${hubBase}/api/local-hub?${queryParams.toString()}`);
        if (res.ok) {
          const data = await res.json();
          const incomingRecords = data?.records || data?.allRecords || [];

          if (Array.isArray(incomingRecords) && incomingRecords.length > 0) {
            if (!isMounted) return;

            setAttendanceMap((prev) => {
              let changed = false;
              const next = { ...prev };
              const toPersist = [];

              incomingRecords.forEach((r) => {
                const targetAdm = String(r.admission_no || r.student_id || '').trim().toUpperCase();

                // Find matching student strictly by admission_no or ID or unique full_name
                const matchedStudent = students.find((s) => {
                  const sAdm = String(s.admission_no || s.id || '').trim().toUpperCase();
                  const sId = String(s.id || '').trim().toUpperCase();
                  if (targetAdm && (sAdm === targetAdm || sId === targetAdm)) return true;
                  if (r.student_id && (sId === String(r.student_id).trim().toUpperCase() || sAdm === String(r.student_id).trim().toUpperCase())) return true;
                  if (r.full_name && s.full_name && s.full_name.trim().toLowerCase() === r.full_name.trim().toLowerCase()) return true;
                  return false;
                });

                if (matchedStudent) {
                  const targetKey = matchedStudent.id;
                  const currentRec = next[targetKey] || (matchedStudent.admission_no ? next[matchedStudent.admission_no] : null);

                  // 2. Unbiased Timestamp Authority: strictly newer record wins regardless of status (Absent, Late, Present)
                  if (currentRec) {
                    const currentUpdated = new Date(currentRec.updated_at || 0).getTime();
                    const incomingUpdated = new Date(r.updated_at || 0).getTime();
                    if (incomingUpdated <= currentUpdated) {
                      return; // Reject older or identical timestamp
                    }
                  }

                  if (!currentRec || currentRec.status !== r.status) {
                    const updatedRec = {
                      ...(currentRec || {}),
                      id: currentRec?.id || r.id,
                      student_id: matchedStudent.id,
                      admission_no: matchedStudent.admission_no,
                      full_name: matchedStudent.full_name || r.full_name || '',
                      roll_no: matchedStudent.roll_no || r.roll_no || null,
                      batch_id: selectedBatchId,
                      date: selectedDate,
                      session_name: 'Regular',
                      status: r.status,
                      time_in: r.time_in || '11:00',
                      updated_at: r.updated_at || new Date().toISOString(),
                    };

                    next[targetKey] = updatedRec;
                    if (matchedStudent.admission_no) {
                      next[matchedStudent.admission_no] = updatedRec;
                    }

                    toPersist.push(updatedRec);
                    changed = true;
                  }
                }
              });

              // Persist synchronized records to PC's local IndexedDB
              if (toPersist.length > 0 && supabase) {
                try {
                  const p = supabase
                    .from('attendance')
                    .upsert(toPersist, { onConflict: 'student_id,batch_id,date,session_name' });
                  if (p && typeof p.then === 'function') {
                    p.then(() => {}, (e) => console.warn('Attendance local upsert error:', e));
                  }
                } catch (err) {
                  console.warn('Attendance local upsert ignored:', err);
                }
              }

              return changed ? next : prev;
            });
          }
        }
      } catch {}
    }, 1000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [selectedBatchId, selectedDate, batches, students, getHubBaseUrl]);

  const activeBatch = batches.find((b) => b.id === selectedBatchId);

  // 3. Mark Single Student Attendance (Upsert in Supabase & Hub)
  const handleMarkStatus = async (studentId, status) => {
    if (markBlocked()) return;
    setSavingId(studentId);
    lastUserActionTimestampRef.current.set(studentId, Date.now());

    const inClass = students.find((s) => s.id === studentId);
    const targetStudent = inClass || everyone.students.find((s) => s.id === studentId);
    const batchId = inClass ? selectedBatchId : targetStudent?.batch_id;
    if (!batchId) {
      alert('This student is not in any class yet. Add them to a class on the Students page first.');
      setSavingId(null);
      return;
    }
    const admissionNo = targetStudent?.admission_no || studentId;
    // Show the mark at once, in the class list and in the search results
    const showMark = (rec) => {
      if (inClass) setAttendanceMap((prev) => ({ ...prev, [studentId]: rec, ...(admissionNo ? { [admissionNo]: rec } : {}) }));
      setEveryone((prev) => ({ ...prev, map: { ...prev.map, [studentId]: rec } }));
    };
    if (admissionNo) {
      lastUserActionTimestampRef.current.set(admissionNo, Date.now());
    }

    // Optimistic UI update
    const previous = inClass ? attendanceMap[studentId] : everyone.map[studentId];
    const nowTime = new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });
    const nowIso = new Date().toISOString();
    const optimistic = {
      ...previous,
      student_id: studentId,
      admission_no: admissionNo,
      full_name: targetStudent?.full_name || previous?.full_name || '',
      roll_no: targetStudent?.roll_no || previous?.roll_no || null,
      batch_id: batchId,
      date: selectedDate,
      session_name: 'Regular',
      status,
      time_in: status === 'Present' || status === 'Late' ? nowTime : null,
      updated_at: nowIso,
    };
    showMark(optimistic);

    try {
      const payload = {
        ...(previous?.id ? { id: previous.id } : {}),
        student_id: studentId,
        admission_no: admissionNo,
        batch_id: batchId,
        date: selectedDate,
        session_name: 'Regular',
        status,
        time_in: status === 'Present' || status === 'Late' ? nowTime : null,
        updated_at: nowIso,
      };

      const { data, error: upsertErr } = await supabase
        .from('attendance')
        .upsert(payload, { onConflict: 'student_id,batch_id,date,session_name' })
        .select()
        .single();

      if (upsertErr) throw upsertErr;

      showMark(data || optimistic);
      if (onRefreshCounts) onRefreshCounts();

      // Broadcast full record to local Wi-Fi hub so mobile app syncs immediately
      try {
        const hubBase = getHubBaseUrl();
        const currentBatch = batches.find((b) => b.id === batchId || b.code === batchId);
        fetch(`${hubBase}/api/local-hub?action=attendance`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            batch_id: batchId,
            batch_code: currentBatch?.code || batchId,
            batch_name: currentBatch?.name || '',
            date: selectedDate,
            records: [{
              student_id: studentId,
              admission_no: admissionNo,
              full_name: targetStudent?.full_name || '',
              roll_no: targetStudent?.roll_no || null,
              status,
              time_in: status === 'Present' || status === 'Late' ? nowTime : null,
              updated_at: nowIso,
            }],
          }),
        }).catch(() => {});
      } catch {}
    } catch (err) {
      console.error('Failed to mark attendance:', err);
      alert('Error updating attendance: ' + err.message);
      // Revert to previous
      showMark(previous);
    } finally {
      setSavingId(null);
    }
  };

  // 4. Mark All Present (Batch Upsert in Supabase)
  const handleMarkAllPresent = async () => {
    if (students.length === 0 || markBlocked()) return;
    setLoading(true);

    const nowTime = new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });

    try {
      const payloads = students.map((s) => ({
        student_id: s.id,
        batch_id: selectedBatchId,
        date: selectedDate,
        session_name: 'Regular',
        status: 'Present',
        time_in: nowTime,
        remarks: 'Bulk attendance marked Present',
      }));

      const { data, error: batchErr } = await supabase
        .from('attendance')
        .upsert(payloads, { onConflict: 'student_id,batch_id,date,session_name' })
        .select();

      if (batchErr) throw batchErr;

      const newMap = {};
      (data || []).forEach((att) => {
        newMap[att.student_id] = att;
      });
      setAttendanceMap((prev) => ({ ...prev, ...newMap }));

      // Broadcast bulk roll call to Local Wi-Fi Hub
      try {
        const hubBase = getHubBaseUrl();
        fetch(`${hubBase}/api/local-hub?action=attendance`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            batch_id: selectedBatchId,
            date: selectedDate,
            records: payloads.map((p) => ({ student_id: p.student_id, status: 'Present' })),
          }),
        }).catch(() => {});
      } catch {}

      showToast(`Marked ${students.length} students as Present!`);
    } catch (err) {
      console.error('Error marking all present:', err);
      alert('Failed to mark all present: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  // 4b. Mark All Absent (Batch Upsert in Supabase)
  const handleMarkAllAbsent = async () => {
    if (students.length === 0 || markBlocked()) return;
    setLoading(true);

    const nowTime = new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });

    try {
      const payloads = students.map((s) => ({
        student_id: s.id,
        admission_no: s.admission_no || s.id,
        roll_no: s.roll_no,
        batch_id: selectedBatchId,
        date: selectedDate,
        session_name: 'Regular',
        status: 'Absent',
        time_in: nowTime,
        remarks: 'Bulk attendance marked Absent',
      }));

      const { data, error: batchErr } = await supabase
        .from('attendance')
        .upsert(payloads, { onConflict: 'student_id,batch_id,date,session_name' })
        .select();

      if (batchErr) throw batchErr;

      const newMap = {};
      (data || []).forEach((att) => {
        newMap[att.student_id] = att;
      });
      setAttendanceMap((prev) => ({ ...prev, ...newMap }));

      // Broadcast bulk roll call to Local Wi-Fi Hub
      try {
        const hubBase = getHubBaseUrl();
        fetch(`${hubBase}/api/local-hub?action=attendance`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            batch_id: selectedBatchId,
            date: selectedDate,
            records: payloads.map((p) => ({ student_id: p.student_id, admission_no: p.admission_no, status: 'Absent' })),
          }),
        }).catch(() => {});
      } catch {}

      showToast(`Marked ${students.length} students as Absent!`);
    } catch (err) {
      console.error('Error marking all absent:', err);
      alert('Failed to mark all absent: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  // 6. Telegram Modal Handlers
  const handleOpenTelegramModal = (student) => {
    setActiveTestStudent(student);
    setTelegramDispatchStatus(null);
    const parent = student.parent_students?.[0]?.parents;
    setTestChatIdInput(parent?.telegram_chat_id || '');
    setIsTelegramModalOpen(true);
  };

  const recordOf = (student) =>
    attendanceMap[student.id] || (student.admission_no ? attendanceMap[student.admission_no] : null) || everyone.map[student.id];
  const classNameOf = (student) => batches.find((b) => b.id === (student.batch_id || selectedBatchId))?.name || '';

  const handleLinkParentTelegram = async (e) => {
    e.preventDefault();
    if (!activeTestStudent) return;
    const parent = activeTestStudent.parent_students?.[0]?.parents;

    if (!parent) {
      alert('No parent is currently linked to this student. Please add or link a parent in Parent Directory first.');
      return;
    }

    if (!testChatIdInput.trim()) {
      alert('Please enter a valid numeric Telegram Chat ID (e.g. from @userinfobot).');
      return;
    }

    setIsLinkingTelegram(true);
    try {
      await linkParentTelegramAccount(parent.id, testChatIdInput.trim());
      showToast(`Parent Telegram Chat ID linked and verified!`);
      await fetchBatchAttendance();
      setEveryoneTick((n) => n + 1);

      // Update active student in modal
      setActiveTestStudent((prev) => {
        if (!prev) return null;
        const updatedPs = (prev.parent_students || []).map((ps) => ({
          ...ps,
          parents: { ...ps.parents, telegram_chat_id: testChatIdInput.trim(), is_verified: true },
        }));
        return { ...prev, parent_students: updatedPs };
      });
    } catch (err) {
      alert('Failed to link Telegram Chat ID: ' + err.message);
    } finally {
      setIsLinkingTelegram(false);
    }
  };

  const handleDispatchTelegramTest = async () => {
    if (!activeTestStudent) return;
    const parent = activeTestStudent.parent_students?.[0]?.parents;
    const record = recordOf(activeTestStudent);
    const currentStatus = record?.status || 'Absent';

    setTelegramDispatchStatus({ sending: true });

    const result = await sendVerifiedAttendanceNotice({
      student: activeTestStudent,
      status: currentStatus,
      date: selectedDate,
      batchName: classNameOf(activeTestStudent),
      parent,
    });

    if (result.success) {
      setTelegramDispatchStatus({
        success: true,
        message: `Official alert successfully sent to verified Chat ID: ${result.chatId}!`,
      });

      // Update record in public.attendance
      if (record?.id) {
        await supabase
          .from('attendance')
          .update({ telegram_notified: true, telegram_notified_at: new Date().toISOString() })
          .eq('id', record.id);

        setAttendanceMap((prev) => ({
          ...prev,
          [activeTestStudent.id]: {
            ...prev[activeTestStudent.id],
            telegram_notified: true,
            telegram_notified_at: new Date().toISOString(),
          },
        }));
      }
    } else {
      setTelegramDispatchStatus({
        success: false,
        error: result.error,
        requiresLinking: result.requiresLinking,
        deepLink: result.deepLink,
      });
    }
  };

  // Eligible Linked Guardians in current batch
  const eligibleLinkedCount = useMemo(() => {
    return students.filter((s) => {
      const parent = s.parent_students?.[0]?.parents;
      return parent?.is_verified && Boolean(parent?.telegram_chat_id);
    }).length;
  }, [students]);

  // Bulk Attendance Notification Dispatcher (Server-Side Resolution)
  const handleSendAttendanceNotifications = async (isRetry = false) => {
    if (!selectedBatchId || !selectedDate) {
      alert('Please choose a class and a date.');
      return;
    }

    setIsDispatchingBatch(true);
    try {
      const result = await sendBatchAttendanceNotifications({
        batchId: selectedBatchId,
        date: selectedDate,
        retryFailedOnly: isRetry || retryFailedOnly,
        forceAll: false,
      });

      if (result.success) {
        setBulkNotifyResults({
          ok: true,
          summary: result.summary,
          details: result.details || [],
          batchName: result.batchName || activeBatch?.name,
          date: result.date || selectedDate,
        });

        showToast(
          `Alerts processed: ${result.summary.sent} sent, ${result.summary.alreadyNotified} already notified, ${result.summary.failed} failed.`
        );

        // Re-fetch attendance records so UI reflects latest telegram_notified flags
        await fetchBatchAttendance();
        if (onRefreshCounts) onRefreshCounts();
      } else {
        setBulkNotifyResults({
          ok: false,
          error: result.error || 'Server rejected attendance alert send.',
          summary: result.summary,
        });
      }
    } catch (err) {
      console.error('Class notify error:', err);
      setBulkNotifyResults({
        ok: false,
        error: err.message || 'Network error executing notification dispatcher.',
      });
    } finally {
      setIsDispatchingBatch(false);
    }
  };

  // Live Metric Counts (reconciles by both student.id and student.admission_no)
  const getRecordForStudent = (s) => attendanceMap[s.id] || (s.admission_no ? attendanceMap[s.admission_no] : null);
  const totalCount = students.length;
  const presentCount = students.filter((s) => getRecordForStudent(s)?.status === 'Present').length;
  const absentCount = students.filter((s) => getRecordForStudent(s)?.status === 'Absent').length;
  const lateCount = students.filter((s) => getRecordForStudent(s)?.status === 'Late').length;
  const excusedCount = students.filter((s) => getRecordForStudent(s)?.status === 'Excused').length;
  const markedCount = presentCount + absentCount + lateCount + excusedCount;
  const attendanceRate = totalCount > 0 ? Math.round(((presentCount + lateCount) / totalCount) * 100) : 0;

  // 20-Row Pagination Calculation
  // Without a search: the chosen class. With a search: matching students of every class (applied before paging).
  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    const className = (x) => batches.find((b) => b.id === x.batch_id)?.name || '';
    return everyone.students
      .filter((x) => [x.full_name, x.roll_no, x.admission_no].some((v) => String(v ?? '').toLowerCase().includes(q)))
      .sort((x, y) => className(x).localeCompare(className(y), undefined, { numeric: true }) || Number(x.roll_no || 0) - Number(y.roll_no || 0));
  }, [students, studentSearch, everyone.students, batches]);
  const tableLoading = searching ? everyone.date !== selectedDate : loading;
  const totalPages = Math.ceil(filteredStudents.length / pageSize) || 1;
  const paginatedStudents = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredStudents.slice(start, start + pageSize);
  }, [filteredStudents, currentPage, pageSize]);

  return (
    <div>
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {registerMode === 'monthly' ? 'Monthly Register' : 'Attendance'}
          </h1>
          <p className="page-description">
            {registerMode === 'monthly'
              ? 'Whole month of one class: print it, save as PDF or download as Excel'
              : 'Choose a class and a date, then mark each student'}
          </p>
        </div>

        <div className="page-actions" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {registerMode === 'daily' && (
            <>
              <Button
                variant="primary"
                size="sm"
                icon={Send}
                onClick={() => {
                  setBulkNotifyResults(null);
                  setIsBulkNotifyModalOpen(true);
                }}
                disabled={loading || students.length === 0}
              >
                Send Notifications
              </Button>

              {can('send_notifications') && (
                <Button variant="outline" size="sm" onClick={() => setShowAbsentees(true)}>
                  Message absentees
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                icon={Smartphone}
                onClick={() => setIsTeacherConnectModalOpen(true)}
                title="Connect Teacher Android App via Local Wi-Fi"
                style={{ borderColor: 'var(--gold-border, #c5a880)', color: 'var(--gold-dark, #c5a880)', backgroundColor: 'rgba(197, 168, 128, 0.1)' }}
              >
                Connect Teacher Phones
              </Button>

              {can('mark_attendance') && !holiday && !searching && <>
              <Button
                variant="outline"
                size="sm"
                icon={CheckSquare}
                onClick={handleMarkAllPresent}
                disabled={loading || students.length === 0}
              >
                Mark All Present
              </Button>

              <Button
                variant="outline"
                size="sm"
                icon={XCircle}
                onClick={handleMarkAllAbsent}
                disabled={loading || students.length === 0}
                style={{ borderColor: 'var(--status-absent-border, #fecdd3)', color: 'var(--status-absent, #ef4444)' }}
              >
                Mark All Absent
              </Button>
              </>}

              {can('export_data') && <Button
                variant="outline"
                size="sm"
                icon={Download}
                onClick={handleExportDaily}
                disabled={loading || isExportingDaily || students.length === 0}
              >
                {isExportingDaily ? 'Exporting...' : 'Download Excel'}
              </Button>}

              <Button
                variant="outline"
                size="sm"
                icon={RefreshCw}
                onClick={fetchBatchAttendance}
                disabled={loading}
              >
                {loading ? 'Refreshing...' : 'Refresh'}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* View Switcher: Daily Roll Call vs. Monthly Register & Analytics */}
      <div
        style={{
          display: 'flex',
          gap: '8px',
          borderBottom: '1px solid var(--border-subtle)',
          marginBottom: '20px',
        }}
      >
        <button
          type="button"
          onClick={() => setRegisterMode('daily')}
          style={{
            padding: '10px 18px',
            fontSize: '13px',
            fontWeight: 600,
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            borderBottom: registerMode === 'daily' ? '2px solid var(--navy-900)' : '2px solid transparent',
            color: registerMode === 'daily' ? 'var(--navy-950)' : 'var(--text-muted)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            transition: 'all 0.15s ease',
          }}
        >
          <CalendarCheck size={16} color={registerMode === 'daily' ? 'var(--navy-900)' : 'var(--text-muted)'} />
          <span>Daily Attendance</span>
        </button>

        <button
          type="button"
          onClick={() => setRegisterMode('monthly')}
          style={{
            padding: '10px 18px',
            fontSize: '13px',
            fontWeight: 600,
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            borderBottom: registerMode === 'monthly' ? '2px solid var(--navy-900)' : '2px solid transparent',
            color: registerMode === 'monthly' ? 'var(--navy-950)' : 'var(--text-muted)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            transition: 'all 0.15s ease',
          }}
        >
          <FileSpreadsheet size={16} color={registerMode === 'monthly' ? 'var(--gold-dark)' : 'var(--text-muted)'} />
          <span>Monthly Register</span>
          <span
            style={{
              fontSize: '10px',
              padding: '1px 6px',
              borderRadius: '10px',
              backgroundColor: 'var(--gold-subtle-bg)',
              color: 'var(--gold-dark)',
              fontWeight: 700,
            }}
          >
            PDF
          </span>
        </button>
      </div>

      {registerMode === 'monthly' ? (
        <MonthlyAttendanceRegister
          batches={batches}
          selectedBatchId={selectedBatchId}
          onSelectBatch={setSelectedBatchId}
          onRefreshCounts={onRefreshCounts}
        />
      ) : (
        <>

      {/* Toast Notification */}
      {toastMessage && (
        <div
          style={{
            marginBottom: '16px',
            padding: '10px 16px',
            backgroundColor: 'var(--status-present-bg)',
            border: '1px solid var(--status-present-border)',
            borderRadius: '6px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            color: 'var(--status-present)',
            fontSize: '13px',
            fontWeight: 500,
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

      {/* Filter Toolbar: Date & Batch Selection */}
      <div
        className="erp-card"
        style={{
          padding: '16px',
          marginBottom: '20px',
          display: 'flex',
          gap: '16px',
          alignItems: 'center',
          flexWrap: 'wrap',
          backgroundColor: '#ffffff',
        }}
      >
        <div style={{ flex: '1 1 180px', minWidth: '160px' }}>
          <label className="form-label" style={{ marginBottom: '4px' }}>
            Date
          </label>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              setSelectedDate(e.target.value);
              setCurrentPage(1);
            }}
            className="form-input"
          />
        </div>

        <div style={{ flex: '2 1 240px', minWidth: '200px' }}>
          <label className="form-label" style={{ marginBottom: '4px' }}>
            Class
          </label>
          <select
            value={selectedBatchId}
            onChange={(e) => {
              setSelectedBatchId(e.target.value);
              setStudentSearch('');
              setCurrentPage(1);
            }}
            className="form-select"
          >
            {batches.length === 0 ? (
              <option value="">No classes created yet</option>
            ) : (
              batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}{b.code ? ` (${b.code})` : ''}{b.timing ? ` • ${b.timing}` : ''}
                </option>
              ))
            )}
          </select>
        </div>

        <div style={{ flex: '2 1 260px', minWidth: '220px' }}>
          <label className="form-label" style={{ marginBottom: '4px' }} htmlFor="attendance-search">
            Find a student (all classes)
          </label>
          <div className="search-field in-form">
            <Search size={16} />
            <input
              id="attendance-search"
              type="search"
              placeholder="Name, roll no or admission no"
              value={studentSearch}
              onChange={(e) => { setStudentSearch(e.target.value); setCurrentPage(1); }}
            />
          </div>
        </div>

        {activeBatch && !searching && (
          <div
            style={{
              padding: '8px 14px',
              backgroundColor: 'var(--bg-subtle)',
              borderRadius: '4px',
              border: '1px solid var(--border-subtle)',
              fontSize: '12px',
              alignSelf: 'flex-end',
              marginBottom: '2px',
            }}
          >
            <span style={{ color: 'var(--text-muted)' }}>Room: </span>
            <strong>{activeBatch.classroom || '—'}</strong>
          </div>
        )}
      </div>

      {holiday && (
        <div className="reg-banner reg-banner-info" style={{ marginBottom: '20px', fontSize: '14px' }}>
          <strong>{formatDay(selectedDate)} is a holiday: {holiday.name}.</strong> Attendance cannot be taken on this day.
        </div>
      )}
      {!holiday && !can('mark_attendance') && (
        <div className="reg-banner reg-banner-info" style={{ marginBottom: '20px' }}>
          You can see attendance but not change it.
        </div>
      )}

      {/* Real-time Roll Call Counter Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
          gap: '12px',
          marginBottom: '20px',
        }}
      >
        <div
          style={{
            backgroundColor: '#ffffff',
            padding: '12px',
            borderRadius: '6px',
            border: '1px solid var(--border-subtle)',
            borderLeft: '3px solid var(--navy-900)',
          }}
        >
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Enrolled
          </div>
          <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--navy-950)' }}>
            {totalCount} Students
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#ffffff',
            padding: '12px',
            borderRadius: '6px',
            border: '1px solid var(--border-subtle)',
            borderLeft: '3px solid var(--status-present)',
          }}
        >
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Present
          </div>
          <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--status-present)' }}>
            {presentCount}
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#ffffff',
            padding: '12px',
            borderRadius: '6px',
            border: '1px solid var(--border-subtle)',
            borderLeft: '3px solid var(--status-absent)',
          }}
        >
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Absent
          </div>
          <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--status-absent)' }}>
            {absentCount}
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#ffffff',
            padding: '12px',
            borderRadius: '6px',
            border: '1px solid var(--border-subtle)',
            borderLeft: '3px solid var(--status-late)',
          }}
        >
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Late
          </div>
          <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--status-late)' }}>
            {lateCount}
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#ffffff',
            padding: '12px',
            borderRadius: '6px',
            border: '1px solid var(--border-subtle)',
            borderLeft: '3px solid var(--status-excused)',
          }}
        >
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Excused
          </div>
          <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--status-excused)' }}>
            {excusedCount}
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#ffffff',
            padding: '12px',
            borderRadius: '6px',
            border: '1px solid var(--border-subtle)',
            borderLeft: '3px solid var(--gold-primary)',
          }}
        >
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Attendance Rate
          </div>
          <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--gold-dark)' }}>
            {attendanceRate}%
          </div>
        </div>
      </div>

      {searching && !tableLoading && (
        <div className="reg-banner reg-banner-info" style={{ marginBottom: '14px', justifyContent: 'space-between' }}>
          <span>
            Showing <strong>{filteredStudents.length}</strong> student{filteredStudents.length === 1 ? '' : 's'} from all classes. The counts above are only for {activeBatch?.name || 'the chosen class'}.
          </span>
          <button type="button" className="btn btn-outline" style={{ padding: '4px 12px', fontSize: '12px' }} onClick={() => { setStudentSearch(''); setCurrentPage(1); }}>
            Clear search
          </button>
        </div>
      )}

      {/* Attendance Register Table */}
      <div className="table-container">
        <div className="erp-table-scroll">
          <table className="erp-table">
            <thead>
              <tr>
                <th style={{ width: '40px' }}>#</th>
                <th>Admission No</th>
                <th>Student Name</th>
                <th>Roll No</th>
                <th>Current Status</th>
                <th style={{ textAlign: 'center' }}>Mark Status</th>
                <th>Time In</th>
                <th>Remarks</th>
              </tr>
            </thead>
            <tbody>
              {tableLoading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    <RefreshCw size={22} className="animate-spin" style={{ marginBottom: '8px' }} />
                    <div>Loading student register for {selectedDate}...</div>
                  </td>
                </tr>
              ) : !searching && students.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--text-muted)' }}>
                    <Users size={32} color="var(--gold-dark)" style={{ marginBottom: '10px' }} />
                    <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--navy-950)' }}>
                      No Students Enrolled in this Class
                    </div>
                    <div style={{ fontSize: '12px', marginTop: '4px', maxWidth: '420px', margin: '4px auto 0' }}>
                      {batches.length === 0
                        ? 'Create classes and enroll students to start tracking attendance.'
                        : 'Go to Students Directory to assign students to this class, or select a different class above.'}
                    </div>
                  </td>
                </tr>
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    No student in any class matches “{studentSearch}”.
                  </td>
                </tr>
              ) : (
                paginatedStudents.map((student, index) => {
                  const record = searching
                    ? everyone.map[student.id]
                    : attendanceMap[student.id] || (student.admission_no ? attendanceMap[student.admission_no] : null);
                  const currentStatus = record?.status || 'Unmarked';
                  const isRowSaving = savingId === student.id;
                  const rowNumber = (currentPage - 1) * pageSize + index + 1;

                  return (
                    <tr key={student.id}>
                      <td style={{ color: 'var(--text-muted)', fontSize: '11px' }}>{rowNumber}</td>
                      <td>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 600 }}>
                          {student.admission_no}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <strong style={{ color: 'var(--navy-950)' }}>{student.full_name}</strong>
                        </div>
                        {searching && (
                          <div style={{ fontSize: '11px', color: 'var(--gold-dark)', fontWeight: 600 }}>{classNameOf(student) || 'No class'}</div>
                        )}
                      </td>
                      <td style={{ fontSize: '12px', fontFamily: 'var(--font-mono)' }}>
                        {student.roll_no || '—'}
                      </td>
                      <td>
                        {record ? (
                          <Badge status={record.status} />
                        ) : (
                          <span
                            style={{
                              fontSize: '11px',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              backgroundColor: '#f1f5f9',
                              color: '#64748b',
                            }}
                          >
                            Unmarked
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        {/* Interactive 4-Way Status Selector */}
                        <div
                          style={{
                            display: 'inline-flex',
                            borderRadius: '4px',
                            border: '1px solid var(--border-subtle)',
                            overflow: 'hidden',
                            opacity: isRowSaving ? 0.6 : 1,
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => handleMarkStatus(student.id, 'Present')}
                            disabled={isRowSaving}
                            style={{
                              padding: '4px 10px',
                              fontSize: '11px',
                              fontWeight: 600,
                              border: 'none',
                              cursor: 'pointer',
                              backgroundColor:
                                currentStatus === 'Present' ? 'var(--status-present)' : 'transparent',
                              color: currentStatus === 'Present' ? '#ffffff' : 'var(--text-secondary)',
                            }}
                          >
                            Present
                          </button>

                          <button
                            type="button"
                            onClick={() => handleMarkStatus(student.id, 'Absent')}
                            disabled={isRowSaving}
                            style={{
                              padding: '4px 10px',
                              fontSize: '11px',
                              fontWeight: 600,
                              border: 'none',
                              borderLeft: '1px solid var(--border-subtle)',
                              cursor: 'pointer',
                              backgroundColor:
                                currentStatus === 'Absent' ? 'var(--status-absent)' : 'transparent',
                              color: currentStatus === 'Absent' ? '#ffffff' : 'var(--text-secondary)',
                            }}
                          >
                            Absent
                          </button>

                          <button
                            type="button"
                            onClick={() => handleMarkStatus(student.id, 'Late')}
                            disabled={isRowSaving}
                            style={{
                              padding: '4px 10px',
                              fontSize: '11px',
                              fontWeight: 600,
                              border: 'none',
                              borderLeft: '1px solid var(--border-subtle)',
                              cursor: 'pointer',
                              backgroundColor:
                                currentStatus === 'Late' ? 'var(--status-late)' : 'transparent',
                              color: currentStatus === 'Late' ? '#ffffff' : 'var(--text-secondary)',
                            }}
                          >
                            Late
                          </button>

                          <button
                            type="button"
                            onClick={() => handleMarkStatus(student.id, 'Excused')}
                            disabled={isRowSaving}
                            style={{
                              padding: '4px 10px',
                              fontSize: '11px',
                              fontWeight: 600,
                              border: 'none',
                              borderLeft: '1px solid var(--border-subtle)',
                              cursor: 'pointer',
                              backgroundColor:
                                currentStatus === 'Excused' ? 'var(--status-excused)' : 'transparent',
                              color: currentStatus === 'Excused' ? '#ffffff' : 'var(--text-secondary)',
                            }}
                          >
                            Excused
                          </button>
                        </div>
                      </td>
                      <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {record?.time_in || '—'}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'flex-start', flexWrap: 'wrap' }}>
                          {record?.telegram_notified ? (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '11px',
                                color: 'var(--status-present)',
                                fontWeight: 600,
                              }}
                              title={`Sent at ${record.telegram_notified_at || 'today'}`}
                            >
                              <CheckCircle2 size={13} /> Telegram Sent
                            </span>
                          ) : record?.telegram_delivery_status === 'failed' || record?.telegram_error ? (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '11px',
                                color: 'var(--status-absent)',
                                fontWeight: 600,
                              }}
                              title={record.telegram_error || 'Delivery failed'}
                            >
                              <AlertCircle size={13} /> Alert Failed
                            </span>
                          ) : student.parent_students?.[0]?.parents?.is_verified && student.parent_students?.[0]?.parents?.telegram_chat_id ? (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '11px',
                                color: '#0369a1',
                                fontWeight: 500,
                              }}
                              title="Parent linked & ready to receive alert"
                            >
                              Parent Linked
                            </span>
                          ) : (
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              Unlinked
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => handleOpenTelegramModal(student)}
                            className="btn btn-outline"
                            style={{
                              padding: '3px 8px',
                              fontSize: '11px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                            title="Open Telegram Parent Alert & Deep Link Manager"
                          >
                            <MessageCircle size={12} color="var(--gold-dark)" />
                            Alert
                          </button>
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
          totalItems={filteredStudents.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
        />
      </div>

      {/* Telegram Parent Alert & Deep Link Verification Modal */}
      {isTelegramModalOpen && activeTestStudent && (
        <Modal
          isOpen={isTelegramModalOpen}
          onClose={() => setIsTelegramModalOpen(false)}
          title={`Telegram Parent Alert & Linking — ${activeTestStudent.full_name}`}
          subtitle={`Student Admission No: ${activeTestStudent.admission_no} • Official Deep Link Integration`}
          size="md"
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', width: '100%', gap: '8px' }}>
              <Button variant="outline" size="sm" onClick={() => setIsTelegramModalOpen(false)}>
                Close
              </Button>
            </div>
          }
        >
          {(() => {
            const parent = activeTestStudent.parent_students?.[0]?.parents;
            const record = recordOf(activeTestStudent);
            const currentStatus = record?.status || 'Unmarked';
            const deepLinkInfo = parent ? getParentTelegramDeepLink(parent.linking_token || parent.id) : '';

            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Ward and Guardian Overview */}
                <div
                  style={{
                    padding: '12px 14px',
                    backgroundColor: 'var(--bg-subtle)',
                    borderRadius: '6px',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '12px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Student:</span>
                    <strong>{activeTestStudent.full_name} ({activeTestStudent.admission_no})</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Linked Parent:</span>
                    <strong>{parent?.full_name || 'No parent linked'} {parent?.relationship ? `(${parent.relationship})` : ''}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Current Attendance Status:</span>
                    <Badge status={currentStatus}>{currentStatus}</Badge>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Telegram Status:</span>
                    {parent?.is_verified && parent?.telegram_chat_id ? (
                      <span style={{ color: 'var(--status-present)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <CheckCircle2 size={13} /> Verified (Chat ID: {parent.telegram_chat_id})
                      </span>
                    ) : (
                      <span style={{ color: 'var(--status-absent)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <AlertCircle size={13} /> Not Linked / Unverified
                      </span>
                    )}
                  </div>
                </div>

                {/* Clean Connected View vs Streamlined Invitation */}
                {parent?.is_verified && parent?.telegram_chat_id ? (
                  /* STATE A: GUARDIAN ALREADY VERIFIED & CONNECTED */
                  <div
                    style={{
                      padding: '18px',
                      backgroundColor: 'var(--status-present-bg)',
                      border: '1px solid var(--status-present-border)',
                      borderRadius: '8px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <CheckCircle2 size={20} color="var(--status-present)" />
                      <div>
                        <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--status-present)' }}>
                          Parent Connected &amp; Ready
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                          <strong>{parent.full_name}</strong> is verified to receive live attendance notifications.
                        </div>
                      </div>
                    </div>

                    <div style={{ marginTop: '6px' }}>
                      <Button
                        variant="primary"
                        size="md"
                        icon={Send}
                        disabled={telegramDispatchStatus?.sending}
                        onClick={handleDispatchTelegramTest}
                        style={{ width: '100%', justifyContent: 'center', padding: '10px 16px', fontSize: '13px' }}
                      >
                        {telegramDispatchStatus?.sending ? 'Sending Alert...' : `Send Attendance Alert (${currentStatus})`}
                      </Button>
                    </div>

                    {/* Subtle toggle for account reassignment */}
                    <div style={{ textAlign: 'center', marginTop: '4px' }}>
                      <button
                        type="button"
                        onClick={() => setShowManualLinking(!showManualLinking)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--text-muted)',
                          fontSize: '11px',
                          cursor: 'pointer',
                          textDecoration: 'underline',
                          padding: '4px',
                        }}
                      >
                        {showManualLinking ? 'Hide Reconnect Options ▲' : 'Change or reconnect linked account ▼'}
                      </button>
                    </div>

                    {/* Collapsible Reconnect / Update Form */}
                    {showManualLinking && (
                      <div
                        style={{
                          marginTop: '8px',
                          padding: '12px',
                          backgroundColor: '#ffffff',
                          borderRadius: '6px',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                          Update guardian's Telegram numeric Chat ID (Chat ID: {parent.telegram_chat_id})
                        </div>
                        <form onSubmit={handleLinkParentTelegram} style={{ display: 'flex', gap: '8px' }}>
                          <input
                            type="text"
                            placeholder="e.g. 5647526932"
                            value={testChatIdInput}
                            onChange={(e) => setTestChatIdInput(e.target.value)}
                            className="form-input"
                            style={{ flex: 1, fontSize: '12px' }}
                            required
                          />
                          <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            disabled={isLinkingTelegram}
                          >
                            {isLinkingTelegram ? 'Updating...' : 'Update'}
                          </Button>
                        </form>
                      </div>
                    )}
                  </div>
                ) : (
                  /* STATE B: GUARDIAN NOT YET LINKED */
                  <div
                    style={{
                      padding: '18px',
                      backgroundColor: '#ffffff',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '8px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '14px',
                    }}
                  >
                    <div>
                      <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: 'var(--navy-950)' }}>
                        Connect Parent to Telegram Alerts
                      </h4>
                      <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                        Send an invitation to {parent?.full_name || 'the parent'}. Once opened, their account connects automatically.
                      </p>
                    </div>

                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      {(() => {
                        const waUrl = getWhatsAppShareUrl(parent, activeTestStudent.full_name, deepLinkInfo);
                        return (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-sm"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              backgroundColor: '#16a34a',
                              borderColor: '#16a34a',
                              color: '#ffffff',
                              fontWeight: 600,
                              padding: '8px 14px',
                              borderRadius: '6px',
                              textDecoration: 'none',
                            }}
                          >
                            <Share2 size={14} />
                            <span>Invite via WhatsApp</span>
                          </a>
                        );
                      })()}

                      <Button
                        variant="outline"
                        size="sm"
                        icon={Copy}
                        onClick={() => {
                          if (deepLinkInfo) {
                            navigator.clipboard.writeText(deepLinkInfo);
                            showToast('Telegram invite link copied to clipboard!');
                          }
                        }}
                        disabled={!deepLinkInfo}
                      >
                        Copy Link
                      </Button>
                    </div>

                    {/* Collapsible Manual Setup */}
                    <div style={{ marginTop: '4px' }}>
                      <button
                        type="button"
                        onClick={() => setShowManualLinking(!showManualLinking)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--text-muted)',
                          fontSize: '11px',
                          cursor: 'pointer',
                          textDecoration: 'underline',
                          padding: 0,
                        }}
                      >
                        {showManualLinking ? 'Hide Manual Setup ▲' : 'Manual Setup (Enter Chat ID) ▼'}
                      </button>

                      {showManualLinking && (
                        <div
                          style={{
                            marginTop: '10px',
                            padding: '12px',
                            backgroundColor: '#f8fafc',
                            borderRadius: '6px',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          <form onSubmit={handleLinkParentTelegram} style={{ display: 'flex', gap: '8px' }}>
                            <input
                              type="text"
                              placeholder="e.g. 5647526932"
                              value={testChatIdInput}
                              onChange={(e) => setTestChatIdInput(e.target.value)}
                              className="form-input"
                              style={{ flex: 1, fontSize: '12px' }}
                              required
                            />
                            <Button
                              type="submit"
                              variant="primary"
                              size="sm"
                              icon={CheckCircle2}
                              disabled={isLinkingTelegram || !parent}
                            >
                              {isLinkingTelegram ? 'Linking...' : 'Verify & Link'}
                            </Button>
                          </form>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                  {telegramDispatchStatus && (
                    <div
                      style={{
                        marginTop: '10px',
                        padding: '8px 12px',
                        borderRadius: '4px',
                        fontSize: '11px',
                        backgroundColor: telegramDispatchStatus.success ? '#ffffff' : 'var(--status-absent-bg)',
                        color: telegramDispatchStatus.success ? 'var(--status-present)' : 'var(--status-absent)',
                        border: telegramDispatchStatus.success ? '1px solid var(--status-present-border)' : '1px solid var(--status-absent-border)',
                      }}
                    >
                      {telegramDispatchStatus.success ? (
                        <div>
                          <strong>Sent:</strong> {telegramDispatchStatus.message}
                        </div>
                      ) : (
                        <div>
                          <strong>Send Guard:</strong> {telegramDispatchStatus.error}
                        </div>
                      )}
                    </div>
                  )}
                </div>
            );
          })()}
        </Modal>
      )}

      {/* SEND BATCH ATTENDANCE NOTIFICATIONS MODAL */}
      {isBulkNotifyModalOpen && (
        <Modal
          isOpen={isBulkNotifyModalOpen}
          onClose={() => setIsBulkNotifyModalOpen(false)}
          title="Send Class Attendance Notifications"
          subtitle={`Academic Class: ${activeBatch?.name || 'Selected Cohort'} • Date: ${selectedDate}`}
          size="lg"
          footer={
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {bulkNotifyResults ? (
                  <span>Verified Telegram Bot API delivery records</span>
                ) : (
                  <span>Strict privacy: Parents receive only their own child's attendance status</span>
                )}
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsBulkNotifyModalOpen(false)}
                >
                  Close
                </Button>
                {!bulkNotifyResults ? (
                  <Button
                    variant="primary"
                    size="sm"
                    icon={Send}
                    onClick={() => handleSendAttendanceNotifications(false)}
                    disabled={isDispatchingBatch || markedCount === 0}
                  >
                    {isDispatchingBatch ? 'Sending Notices...' : 'Send Parent Notices'}
                  </Button>
                ) : bulkNotifyResults.summary?.failed > 0 ? (
                  <Button
                    variant="primary"
                    size="sm"
                    icon={RefreshCw}
                    onClick={() => handleSendAttendanceNotifications(true)}
                    disabled={isDispatchingBatch}
                  >
                    {isDispatchingBatch ? 'Retrying Failed...' : `Retry ${bulkNotifyResults.summary.failed} Failed`}
                  </Button>
                ) : (
                  <Button
                    variant="gold"
                    size="sm"
                    icon={RefreshCw}
                    onClick={() => handleSendAttendanceNotifications(false)}
                    disabled={isDispatchingBatch}
                  >
                    Re-dispatch Class
                  </Button>
                )}
              </div>
            </div>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Step 1: Pre-dispatch Confirmation & Eligibility Overview */}
            {!bulkNotifyResults && (
              <>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                    gap: '10px',
                  }}
                >
                  <div style={{ padding: '10px', backgroundColor: '#f8fafc', borderRadius: '6px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Total Enrolled</div>
                    <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--navy-950)' }}>{totalCount}</div>
                  </div>
                  <div style={{ padding: '10px', backgroundColor: 'var(--status-present-bg)', borderRadius: '6px', border: '1px solid var(--status-present-border)', textAlign: 'center' }}>
                    <div style={{ fontSize: '11px', color: 'var(--status-present)' }}>Present / Late</div>
                    <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--status-present)' }}>{presentCount + lateCount}</div>
                  </div>
                  <div style={{ padding: '10px', backgroundColor: 'var(--status-absent-bg)', borderRadius: '6px', border: '1px solid var(--status-absent-border)', textAlign: 'center' }}>
                    <div style={{ fontSize: '11px', color: 'var(--status-absent)' }}>Absent</div>
                    <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--status-absent)' }}>{absentCount}</div>
                  </div>
                  <div style={{ padding: '10px', backgroundColor: '#e0f2fe', borderRadius: '6px', border: '1px solid #bae6fd', textAlign: 'center' }}>
                    <div style={{ fontSize: '11px', color: '#0369a1' }}>Linked Parents</div>
                    <div style={{ fontSize: '18px', fontWeight: 700, color: '#0369a1' }}>{eligibleLinkedCount}</div>
                  </div>
                </div>

                {markedCount === 0 && (
                  <div
                    style={{
                      padding: '12px 14px',
                      backgroundColor: 'var(--status-absent-bg)',
                      border: '1px solid var(--status-absent-border)',
                      borderRadius: '6px',
                      color: 'var(--status-absent)',
                      fontSize: '12px',
                    }}
                  >
                    <strong>Notice:</strong> Roll call has not been marked yet for {selectedDate}. Please mark students Present or Absent before sending notifications.
                  </div>
                )}

                {/* Privacy & Anti-Duplicate Guarantees */}
                <div
                  style={{
                    padding: '14px',
                    border: '1px solid var(--gold-border)',
                    borderRadius: '6px',
                    backgroundColor: 'var(--gold-subtle-bg)',
                    fontSize: '12px',
                  }}
                >
                  <div style={{ fontWeight: 700, color: 'var(--navy-950)', marginBottom: '6px' }}>
                    Automated Telegram Parent Notice Rules:
                  </div>
                  <ul style={{ margin: '0 0 0 16px', padding: 0, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                    <li>
                      <strong>Zero Privacy Leaks:</strong> Each message goes only to the parents linked to that student. Parents receive strictly their child's individual attendance record.
                    </li>
                    <li>
                      <strong>Duplicate Suppression:</strong> Students already notified for date <code>{selectedDate}</code> are skipped automatically to avoid repeated spam.
                    </li>
                    <li>
                      <strong>Verified Deliveries Only:</strong> A message is marked as sent only after Telegram confirms the delivery.
                    </li>
                  </ul>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input
                    type="checkbox"
                    id="retryFailedOnlyCheckbox"
                    checked={retryFailedOnly}
                    onChange={(e) => setRetryFailedOnly(e.target.checked)}
                    style={{ cursor: 'pointer' }}
                  />
                  <label htmlFor="retryFailedOnlyCheckbox" style={{ fontSize: '12px', cursor: 'pointer', color: 'var(--navy-900)', fontWeight: 500 }}>
                    Only retry failed notices (skip all newly marked or pending students)
                  </label>
                </div>
              </>
            )}

            {/* Step 2: Post-dispatch Results View */}
            {bulkNotifyResults && (
              <div>
                {bulkNotifyResults.ok ? (
                  <>
                    {/* Live Metric Counters */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
                        gap: '8px',
                        marginBottom: '14px',
                      }}
                    >
                      <div style={{ padding: '8px', backgroundColor: '#f1f5f9', borderRadius: '4px', textAlign: 'center' }}>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Attendance</div>
                        <div style={{ fontSize: '16px', fontWeight: 700 }}>{bulkNotifyResults.summary.totalMarked}</div>
                      </div>
                      <div style={{ padding: '8px', backgroundColor: '#e0f2fe', borderRadius: '4px', textAlign: 'center', border: '1px solid #bae6fd' }}>
                        <div style={{ fontSize: '11px', color: '#0369a1' }}>Eligible</div>
                        <div style={{ fontSize: '16px', fontWeight: 700, color: '#0369a1' }}>{bulkNotifyResults.summary.eligibleLinked}</div>
                      </div>
                      <div style={{ padding: '8px', backgroundColor: 'var(--status-present-bg)', borderRadius: '4px', textAlign: 'center', border: '1px solid var(--status-present-border)' }}>
                        <div style={{ fontSize: '11px', color: 'var(--status-present)' }}>Sent</div>
                        <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--status-present)' }}>{bulkNotifyResults.summary.sent}</div>
                      </div>
                      <div style={{ padding: '8px', backgroundColor: '#fef3c7', borderRadius: '4px', textAlign: 'center', border: '1px solid #fde68a' }}>
                        <div style={{ fontSize: '11px', color: '#92400e' }}>Prev. Sent</div>
                        <div style={{ fontSize: '16px', fontWeight: 700, color: '#92400e' }}>{bulkNotifyResults.summary.alreadyNotified}</div>
                      </div>
                      <div style={{ padding: '8px', backgroundColor: '#f8fafc', borderRadius: '4px', textAlign: 'center', border: '1px solid var(--border-subtle)' }}>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Unlinked</div>
                        <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-secondary)' }}>{bulkNotifyResults.summary.skippedUnlinked}</div>
                      </div>
                      {bulkNotifyResults.summary.failed > 0 && (
                        <div style={{ padding: '8px', backgroundColor: 'var(--status-absent-bg)', borderRadius: '4px', textAlign: 'center', border: '1px solid var(--status-absent-border)' }}>
                          <div style={{ fontSize: '11px', color: 'var(--status-absent)' }}>Failed</div>
                          <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--status-absent)' }}>{bulkNotifyResults.summary.failed}</div>
                        </div>
                      )}
                    </div>

                    {/* Detailed Delivery Ledger */}
                    <div style={{ marginBottom: '6px', fontSize: '12px', fontWeight: 600, color: 'var(--navy-950)' }}>
                      Notification Audit Log ({bulkNotifyResults.details.length} records)
                    </div>
                    <div
                      style={{
                        maxHeight: '280px',
                        overflowY: 'auto',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '6px',
                      }}
                    >
                      <table className="erp-table" style={{ fontSize: '12px' }}>
                        <thead>
                          <tr>
                            <th>Student</th>
                            <th>Status</th>
                            <th>Parent Name</th>
                            <th>Telegram Chat</th>
                            <th style={{ textAlign: 'right' }}>Result</th>
                          </tr>
                        </thead>
                        <tbody>
                          {bulkNotifyResults.details.map((d) => (
                            <tr key={d.studentId}>
                              <td>
                                <strong>{d.studentName}</strong>
                              </td>
                              <td>
                                <Badge status={d.status}>{d.status}</Badge>
                              </td>
                              <td>{d.parentName || <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>None linked</span>}</td>
                              <td style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
                                {d.chatId || '—'}
                              </td>
                              <td style={{ textAlign: 'right' }}>
                                {d.result === 'sent' ? (
                                  <span style={{ color: 'var(--status-present)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                    <CheckCircle2 size={12} /> Sent
                                  </span>
                                ) : d.result === 'already_notified' ? (
                                  <span style={{ color: '#0369a1', fontSize: '11px' }}>
                                    Already Sent
                                  </span>
                                ) : d.result === 'failed' ? (
                                  <span style={{ color: 'var(--status-absent)', fontWeight: 600, fontSize: '11px' }} title={d.error}>
                                    Failed: {d.error}
                                  </span>
                                ) : (
                                  <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>
                                    Skipped (Unlinked)
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <div
                    style={{
                      padding: '14px',
                      backgroundColor: 'var(--status-absent-bg)',
                      border: '1px solid var(--status-absent-border)',
                      borderRadius: '6px',
                      color: 'var(--status-absent)',
                      fontSize: '12px',
                    }}
                  >
                    <strong>Send Error:</strong> {bulkNotifyResults.error}
                  </div>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}
      </>
      )}

      {/* Teacher App Wi-Fi Connect Modal */}
      <TeacherAppConnectModal
        isOpen={isTeacherConnectModalOpen}
        onClose={() => setIsTeacherConnectModalOpen(false)}
      />
      {showAbsentees && <AbsenteeModal date={selectedDate} onClose={() => setShowAbsentees(false)} />}
    </div>
  );
}
