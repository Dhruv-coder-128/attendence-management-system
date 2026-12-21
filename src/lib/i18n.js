// Screen language. Translates the text already on screen, so no page needs its own translation code.
// Printed documents, typed values and anything marked data-no-i18n are never touched.
import { WORDS } from './i18nWords.js';

export const LANGUAGES = [['en', 'English'], ['gu', 'ગુજરાતી'], ['hi', 'हिन्दी']];
const KEY = 'sms_ui_language';
const ATTRS = ['placeholder', 'title', 'aria-label'];
const SKIP = '[data-no-i18n], [id^="printable-"], #sms-print-root, script, style, textarea';

const dictionary = { gu: new Map(), hi: new Map() };
for (const line of WORDS.trim().split('\n')) {
  const [en, gu, hi] = line.split('|');
  dictionary.gu.set(en, gu);
  dictionary.hi.set(en, hi);
}

export function translate(text, language) {
  const core = String(text).trim();
  const found = dictionary[language]?.get(core);
  return found ? String(text).replace(core, () => found) : text;
}

export function getUiLanguage() {
  try { return localStorage.getItem(KEY) || 'en'; } catch { return 'en'; }
}

// What each text node / attribute said in English, and what we wrote over it
const seen = new WeakMap();
let language = 'en';
let observer = null;

function swap(holder, key, current, write) {
  let record = seen.get(holder);
  if (!record) seen.set(holder, (record = {}));
  const last = record[key];
  // If React wrote something new since our last change, that is the new English text
  const english = last && current === last.shown ? last.english : current;
  const shown = translate(english, language);
  record[key] = { english, shown };
  if (shown !== current) write(shown);
}

function textNode(node) {
  const parent = node.parentElement;
  if (!parent || parent.closest(SKIP)) return;
  // An <option> without value="" would change what gets saved if its words changed
  if (parent.tagName === 'OPTION' && !parent.hasAttribute('value')) parent.setAttribute('value', node.nodeValue);
  swap(node, 'text', node.nodeValue, (v) => { node.nodeValue = v; });
}

function element(el) {
  if (el.closest(SKIP)) return;
  for (const name of ATTRS) {
    const value = el.getAttribute(name);
    if (value) swap(el, name, value, (v) => el.setAttribute(name, v));
  }
}

function walk(root) {
  if (root.nodeType === Node.TEXT_NODE) { textNode(root); return; }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  element(root);
  const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node = it.nextNode(); node; node = it.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) textNode(node);
    else element(node);
  }
}

export function setUiLanguage(next) {
  language = dictionary[next] ? next : 'en';
  try { localStorage.setItem(KEY, language); } catch { /* private window: applies until closed */ }
  document.documentElement.lang = language;
  if (!observer) {
    if (language === 'en') return;
    observer = new MutationObserver((changes) => {
      for (const change of changes) {
        if (change.type === 'childList') change.addedNodes.forEach(walk);
        else if (change.type === 'characterData') textNode(change.target);
        else element(change.target);
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  walk(document.body); // back to English also goes through here, restoring the originals
}
