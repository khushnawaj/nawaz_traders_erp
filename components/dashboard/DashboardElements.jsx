import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { CardIllustration } from '@/components/common/HeaderIllustration';

const accents = {
  emerald: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-emerald-500/15',
  blue: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 ring-blue-500/15',
  amber: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-amber-500/15',
  rose: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 ring-rose-500/15',
  indigo: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 ring-indigo-500/15',
  violet: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 ring-violet-500/15',
};

export function DashboardGrainArt() {
  return (
    <svg viewBox="0 0 240 120" fill="none" aria-hidden="true" className="pointer-events-none absolute -right-3 bottom-0 hidden h-28 w-56 text-emerald-600/15 dark:text-emerald-300/15 md:block">
      <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        {[0, 1, 2].map((stem) => (
          <g key={stem} transform={`translate(${65 + stem * 47} 122) rotate(${-28 + stem * 17})`}>
            <path d="M0 0 Q-8 -48 0 -100" />
            {[0, 1, 2, 3].map((leaf) => (
              <g key={leaf} transform={`translate(${-3 + leaf * 0.7} ${-43 - leaf * 12})`}>
                <path d="M0 0 Q-15 -2 -15 -14 Q-2 -12 0 0Z M0 -4 Q12 -6 13 -18 Q2 -15 0 -4Z" />
              </g>
            ))}
            <path d="M0 -91 Q-6 -100 0 -108 Q6 -100 0 -91Z" />
          </g>
        ))}
      </g>
    </svg>
  );
}

export function DashboardSectionHeading({ icon: Icon, title, subtitle }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-700 ring-1 ring-inset ring-emerald-500/15 dark:text-emerald-300">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <h3 className="font-outfit text-base font-bold tracking-tight text-slate-900 dark:text-white">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
    </div>
  );
}

export function DashboardMetricCard({ icon: Icon, accent, title, value, detail, loading, illustration = 'wheat' }) {
  return (
    <article className="card-art-host card-art-metric rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900 sm:p-5">
      <CardIllustration kind={illustration} />
      <div className="mb-4 flex items-start justify-between gap-2">
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ring-1 ring-inset ${accents[accent] || accents.emerald}`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className={`h-1 w-7 rounded-full ${accents[accent] || accents.emerald}`} />
      </div>
      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{title}</p>
      {loading ? (
        <div className="mt-2 h-7 w-24 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" aria-label="Loading" />
      ) : (
        <p className="mt-1 break-words font-outfit text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">{value}</p>
      )}
      <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{detail}</p>
    </article>
  );
}

export function DashboardShortcut({ icon: Icon, accent, title, href }) {
  return (
    <Link href={href} className="group flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3 transition hover:border-emerald-500/40 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-slate-800 dark:bg-slate-900">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${accents[accent] || accents.emerald}`}>
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="flex-1 text-xs font-semibold text-slate-800 dark:text-slate-200">{title}</span>
      <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
    </Link>
  );
}
