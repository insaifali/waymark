import { useState, useEffect } from 'react';
import { CircleCheck } from 'lucide-react';

export function useCompletion() {
  const [completed, setCompleted] = useState('');
  useEffect(() => {
    if (!completed) return;
    const timer = setTimeout(() => setCompleted(''), 1700);
    return () => clearTimeout(timer);
  }, [completed]);
  const badge = completed && (
    <div
      key={completed}
      className="completion pointer-events-none fixed inset-x-0 top-20 z-[85] mx-auto flex w-fit items-center gap-2 rounded-full border border-green/40 bg-surface px-4 py-2 text-sm font-extrabold text-success shadow-lg"
    >
      <CircleCheck size={18} />
      {completed} completed
      {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
        <span
          key={n}
          className="absolute left-1/2 top-1/2"
          style={{ transform: 'rotate(' + (n * 45 + 20) + 'deg)' }}
        >
          <i className="block h-2 w-1 rounded-sm" />
        </span>
      ))}
    </div>
  );
  return { celebrate: setCompleted, badge };
}
