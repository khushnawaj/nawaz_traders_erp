'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CircleHelp } from 'lucide-react';

export default function ConfirmationProvider() {
  const [request, setRequest] = useState(null);
  const queue = useRef([]);
  const dialog = useRef(null);

  useEffect(() => {
    const receive = (event) => {
      event.preventDefault();
      queue.current.push(event.detail);
      setRequest(queue.current[0]);
    };
    window.addEventListener('erp:confirm-action', receive);
    return () => {
      window.removeEventListener('erp:confirm-action', receive);
      queue.current.splice(0).forEach((item) => item.resolve(false));
    };
  }, []);

  useEffect(() => {
    const element = dialog.current;
    if (!request || !element) return;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, [request]);

  const finish = (confirmed) => {
    const current = queue.current.shift();
    if (!current) return;
    current.resolve(confirmed);
    setRequest(queue.current[0] || null);
  };

  if (!request) return null;
  const danger = request.tone === 'danger';
  const Icon = danger ? AlertTriangle : CircleHelp;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirmation-title"
      aria-describedby="confirmation-description"
      onCancel={(event) => { event.preventDefault(); finish(false); }}
      onClick={(event) => { if (event.target === event.currentTarget) finish(false); }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
    >
      <div className="p-5 sm:p-6">
        <div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl ${danger ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'}`}>
          <Icon className="h-5 w-5" />
        </div>
        <h2 id="confirmation-title" className="text-lg font-bold">{request.title || 'Confirm action'}</h2>
        <p id="confirmation-description" className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">{request.description}</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" autoFocus onClick={() => finish(false)} className="bahi-btn-secondary">Cancel</button>
          <button type="button" onClick={() => finish(true)} className={danger ? 'bahi-btn-rose' : 'bahi-btn-primary'}>
            {request.confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
