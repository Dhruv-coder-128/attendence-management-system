import React, { useRef, useState } from 'react';
import { Plus, Trash2, Save, RotateCcw } from 'lucide-react';
import Button from '../common/Button';
import CertificateSheet from './CertificateSheet';
import { DEFAULT_SETTINGS, PLACEHOLDERS, getCertificateSettings, saveCertificateSettings } from '../../lib/certificates';
import { useAcademySettings } from '../../lib/academySettings';

const SAMPLE = {
  name: 'Asha Patel', parent: 'Rameshbhai Patel', son_daughter: 'daughter', class: 'Std 8 - A', roll_no: '12',
  admission_no: 'A-101', dob: '05-04-2013', admission_date: '10-06-2020', year: '2026-27', date: '21-12-2026',
  leaving_date: '30-04-2027', reason: "Parent's request", conduct: 'Good',
};

/** A scanned A4 page is shrunk before saving so it fits in the app's storage and backups. */
function readAsPageImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This file is not a picture. Use a JPG or PNG.')); };
    img.src = url;
  });
}

export default function CertificateFormatSettings() {
  const branding = useAcademySettings();
  const [settings, setSettings] = useState(() => getCertificateSettings());
  const [selected, setSelected] = useState(settings.types[0].id);
  const [note, setNote] = useState('');
  const [dirty, setDirty] = useState(false);
  const bodyBox = useRef(null);
  const type = settings.types.find((t) => t.id === selected) || settings.types[0];

  const change = (patch) => { setSettings((s) => ({ ...s, ...patch })); setDirty(true); setNote(''); };
  const changeType = (patch) => change({ types: settings.types.map((t) => (t.id === type.id ? { ...t, ...patch } : t)) });

  const insert = (key) => {
    const el = bodyBox.current;
    const at = el?.selectionStart ?? type.body.length;
    changeType({ body: `${type.body.slice(0, at)}{${key}}${type.body.slice(el?.selectionEnd ?? at)}` });
    el?.focus();
  };

  const add = () => {
    const id = `custom-${Date.now()}`;
    change({ types: [...settings.types, { id, name: 'New certificate', title: 'Certificate', body: 'This is to certify that {name} of {class} ...', signatures: 'Principal' }] });
    setSelected(id);
  };

  const remove = () => {
    if (!window.confirm(`Delete the "${type.name}" format?`)) return;
    const types = settings.types.filter((t) => t.id !== type.id);
    change({ types });
    setSelected(types[0].id);
  };

  const save = () => {
    if (settings.types.some((t) => !t.name.trim() || !t.title.trim())) { setNote('Every certificate needs a name and a heading.'); return; }
    try {
      saveCertificateSettings(settings);
      setDirty(false);
      setNote('Saved.');
    } catch {
      setNote('Could not save: the picture is too big. Use a smaller one.');
    }
  };

  const picture = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try { change({ background: await readAsPageImage(file), paper: 'image' }); } catch (err) { setNote(err.message); }
  };

  return (
    <div className="erp-card" style={{ padding: 20 }}>
      <h3 style={{ marginTop: 0 }}>Certificate formats</h3>
      <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Write each certificate the way your school writes it. Press Save when the preview looks right.</p>

      <div className="cert-controls" style={{ padding: 0 }}>
        <label>Print on
          <select className="form-input" value={settings.paper} onChange={(e) => change({ paper: e.target.value })}>
            <option value="letterhead">Plain paper (app prints school name and logo)</option>
            <option value="preprinted">Our printed letterhead paper</option>
            <option value="image">Our own certificate design (upload picture)</option>
          </select>
        </label>
        {settings.paper !== 'letterhead' && (
          <label>Empty space at top (mm)
            <input type="number" min="0" max="180" className="form-input" value={settings.topSpace} onChange={(e) => change({ topSpace: Math.min(180, Math.max(0, Number(e.target.value) || 0)) })} />
          </label>
        )}
        {settings.paper === 'image' && (
          <label>Picture of your blank certificate (A4, upright)
            <input type="file" accept="image/png,image/jpeg" onChange={picture} />
          </label>
        )}
        <label>ID card colour
          <input type="color" className="form-input" value={settings.cardColor} onChange={(e) => change({ cardColor: e.target.value })} />
        </label>
      </div>

      <div className="page-tabs">
        {settings.types.map((t) => (
          <button key={t.id} type="button" className={t.id === type.id ? 'active' : ''} onClick={() => setSelected(t.id)}>{t.name || 'No name'}</button>
        ))}
        <button type="button" onClick={add}><Plus size={14} /> Add certificate</button>
      </div>

      <div className="cert-controls" style={{ padding: 0 }}>
        <label>Name in the list
          <input className="form-input" value={type.name} maxLength={40} onChange={(e) => changeType({ name: e.target.value })} />
        </label>
        <label>Heading on the certificate
          <input className="form-input" value={type.title} maxLength={60} onChange={(e) => changeType({ title: e.target.value })} />
        </label>
        <label>Signatures (separate by comma)
          <input className="form-input" value={type.signatures} maxLength={100} onChange={(e) => changeType({ signatures: e.target.value })} />
        </label>
      </div>

      <label style={{ display: 'block', fontSize: 13, fontWeight: 600 }}>Text of the certificate
        <textarea ref={bodyBox} className="form-input" rows={8} style={{ height: 'auto', marginTop: 4 }} value={type.body} onChange={(e) => changeType({ body: e.target.value })} />
      </label>
      <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '6px 0' }}>
        Click a button to add student details. A line like <code>Label | {'{name}'}</code> makes a table row.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
        {PLACEHOLDERS.map(([key, label]) => <Button key={key} size="sm" variant="outline" onClick={() => insert(key)}>+ {label}</Button>)}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 16 }}>
        <Button icon={Save} onClick={save} disabled={!dirty}>Save formats</Button>
        <Button variant="outline" icon={RotateCcw} onClick={() => { if (window.confirm('Put back the ready-made formats? Your changes will be lost.')) { change(DEFAULT_SETTINGS); setSelected(DEFAULT_SETTINGS.types[0].id); } }}>Ready-made formats</Button>
        {settings.types.length > 1 && <Button variant="outline" icon={Trash2} onClick={remove}>Delete this certificate</Button>}
        <span aria-live="polite" style={{ fontSize: 13 }}>{note || (dirty ? 'Not saved yet.' : '')}</span>
      </div>

      <div className="cert-preview">
        <CertificateSheet settings={settings} type={type} branding={branding} vars={{ ...SAMPLE, school: branding.academy_name }} />
      </div>
    </div>
  );
}
