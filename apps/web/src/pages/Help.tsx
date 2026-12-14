import { useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ChevronDown,
  FolderKanban,
  MessagesSquare,
  Rocket,
  Search,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import type { WorkspaceProject } from '@waymark/shared';
import { Select } from '../components/Select';
import { guides } from './helpGuides';

const topics = [
  ['All guides', BookOpen, 'text-primary bg-primary-soft'],
  ['Getting started', Rocket, 'text-sky-ink bg-blue/15'],
  ['Projects & issues', FolderKanban, 'text-primary bg-primary-soft'],
  ['Planning', CalendarDays, 'text-rose-ink bg-pink/15'],
  ['Communication', MessagesSquare, 'text-success bg-green/15'],
  ['Administration', Settings, 'text-amber-ink bg-orange/15'],
  ['Account & privacy', ShieldCheck, 'text-sky-ink bg-blue/15'],
] as const;
function terms(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9@]+/g, ' ')
    .trim();
}
export default function Help({
  projects,
  active,
  admin,
  create,
}: {
  projects: WorkspaceProject[];
  active: boolean;
  admin: boolean;
  create: boolean;
}) {
  const [topic, setTopic] = useState('All guides');
  const [query, setQuery] = useState('');
  const [key, setKey] = useState('');
  const project = projects.find((p) => p.key === key) ?? projects[0];
  const words = terms(query)
    .split(' ')
    .filter(
      (word) =>
        !['how', 'why', 'do', 'i', 'a', 'an', 'the', 'to', 'can', 'my', 'is'].includes(word),
    );
  const results = guides.filter((g) => {
    if (topic !== 'All guides' && topic !== g.group) return false;
    const content = terms([g.title, g.group, ...g.steps, ...(g.link ?? [])].join(' '));
    return words.every((word) => content.includes(word));
  });
  const [expanded, setExpanded] = useState<string | null>(guides[0]!.title);
  function filter(group: string, q: string) {
    setTopic(group);
    setQuery(q);
    setExpanded(null);
  }
  return (
    <section className="space-y-5">
      <header className="workspace-banner rounded-2xl px-5 py-6 md:px-8 md:py-7">
        <h1 className="flex items-center gap-3 text-2xl font-extrabold">
          <BookOpen aria-hidden /> Waymark Help
        </h1>
        <p className="mt-1 text-sm">Find a walkthrough or search for a specific task.</p>
        <label className="relative mt-4 block max-w-2xl">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
            size={19}
          />
          <input
            type="search"
            aria-label="Search help"
            placeholder="Try subtasks or deadlines"
            className="w-full rounded-xl bg-surface py-3 pl-11 pr-3 text-base text-fg placeholder:text-subtle sm:text-sm"
            value={query}
            onChange={(e) => filter('All guides', e.target.value)}
          />
        </label>
      </header>
      <div className="grid items-start gap-5 md:grid-cols-[14rem_minmax(0,1fr)]">
        <nav
          aria-label="Help topics"
          className="flex flex-wrap gap-1 md:sticky md:top-2 md:flex-col"
        >
          {topics.map(([name, Icon, tone]) => (
            <button
              key={name}
              aria-pressed={name === topic}
              className="flex min-h-11 items-center gap-2 rounded-xl px-2 text-left text-xs font-bold hover:bg-surface aria-pressed:bg-surface aria-pressed:text-primary aria-pressed:shadow-sm md:text-sm"
              onClick={() => filter(name, query)}
            >
              <span className={'grid size-7 shrink-0 place-items-center rounded-lg ' + tone}>
                <Icon size={16} />
              </span>
              {name}
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold" aria-live="polite">
              {query ? 'Search results' : topic}{' '}
              <span className="text-sm font-semibold text-muted">({results.length})</span>
            </h2>
            {project && (
              <label className="flex min-w-0 items-center gap-2 text-xs font-semibold text-muted">
                Project
                <Select
                  className="min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm text-fg"
                  wrapperClassName="max-w-52"
                  value={project.key}
                  onChange={(e) => setKey(e.target.value)}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.key}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </label>
            )}
          </div>
          {!results.length && (
            <div className="rounded-card bg-surface p-5">
              <p>No matching guides. Try a shorter phrase or browse all topics.</p>
              <button
                className="mt-3 min-h-11 font-bold text-primary"
                onClick={() => filter('All guides', '')}
              >
                Show all guides
              </button>
            </div>
          )}
          <div className="divide-y divide-border rounded-card bg-surface shadow-card">
            {results.map((g) => {
              const open = expanded === g.title;
              const id = 'guide-' + guides.indexOf(g);
              const [label, path] = g.link ?? ['', ''];
              const forProject = path.startsWith('project/');
              const href = forProject ? '/projects/' + project?.key + '/' + path.slice(8) : path;
              const visible =
                (active ||
                  ['/settings/privacy', '/settings/account', '/create-company'].includes(path)) &&
                (!forProject || project) &&
                (!g.access || (g.access === 'admin' ? admin : create));
              return (
                <article key={g.title} className="px-4 sm:px-5">
                  <h3>
                    <button
                      className="flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left font-bold hover:text-primary aria-expanded:text-primary"
                      aria-expanded={open}
                      aria-controls={id}
                      onClick={() => setExpanded(open ? null : g.title)}
                    >
                      {g.title}
                      <ChevronDown
                        aria-hidden
                        size={18}
                        className={'shrink-0 transition-transform ' + (open ? 'rotate-180' : '')}
                      />
                    </button>
                  </h3>
                  <div id={id} hidden={!open} className="pb-4">
                    <ol className="max-w-[78ch] list-decimal space-y-3 pl-6 leading-6 marker:font-bold marker:text-primary">
                      {g.steps.map((step) => (
                        <li className="pl-1" key={step}>
                          {step}
                        </li>
                      ))}
                    </ol>
                    {visible && label && (
                      <Link
                        className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary-soft px-4 font-bold text-primary"
                        to={href}
                      >
                        {label}
                        <ArrowUpRight size={16} />
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
