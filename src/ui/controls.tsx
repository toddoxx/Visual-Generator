import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { FloatDef, ParamDef, SelectDef } from '../engine/types';
import { useStore } from '../state/store';
import { Icon, type IconName } from './icons';

export function IconButton({ icon, label, onClick, active, disabled, className = '' }: {
  icon: IconName; label: string; onClick(): void; active?: boolean; disabled?: boolean; className?: string;
}) {
  return (
    <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} aria-pressed={active}
      disabled={disabled} onClick={onClick}><Icon name={icon} /></button>
  );
}

export function LockButton({ id, label }: { id: string; label: string }) {
  const locked = useStore((s) => s.locks.includes(id));
  const toggle = useStore((s) => s.toggleLock);
  return (
    <IconButton className="lock" icon={locked ? 'lock' : 'unlock'} active={locked}
      label={`${locked ? 'Unlock' : 'Lock'} ${label} ${locked ? 'for' : 'against'} randomizing`} onClick={() => toggle(id)} />
  );
}

/** Number field that accepts free typing and commits on Enter or blur. */
export function NumberField({ value, min, max, step, label, unit, onCommit }: {
  value: number; min: number; max: number; step: number; label: string; unit?: string; onCommit(v: number): void;
}) {
  const [text, setText] = useState<string | null>(null);
  const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  const commit = () => {
    if (text === null) return;
    const v = parseFloat(text);
    if (Number.isFinite(v)) onCommit(Math.min(max, Math.max(min, Math.round(v / step) * step)));
    setText(null);
  };
  return (
    <input className="num" aria-label={label} inputMode="decimal" value={text ?? `${value.toFixed(digits)}${unit ?? ''}`}
      onFocus={(e) => { setText(value.toFixed(digits)); const el = e.currentTarget; requestAnimationFrame(() => el.select()); }}
      onChange={(e) => setText(e.target.value)} onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') { setText(null); const el = e.currentTarget; requestAnimationFrame(() => el.blur()); }
      }} />
  );
}

export function Range({ label, value, min, max, step, onChange, disabled }: {
  label: string; value: number; min: number; max: number; step: number; onChange(v: number): void; disabled?: boolean;
}) {
  const at = (v: number) => ((v - min) / (max - min)) * 100;
  // Bipolar ranges fill from zero so the sign is visible.
  const zero = min < 0 ? at(0) : 0, x = at(value);
  const style = { '--a': `${Math.min(zero, x)}%`, '--b': `${Math.max(zero, x)}%` } as CSSProperties;
  return <input type="range" aria-label={label} {...{ min, max, step, value, disabled, style }} onChange={(e) => onChange(Number(e.target.value))} />;
}

function FloatControl({ p, disabled }: { p: FloatDef; disabled?: boolean }) {
  const value = useStore((s) => s.doc.values[p.id] as number) ?? p.default;
  const setParam = useStore((s) => s.setParam);
  const set = (v: number) => setParam(p.id, Number(v.toFixed(4)));
  return (
    <div className="control" data-disabled={disabled || undefined}>
      <div className="control-head">
        <span className="control-label" title={`${p.hint ? `${p.hint}. ` : ''}Double-click to reset`} onDoubleClick={() => set(p.default)}>{p.label}</span>
        {p.rand && <LockButton id={p.id} label={p.label.toLowerCase()} />}
        <NumberField label={`${p.label} value`} value={value} min={p.min} max={p.max} step={p.step} unit={p.unit} onCommit={set} />
      </div>
      <Range label={p.label} value={value} min={p.min} max={p.max} step={p.step} onChange={set} disabled={disabled} />
      {p.id === 'flash' && value > 0.5 && (
        <p className="note warn">This strength strobes. It can trigger seizures in people with photosensitive epilepsy, so label anything you publish.</p>
      )}
    </div>
  );
}

function SelectControl({ p }: { p: SelectDef }) {
  const value = useStore((s) => s.doc.values[p.id] as number) ?? p.default;
  const setParam = useStore((s) => s.setParam);
  return (
    <div className="control row">
      <span className="control-label">{p.label}</span>
      <LockButton id={p.id} label={p.label.toLowerCase()} />
      <select aria-label={p.label} value={value} onChange={(e) => setParam(p.id, Number(e.target.value))}>
        {p.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

export function Control({ p, disabled }: { p: ParamDef; disabled?: boolean }) {
  if (p.type === 'float') return <FloatControl p={p} disabled={disabled} />;
  if (p.type === 'select') return <SelectControl p={p} />;
  return null; // Colors are drawn together by the palette editor.
}

export function Menu({ label, trigger, children, up, className = '' }: {
  label: string; trigger: ReactNode; children: ReactNode; up?: boolean; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, [open]);
  return (
    <div className={`menu ${className}`} ref={ref}>
      <button type="button" className="menu-trigger" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>{trigger}</button>
      {open && <div className={`menu-list ${up ? 'up' : ''}`} role="menu" onClick={() => setOpen(false)}>{children}</div>}
    </div>
  );
}
export function MenuItem({ children, onClick, checked, danger }: { children: ReactNode; onClick(): void; checked?: boolean; danger?: boolean }) {
  return (
    <button type="button" role={checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={checked}
      className={danger ? 'danger' : ''} onClick={onClick}>{children}</button>
  );
}

/** Native dialog: focus trap, Escape and backdrop come from the browser. */
export function Dialog({ title, onClose, children, wide, busy }: { title: string; onClose(): void; children: ReactNode; wide?: boolean; busy?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className={wide ? 'wide' : ''} aria-label={title}
      onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}
      onPointerDown={(e) => { if (e.target === ref.current && !busy) onClose(); }}>
      <div className="dialog-body">
        <header><h2>{title}</h2>{!busy && <IconButton icon="close" label="Close" onClick={onClose} />}</header>
        {children}
      </div>
    </dialog>
  );
}
