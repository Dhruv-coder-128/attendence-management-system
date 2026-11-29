/**
 * Prints one document (receipt, report card, dossier, report, register) on its own.
 * The element is copied into a clean top-level container first, so it never comes out blank
 * (hidden modal parents) or cut off after one page (scrolling popups).
 *
 * In the Windows app the PDF is made by WebView2 itself with the browser header and footer switched off
 * (no date, time, app title or web address), saved in Downloads and opened, ready to print or send.
 * In a normal browser the print window is used.
 * The white border on every page comes from a frame table whose empty header and footer rows
 * repeat on each page; the sides come from the container's padding.
 */
export async function printDocument(elementId, { orientation = 'portrait', fileName, useDialog = false } = {}) {
  const source = document.getElementById(elementId);
  if (!source) return null;
  document.getElementById('sms-print-root')?.remove();
  document.getElementById('sms-print-page')?.remove();

  const root = document.createElement('div');
  root.id = 'sms-print-root';
  root.innerHTML =
    '<table class="print-frame"><thead><tr><td><div class="print-frame-gap"></div></td></tr></thead>' +
    '<tbody><tr><td class="print-frame-body"></td></tr></tbody>' +
    '<tfoot><tr><td><div class="print-frame-gap"></div></td></tr></tfoot></table>';
  const copy = source.cloneNode(true);
  copy.removeAttribute('id');
  root.querySelector('.print-frame-body').appendChild(copy);
  document.body.appendChild(root);
  document.body.classList.add('sms-printing');

  const page = document.createElement('style');
  page.id = 'sms-print-page';
  page.textContent = `@page { size: A4 ${orientation}; margin: 0; }`;
  document.head.appendChild(page);

  const cleanup = () => {
    document.body.classList.remove('sms-printing');
    root.remove();
    page.remove();
    window.removeEventListener('afterprint', cleanup);
  };

  const invoke = window.__TAURI_INTERNALS__?.invoke;
  if (!useDialog && typeof invoke === 'function') {
    try {
      const name = fileName || `${elementId.replace(/^printable-/, '').replace(/-/g, ' ')} ${new Date().toISOString().slice(0, 10)}`;
      return await invoke('save_pdf', { fileName: name, landscape: orientation === 'landscape' });
    } catch (err) {
      console.warn('Direct PDF failed, using the print window:', err);
    } finally {
      cleanup();
    }
    // fall back to the print window with a fresh copy
    return printDocument(elementId, { orientation, useDialog: true });
  }

  window.addEventListener('afterprint', cleanup);
  // If afterprint never fires, the copy stays hidden on screen and is replaced on the next print.
  window.print();
  return null;
}

