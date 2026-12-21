import React, { useEffect, useState } from 'react';
import { CalendarCheck, NotebookPen, CreditCard, UserPlus, Award, Send, IdCard, Check, BarChart3 } from 'lucide-react';
import Button from '../common/Button';
import HomeworkModal from './HomeworkModal';
import { supabase } from '../../lib/supabase';
import { useCan } from '../../lib/permissions';
import { getAcademySettings } from '../../lib/academySettings';

const ACTIONS = [
  ['mark_attendance', 'attendance', CalendarCheck, 'Take attendance', 'Who is present today', '#2563eb'],
  ['send_notifications', 'homework', NotebookPen, 'Send homework', 'To one class on Telegram', '#7c3aed'],
  ['manage_fees', 'fees', CreditCard, 'Collect fee', 'Payment and receipt', '#c2410c'],
  ['view_students', 'students', UserPlus, 'Add student', 'New admission', '#047857'],
  ['manage_exams', 'exams', Award, 'Enter marks', 'Exams and results', '#b45309'],
  ['send_notifications', 'notifications', Send, 'Send message', 'Notice to parents', '#be185d'],
  ['view_students', 'certificates', IdCard, 'Print certificate', 'ID card, bonafide, leaving', '#0f766e'],
  ['view_reports', 'reports', BarChart3, 'See reports', 'Attendance and fees', '#0369a1'],
];

/** The top of the Home screen: big buttons for the daily work, and what is left to set up. */
export default function HomeActions({ onNavigate }) {
  const can = useCan();
  const [homework, setHomework] = useState(false);
  const [todo, setTodo] = useState([]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [b, s, p] = await Promise.all([
        supabase.from('batches').select('id'),
        supabase.from('students').select('id'),
        supabase.from('parents').select('id, telegram_chat_id'),
      ]);
      if (!alive || b.error || s.error || p.error) return;
      const name = String(getAcademySettings().academy_name || '').trim();
      setTodo([
        ['Write your school name', Boolean(name) && !/^SMS\s*[—-]/i.test(name), 'settings', 'manage_settings'],
        ['Create a class', b.data.length > 0, 'batches', 'manage_batches'],
        ['Add your students', s.data.length > 0, 'students', 'view_students'],
        ['Connect parents on Telegram', p.data.some((x) => x.telegram_chat_id), 'parents', 'manage_parents'],
      ]);
    })();
    return () => { alive = false; };
  }, []);

  const unfinished = todo.filter(([, done, , permission]) => !done && can(permission));

  return (
    <div style={{ marginBottom: 24 }}>
      {unfinished.length > 0 && (
        <div className="erp-card home-todo">
          <h3>Finish setting up</h3>
          {todo.map(([label, done, page, permission], i) => (
            <div key={label} className={done ? 'done' : ''}>
              <span className="home-step">{done ? <Check size={14} /> : i + 1}</span>
              <span>{label}</span>
              {!done && can(permission) && <Button size="sm" variant="outline" onClick={() => onNavigate(page)}>Do it</Button>}
            </div>
          ))}
        </div>
      )}

      <h2 className="home-question">What do you want to do?</h2>
      <div className="home-tiles">
        {ACTIONS.filter(([permission]) => can(permission)).map(([, page, Icon, title, help, color]) => (
          <button key={page} type="button" style={{ '--tile': color }} onClick={() => (page === 'homework' ? setHomework(true) : onNavigate(page))}>
            <span className="home-icon"><Icon size={24} aria-hidden="true" /></span>
            <span className="home-text">
              <strong>{title}</strong>
              <small>{help}</small>
            </span>
          </button>
        ))}
      </div>

      {homework && <HomeworkModal onClose={() => setHomework(false)} />}
    </div>
  );
}
