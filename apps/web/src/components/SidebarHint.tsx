import { useEffect, useRef } from 'react';

// A single label outside the masked scroll area keeps long project names readable.
export function SidebarHint() {
  const hint = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const label = hint.current!;
    const sidebar = label.closest('aside')!;
    let current: HTMLElement | null = null;
    function hide() {
      current = null;
      label.hidden = true;
    }
    function show(e: Event) {
      const item =
        e.target instanceof Element
          ? e.target.closest<HTMLElement>('a[aria-label],button[aria-label]')
          : null;
      if (!item || item === current) return;
      if (e.type === 'focusin' && !item.matches(':focus-visible')) return;
      current = item;
      label.textContent = item.getAttribute('aria-label');
      label.hidden = false;
      const box = item.getBoundingClientRect();
      const half = label.offsetHeight / 2;
      label.style.top =
        Math.min(innerHeight - half - 6, Math.max(half + 6, box.top + box.height / 2)) + 'px';
    }
    function leave(e: MouseEvent) {
      if (current && (!(e.relatedTarget instanceof Node) || !current.contains(e.relatedTarget)))
        hide();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') hide();
    }
    sidebar.addEventListener('mouseover', show);
    sidebar.addEventListener('mouseout', leave);
    sidebar.addEventListener('focusin', show);
    sidebar.addEventListener('focusout', hide);
    sidebar.addEventListener('click', hide);
    sidebar.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    document.addEventListener('keydown', escape);
    return () => {
      sidebar.removeEventListener('mouseover', show);
      sidebar.removeEventListener('mouseout', leave);
      sidebar.removeEventListener('focusin', show);
      sidebar.removeEventListener('focusout', hide);
      sidebar.removeEventListener('click', hide);
      sidebar.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  return (
    <span
      ref={hint}
      hidden
      aria-hidden
      className="sidebar-hint pointer-events-none fixed left-20 z-[90] max-w-64 -translate-y-1/2 rounded-lg bg-ink px-3 py-2 text-xs font-bold text-ink-fg shadow-lg [overflow-wrap:anywhere]"
    />
  );
}
