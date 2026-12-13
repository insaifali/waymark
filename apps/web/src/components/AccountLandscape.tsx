import { Check, Flag, PenTool } from 'lucide-react';

const milestones = [
  {
    label: 'Design approved',
    detail: 'Completed',
    icon: Check,
    position: 'bottom-[13%] left-[8%]',
    tone: 'bg-green/15 text-success',
  },
  {
    label: 'Build landing page',
    detail: 'In progress',
    icon: PenTool,
    position: 'bottom-[42%] right-[8%]',
    tone: 'bg-primary-soft text-primary',
  },
  {
    label: 'Website launch',
    detail: 'Milestone',
    icon: Flag,
    position: 'top-[16%] left-[12%]',
    tone: 'bg-orange/20 text-fg',
  },
];

export function AccountLandscape() {
  return (
    <aside
      aria-hidden="true"
      className="account-landscape relative m-5 ml-0 hidden overflow-hidden rounded-[28px] lg:block"
    >
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 600 820"
        preserveAspectRatio="none"
        fill="none"
      >
        <path
          fill="var(--ridge-far)"
          d="M0 375 60 337 84 344 156 283 180 294 237 240 258 250 301 215 389 306 412 292 521 392 600 355V820H0Z"
        />
        <path
          fill="var(--ridge-light)"
          d="m180 294 57-54 21 10 43-35 48 50-41-22-16 32-18-12-38 41 2-40z"
        />
        <path
          fill="var(--ridge-mid)"
          d="M0 310 83 373 120 369 227 442 300 402 358 410 475 330 505 339 600 256V820H0Z"
        />
        <path
          fill="var(--ridge-near)"
          d="M0 410 120 460 174 494 225 487 347 558 460 503 600 473V820H0Z"
        />
        <path fill="var(--ridge-front)" d="M0 564Q163 510 327 634L489 559 600 551V820H0Z" />
        <path fill="var(--ridge-base)" d="M0 712Q148 630 297 675T600 622V820H0Z" />
        <path
          d="M483 845C426 738 55 740 137 615S511 579 475 415 122 436 188 209"
          stroke="var(--trail)"
          strokeWidth="2.5"
          strokeDasharray="5 9"
          strokeLinecap="round"
        />
      </svg>
      <div className="absolute right-[11%] top-[9%] aspect-square w-[19%] rounded-full bg-[var(--sun)]" />
      {milestones.map(({ label, detail, icon: Icon, position, tone }) => (
        <div
          key={label}
          className={
            'absolute flex items-center gap-3 rounded-card bg-surface py-3.5 pl-3.5 pr-6 shadow-card ' +
            position
          }
        >
          <span className={'grid size-10 place-items-center rounded-xl ' + tone}>
            <Icon size={20} strokeWidth={1.75} />
          </span>
          <div>
            <p className="font-extrabold">{label}</p>
            <p className="mt-0.5 text-xs font-medium text-muted">{detail}</p>
          </div>
        </div>
      ))}
    </aside>
  );
}
