'use client';

import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { api, Player, playerName } from './api';

/** Поиск игрока по имени (EN/RU) с возможностью сразу создать нового. */
export default function PlayerPicker({
  value,
  onChange,
  placeholder = 'Игрок…',
}: {
  value: Player | null;
  onChange: (p: Player | null) => void;
  placeholder?: string;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<Player[]>([]);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      api<{ items: Player[] }>(`/players?limit=15&q=${encodeURIComponent(q)}`)
        .then((r) => setResults(r.items))
        .catch(() => setResults([]));
    }, 200);
    return () => clearTimeout(t);
  }, [q, open]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const create = async () => {
    const name = q.trim();
    if (!name) return;
    try {
      const p = await api<Player>('/players', { method: 'POST', body: { name_en: name } });
      toast.success(`Создан игрок ${p.name_en}`);
      onChange(p);
      setOpen(false);
      setQ('');
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div ref={boxRef} className="relative">
      <input
        className="bg-[#2c2c2e] border border-white/10 rounded-md px-2 py-1 text-xs outline-none focus:border-white/40 w-full"
        value={open ? q : value ? playerName(value) : ''}
        placeholder={placeholder}
        onFocus={() => {
          setOpen(true);
          setQ('');
        }}
        onChange={(e) => setQ(e.target.value)}
      />
      {open && (
        <div className="absolute z-30 mt-1 w-72 max-h-72 overflow-auto bg-[#2c2c2e] border border-white/20 rounded-lg shadow-xl text-sm">
          {value && (
            <button className="block w-full text-left px-3 py-2 text-red-300 hover:bg-white/10" onClick={() => { onChange(null); setOpen(false); }}>
              Очистить слот
            </button>
          )}
          {results.map((p) => (
            <button key={p.id} className="block w-full text-left px-3 py-2 hover:bg-white/10" onClick={() => { onChange(p); setOpen(false); }}>
              {playerName(p)} {p.country && <span className="text-gray-500">· {p.country}</span>}
            </button>
          ))}
          {q.trim() && (
            <button className="block w-full text-left px-3 py-2 text-green-300 hover:bg-white/10" onClick={create}>
              + Создать «{q.trim()}»
            </button>
          )}
          {!q.trim() && results.length === 0 && <p className="px-3 py-2 text-gray-500">Начни вводить имя</p>}
        </div>
      )}
    </div>
  );
}
