import React, { useState } from 'react';
import { Save } from 'lucide-react';
import Button from '../common/Button';
import { getFeeSettings, saveFeeSettings, isUpiId } from '../../lib/feeRules';

export default function FeeSettingsCard() {
  const [form, setForm] = useState(() => getFeeSettings());
  const [note, setNote] = useState('');
  const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setNote(''); };

  const save = (e) => {
    e.preventDefault();
    const upiId = form.upiId.trim();
    if (upiId && !isUpiId(upiId)) { setNote('This UPI ID is not correct. It looks like name@bank.'); return; }
    saveFeeSettings({
      upiId,
      upiName: form.upiName.trim(),
      finePerDay: Math.max(0, Number(form.finePerDay) || 0),
      fineGraceDays: Math.max(0, Number(form.fineGraceDays) || 0),
      fineMax: Math.max(0, Number(form.fineMax) || 0),
    });
    setNote('Saved.');
  };

  const field = (key, label, props = {}) => (
    <label>{label}
      <input className="form-input" value={form[key] || ''} onChange={(e) => set({ [key]: e.target.value })} {...props} />
    </label>
  );

  return (
    <form className="erp-card" style={{ padding: 20 }} onSubmit={save}>
      <h3 style={{ marginTop: 0 }}>UPI payment on receipts</h3>
      <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>With a UPI ID, a receipt that has a balance shows a QR code. Parents scan it and pay. Check the ID carefully: money goes to this account.</p>
      <div className="cert-controls" style={{ padding: 0 }}>
        {field('upiId', 'UPI ID', { placeholder: 'school@okaxis', maxLength: 60 })}
        {field('upiName', 'Account holder name', { maxLength: 60 })}
      </div>
      <h3>Late fine</h3>
      <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Leave 0 for no fine. The app only suggests the fine; you decide when recording the payment.</p>
      <div className="cert-controls" style={{ padding: 0 }}>
        {field('finePerDay', 'Fine per day (₹)', { type: 'number', min: 0 })}
        {field('fineGraceDays', 'No fine for first (days)', { type: 'number', min: 0 })}
        {field('fineMax', 'Highest fine (₹, 0 = no limit)', { type: 'number', min: 0 })}
      </div>
      <Button type="submit" icon={Save}>Save</Button>
      <span aria-live="polite" style={{ marginLeft: 10, fontSize: 13 }}>{note}</span>
    </form>
  );
}
