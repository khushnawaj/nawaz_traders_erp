'use client';

import { FileDown, FileText, Printer } from 'lucide-react';
import toast from 'react-hot-toast';
import { downloadPdfDocument, downloadWordDocument, printDocument } from '@/lib/documentExport';

export default function DocumentActions({ target, getDocument, title, showPrint = true }) {
  const run = async (action) => {
    try {
      const element = getDocument ? await getDocument() : typeof target === 'string' ? document.querySelector(target) : target?.current;
      await action(element, title);
    } catch (error) {
      toast.error(error.message || 'Could not export document.');
    }
  };
  const style = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';
  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      {showPrint && <button type="button" className={style} onClick={() => run(printDocument)}><Printer className="h-4 w-4" /> Print</button>}
      <button type="button" className={style} onClick={() => run(downloadPdfDocument)}><FileDown className="h-4 w-4" /> PDF</button>
      <button type="button" className={style} onClick={() => run(downloadWordDocument)}><FileText className="h-4 w-4" /> Word</button>
    </div>
  );
}
