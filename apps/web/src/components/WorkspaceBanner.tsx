import { Link } from 'react-router';
import { ArrowUpRight } from 'lucide-react';

export function WorkspaceBanner({
  company,
  projects,
  open,
}: {
  company: string;
  projects: number;
  open: number;
}) {
  return (
    <div className="workspace-banner relative mb-4 overflow-hidden rounded-2xl px-5 py-4 sm:px-6 sm:py-5">
      <svg
        aria-hidden="true"
        className="absolute inset-y-0 right-0 h-full w-[45%] max-w-[280px]"
        viewBox="0 0 300 120"
        preserveAspectRatio="xMaxYMax meet"
      >
        <circle cx="223" cy="73" r="49" fill="var(--wm-flag)" />
        <path fill="var(--wm-summit)" d="M0 120 102 60 146 84 211 48 244 69 300 33V120Z" />
        <path fill="var(--wm-sprint)" d="M0 120 149 48 210 96 260 60 300 84V120Z" />
        <path fill="white" d="M118 63 149 48 173 67 153 59 144 63 141 58Z" />
        <path fill="var(--wm-trail)" d="M65 120Q123 74 195 101T300 80V120Z" />
        <path
          fill="none"
          stroke="white"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="2 6"
          d="M22 95Q132 116 90 56C72 32 51 74 110 48L161 21"
        />
        <path fill="white" d="M155 15 205 6 178 38 174 24Z" />
        <path fill="var(--wm-canvas)" d="M174 24 205 6 169 22 167 33Z" />
        <path fill="white" d="m254 10 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" />
      </svg>
      <div className="relative w-[65%] sm:w-[58%]">
        <h1 className="text-xs font-bold uppercase tracking-widest">Home</h1>
        <p className="my-1 truncate text-2xl font-extrabold tracking-tight" title={company}>
          {company}
        </p>
        <Link
          className="inline-flex flex-wrap items-center gap-1 text-sm font-semibold hover:underline"
          to="/projects"
        >
          {projects} {projects === 1 ? 'project' : 'projects'} · {open} open{' '}
          {open === 1 ? 'issue' : 'issues'} <ArrowUpRight size={16} />
        </Link>
      </div>
    </div>
  );
}
