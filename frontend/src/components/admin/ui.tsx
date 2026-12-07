'use client';

import { InputHTMLAttributes, SelectHTMLAttributes, ButtonHTMLAttributes } from 'react';

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`bg-[#2c2c2e] border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-white/40 w-full ${props.className || ''}`}
    />
  );
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`bg-[#2c2c2e] border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-white/40 w-full ${props.className || ''}`}
    />
  );
}

export function Button({ variant = 'primary', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' }) {
  const styles = {
    primary: 'bg-white text-black hover:bg-gray-200',
    ghost: 'bg-white/10 text-white hover:bg-white/20',
    danger: 'bg-red-500/20 text-red-300 hover:bg-red-500/30',
  }[variant];
  return (
    <button
      {...props}
      className={`px-3 py-2 rounded-lg text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${styles} ${props.className || ''}`}
    />
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-gray-400">
      {label}
      {children}
    </label>
  );
}

export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`bg-[#1c1c1e] border border-white/10 rounded-xl p-4 ${className}`}>{children}</div>;
}

/** datetime-local <-> ISO (в часовом поясе браузера) */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(v: string): string | null {
  return v ? new Date(v).toISOString() : null;
}
