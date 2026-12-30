// Export a selected document independently of the surrounding application UI.
function cleanClone(element) {
  const clone = element.cloneNode(true);
  clone.querySelectorAll('button, input, select, textarea, .no-print, script').forEach((node) => node.remove());
  clone.querySelectorAll('[class]').forEach((node) => {
    if (node.classList.contains('print:hidden') || node.classList.contains('hidden')) node.remove();
  });
  clone.removeAttribute('id');
  return clone;
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function filename(title) {
  return (title || 'document').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'document';
}

export async function printDocument(element, title = 'Document', options = {}) {
  if (!element) throw new Error('Document is not available yet.');
  document.getElementById('erp-print-root')?.remove();
  const root = document.createElement('div');
  root.id = 'erp-print-root';
  const clone = cleanClone(element);
  if (options.thermal) clone.classList.add('erp-thermal-document');
  root.appendChild(clone);
  document.body.appendChild(root);
  const previousTitle = document.title;
  document.title = title;
  document.body.classList.add('erp-printing');
  let timer;
  const cleanup = () => {
    clearTimeout(timer);
    window.removeEventListener('afterprint', cleanup);
    root.remove();
    if (!document.getElementById('erp-print-root')) {
      document.body.classList.remove('erp-printing');
      document.title = previousTitle;
    }
  };
  window.addEventListener('afterprint', cleanup, { once: true });
  timer = setTimeout(cleanup, 120000);
  // Allow the cloned content and any local images to render before printing.
  await Promise.race([
    Promise.all(Array.from(root.querySelectorAll('img')).map((img) =>
      img.complete ? Promise.resolve() : new Promise((resolve) => {
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', resolve, { once: true });
      })
    )),
    new Promise((resolve) => setTimeout(resolve, 1500)),
  ]);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  try { window.print(); } catch (error) { cleanup(); throw error; }
}

export function downloadWordDocument(element, title = 'Document') {
  if (!element) throw new Error('Document is not available yet.');
  const clone = cleanClone(element);
  const html = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
    'body{font-family:Arial,sans-serif;color:#111}table{border-collapse:collapse;width:100%}' +
    'td,th{border:1px solid #bbb;padding:6px;text-align:left}h1,h2,h3{color:#164e3b}' +
    'img{max-width:160px}</style></head><body>' + clone.outerHTML + '</body></html>';
  saveBlob(new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' }), filename(title) + '.doc');
}

// Render text with the browser's fonts so Indian currency and regional names remain visible.
export async function downloadPdfDocument(element, title = 'Document') {
  if (!element) throw new Error('Document is not available yet.');
  const clone = cleanClone(element);
  clone.querySelectorAll('table').forEach((table) => {
    const rows = document.createElement('div');
    table.querySelectorAll('tr').forEach((row) => {
      const line = document.createElement('p');
      line.textContent = Array.from(row.cells).map((cell) => cell.textContent.trim()).join('  |  ');
      rows.appendChild(line);
    });
    table.replaceWith(rows);
  });
  const staging = document.createElement('div');
  staging.style.cssText = 'position:fixed;left:-100000px;top:0;width:794px;background:white;color:black;';
  staging.appendChild(clone);
  document.body.appendChild(staging);
  const content = clone.innerText || clone.textContent || '';
  staging.remove();
  const canvas = document.createElement('canvas');
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('PDF export is unavailable in this browser.');
  const images = [];
  const margin = 72;
  const lineHeight = 36;
  let y;
  const startPage = () => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 32px Arial, sans-serif';
    ctx.fillText(title, margin, 90, canvas.width - margin * 2);
    ctx.fillStyle = '#334155';
    ctx.fillRect(margin, 110, canvas.width - margin * 2, 2);
    ctx.font = '24px Arial, sans-serif';
    y = 154;
  };
  const finishPage = () => images.push(canvas.toDataURL('image/jpeg', 0.92).split(',')[1]);
  startPage();
  for (const paragraph of content.split(/\n+/).map((line) => line.trim()).filter(Boolean)) {
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (line && ctx.measureText(next).width > canvas.width - margin * 2) {
        if (y > canvas.height - margin) { finishPage(); startPage(); }
        ctx.fillText(line, margin, y);
        y += lineHeight;
        line = word;
      } else line = next;
    }
    if (y > canvas.height - margin) { finishPage(); startPage(); }
    ctx.fillText(line, margin, y, canvas.width - margin * 2);
    y += lineHeight + 8;
  }
  finishPage();
  const encoder = new TextEncoder();
  const parts = [];
  const offsets = [0];
  let length = 0;
  const append = (value) => {
    const bytes = typeof value === 'string' ? encoder.encode(value) : value;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id, body) => {
    offsets[id] = length;
    append(id + ' 0 obj\n');
    append(body);
    append('\nendobj\n');
  };
  append('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Count ' + images.length + ' /Kids [' +
    images.map((_, i) => (3 + i * 3) + ' 0 R').join(' ') + '] >>');
  images.forEach((image, i) => {
    const id = 3 + i * 3;
    const data = Uint8Array.from(atob(image), (char) => char.charCodeAt(0));
    object(id, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 ' +
      (id + 1) + ' 0 R >> >> /Contents ' + (id + 2) + ' 0 R >>');
    offsets[id + 1] = length;
    append((id + 1) + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + data.length + ' >>\nstream\n');
    append(data);
    append('\nendstream\nendobj\n');
    const stream = 'q 595 0 0 842 0 0 cm /Im0 Do Q';
    object(id + 2, '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream');
  });
  const xref = length;
  append('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n');
  offsets.slice(1).forEach((offset) => append(String(offset).padStart(10, '0') + ' 00000 n \n'));
  append('trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
  saveBlob(new Blob(parts, { type: 'application/pdf' }), filename(title) + '.pdf');
}
