import { useEffect, useMemo, useRef, useState } from 'react';
import { Icons } from './ui';

export interface Command { id: string; label: string; group: string; icon?: string; hint?: string; run: () => void }

/** Ctrl+K command palette: jump to any page or run an action. */
export function Palette({ commands, onClose }: { commands: Command[]; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const list = useMemo(() => {
    const t = q.toLowerCase().split(/\s+/).filter(Boolean);
    return commands.filter((c) => t.every((w) => `${c.label} ${c.group}`.toLowerCase().includes(w)));
  }, [q, commands]);
  useEffect(() => { setI(0); }, [q]);
  const go = (c?: Command) => { if (c) { onClose(); c.run(); } };
  useEffect(() => { document.querySelector('.pal-item.on')?.scrollIntoView({ block: 'nearest' }); }, [i]);
  return (
    <div className="modal-bg pal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pal" role="dialog" aria-label="Command palette">
        <div className="pal-in">{Icons.search}
          <input ref={ref} value={q} placeholder="Search pages and actions" onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(list.length - 1, x + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); go(list[i]); }
              else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
            }} />
          <kbd>Esc</kbd>
        </div>
        <div className="pal-list">
          {list.length === 0 && <div className="pal-empty">No matches</div>}
          {list.map((c, n) => (
            <button key={c.id} className={'pal-item' + (n === i ? ' on' : '')} onMouseEnter={() => setI(n)} onClick={() => go(c)}>
              <span className="pal-ic">{c.icon ? Icons[c.icon] : null}</span><span className="pal-lb">{c.label}</span>
              <span className="pal-gr">{c.hint ?? c.group}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
