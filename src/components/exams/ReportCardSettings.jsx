import React, { useState } from 'react';
import { Save } from 'lucide-react';
import Button from '../common/Button';
import { SCALES, getReportCardSettings, saveReportCardSettings, parseScale } from '../../lib/reportCard';

export default function ReportCardSettings() {
  const [form, setForm] = useState(() => getReportCardSettings());
  const [note, setNote] = useState('');
  const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setNote(''); };
  const rows = parseScale(form.scale);

  const save = (e) => {
    e.preventDefault();
    if (!form.title.trim()) { setNote('Write the heading.'); return; }
    if (!rows) { setNote('Check the grades: each line is “marks% grade words”, and one line must start with 0.'); return; }
    saveReportCardSettings(form);
    setNote('Saved.');
  };

  return (
    <form className="erp-card" style={{ padding: 20 }} onSubmit={save}>
      <h3 style={{ marginTop: 0 }}>Report card format</h3>
      <div className="cert-controls" style={{ padding: 0 }}>
        <label>Heading<input className="form-input" value={form.title} maxLength={60} onChange={(e) => set({ title: e.target.value })} /></label>
        <label>Signatures (separate by comma)<input className="form-input" value={form.signatures} maxLength={100} onChange={(e) => set({ signatures: e.target.value })} /></label>
        <label>Line at the bottom (optional)<input className="form-input" value={form.note} maxLength={150} onChange={(e) => set({ note: e.target.value })} /></label>
      </div>
      <h3>Grades</h3>
      <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>One grade on each line: lowest percentage, grade, words. Check it against your board’s current rules.</p>
      <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
        <Button size="sm" variant="outline" onClick={() => set({ scale: SCALES.percent })}>A+ to F</Button>
        <Button size="sm" variant="outline" onClick={() => set({ scale: SCALES.board })}>A1 to E (board style)</Button>
      </div>
      <textarea className="form-input" rows={9} style={{ height: 'auto', maxWidth: 360, display: 'block', marginBottom: 12 }} value={form.scale} onChange={(e) => set({ scale: e.target.value })} aria-label="Grades" />
      <Button type="submit" icon={Save}>Save</Button>
      <span aria-live="polite" style={{ marginLeft: 10, fontSize: 13 }}>{note}</span>
    </form>
  );
}
