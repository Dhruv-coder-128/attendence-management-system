// How this school grades and signs its report cards.
const KEY = 'sms_report_card';

export const SCALES = {
  percent: '90 A+ Outstanding\n80 A Excellent\n70 B Very Good\n60 C Good\n40 D Pass\n0 F Needs Improvement',
  board: '91 A1 Outstanding\n81 A2 Excellent\n71 B1 Very Good\n61 B2 Good\n51 C1 Above Average\n41 C2 Average\n33 D Pass\n0 E Needs Improvement',
};

export const DEFAULT_REPORT_CARD = { title: 'Student Progress Report Card', signatures: 'Class Teacher, Principal', note: '', scale: SCALES.percent };

export function getReportCardSettings() {
  try { return { ...DEFAULT_REPORT_CARD, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return DEFAULT_REPORT_CARD; }
}
export function saveReportCardSettings(settings) {
  localStorage.setItem(KEY, JSON.stringify(settings));
}

/** "91 A1 Outstanding" per line. Returns null when a line is wrong or nothing covers 0%. */
export function parseScale(text) {
  const rows = [];
  for (const line of String(text || '').split('\n')) {
    if (!line.trim()) continue;
    const m = /^\s*(\d{1,3})\s+(\S{1,4})\s*(.*)$/.exec(line);
    if (!m || Number(m[1]) > 100) return null;
    rows.push({ min: Number(m[1]), grade: m[2], label: m[3].trim() });
  }
  rows.sort((a, b) => b.min - a.min);
  return rows.length && rows[rows.length - 1].min === 0 ? rows : null;
}

export function gradeFor(percentage, scaleText) {
  const rows = parseScale(scaleText) || parseScale(SCALES.percent);
  return rows.find((r) => percentage >= r.min) || rows[rows.length - 1];
}
