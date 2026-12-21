// Every school writes its certificates differently, so the wording and layout are data the school edits.
const KEY = 'sms_certificate_formats';

export const PLACEHOLDERS = [
  ['name', 'Student name'], ['parent', 'Parent name'], ['son_daughter', 'son / daughter'], ['class', 'Class'],
  ['roll_no', 'Roll no'], ['admission_no', 'Admission no'], ['dob', 'Date of birth'], ['admission_date', 'Admission date'],
  ['year', 'Academic year'], ['school', 'School name'], ['date', 'Today'], ['leaving_date', 'Leaving date'],
  ['reason', 'Reason for leaving'], ['conduct', 'Conduct'],
];

export const DEFAULT_SETTINGS = {
  paper: 'letterhead', // letterhead | preprinted | image
  topSpace: 55, // mm left empty above the text on pre-printed paper or a scanned format
  background: '',
  cardColor: '#0f172a',
  types: [
    {
      id: 'bonafide',
      name: 'Bonafide certificate',
      title: 'Bonafide Certificate',
      body: 'This is to certify that {name}, {son_daughter} of {parent}, is a bona fide student of {school}, studying in {class} in the academic year {year}. Admission number: {admission_no}. Date of birth as per our records: {dob}.',
      signatures: 'Class Teacher, Principal',
    },
    {
      id: 'leaving',
      name: 'Leaving certificate',
      title: 'Leaving Certificate',
      body: 'Name of student | {name}\nFather / parent name | {parent}\nAdmission number | {admission_no}\nDate of birth | {dob}\nDate of admission | {admission_date}\nClass at leaving | {class}\nDate of leaving | {leaving_date}\nReason for leaving | {reason}\nConduct | {conduct}',
      signatures: 'Class Teacher, Principal',
    },
    {
      id: 'character',
      name: 'Character certificate',
      title: 'Character Certificate',
      body: 'This is to certify that {name}, {son_daughter} of {parent}, studied in {class} at {school}. To the best of our knowledge the conduct of this student has been {conduct}.',
      signatures: 'Principal',
    },
  ],
};

export function getCertificateSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && Array.isArray(saved.types) && saved.types.length) return { ...DEFAULT_SETTINGS, ...saved };
  } catch { /* damaged save: fall back to the ready formats */ }
  return DEFAULT_SETTINGS;
}

export function saveCertificateSettings(settings) {
  localStorage.setItem(KEY, JSON.stringify(settings)); // throws when the picture is too big to keep
}

/**
 * Splits the wording into blocks: lines with "|" become table rows, other lines paragraphs.
 * Each block is a list of { text } and { value } pieces; a missing value shows as "-".
 */
export function layoutCertificate(body, vars) {
  const fill = (line) => line.split(/(\{\w+\})/).filter(Boolean).map((part) => {
    const key = /^\{(\w+)\}$/.exec(part)?.[1];
    if (!key || !(key in vars)) return { text: part };
    return { value: String(vars[key] || '').trim() || '-' };
  });
  const blocks = [];
  for (const line of String(body || '').split('\n')) {
    if (!line.trim()) continue;
    if (line.includes('|')) {
      const [label, ...rest] = line.split('|');
      const row = [fill(label.trim()), fill(rest.join('|').trim())];
      const last = blocks[blocks.length - 1];
      if (last?.rows) last.rows.push(row);
      else blocks.push({ rows: [row] });
    } else blocks.push({ pieces: fill(line.trim()) });
  }
  return blocks;
}
