'use client';

import { useState } from 'react';
import { useSWRConfig } from 'swr';
import toast from 'react-hot-toast';
import Screen from '@/components/Screen';
import { EmptyState } from '@/components/home/shared';
import { apiKey, useApi } from '@/hooks/useApi';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { api, ApiError } from '@/lib/api';
import { requireLogin } from '@/lib/loginPrompt';
import { Answers, Mine, Poll, PollStatus } from '@/lib/predictions';
import { TEXTS } from '@/lib/predictionsText';
import { usePredictionsLang } from '@/hooks/usePredictionsLang';
import { LangSwitch } from '@/components/predictions/LangSwitch';
import { clearDraft, Survey } from '@/components/predictions/Survey';
import { Result } from '@/components/predictions/Result';

const URL = '/api/predictions';
const leftIn = (poll: Poll, answers: Answers) => poll.extra.filter((q) => !answers[q.key]).length;

export default function PredictionsPage() {
  const lang = usePredictionsLang();
  const t = TEXTS[lang];
  // Список игроков меняется раз в год, лишние обновления при возврате на экран не нужны
  const { data: poll, error, mutate } = useApi<Poll>(URL, { revalidateOnFocus: false });
  const { mutate: mutateKey } = useSWRConfig();
  const { notification } = useHapticFeedback();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const save = async (answers: Answers) => {
    if (!poll || !requireLogin(t.login, lang)) return;
    setSaving(true);
    try {
      const mine = await api<Mine>(URL, { method: 'PUT', body: JSON.stringify({ answers }) });
      clearDraft();
      await mutate({ ...poll, mine }, { revalidate: false });
      void mutateKey<PollStatus>(apiKey(`${URL}/status`), { is_open: true, done: true, left: leftIn(poll, mine.answers) }, { revalidate: false });
      notification('success');
      setEditing(false);
      window.scrollTo({ top: 0 });
    } catch (e) {
      notification('error');
      // Сервер объясняет ошибку по-русски
      toast.error(!(e instanceof ApiError) ? t.offline : e.status === 403 ? t.closed : lang === 'ru' ? e.message : t.saveFail);
      if (e instanceof ApiError && e.status === 403) void mutate();
    }
    setSaving(false);
  };

  return (
    <Screen lang={lang} title={t.short} back="/" backLabel={t.back} right={<LangSwitch lang={lang} />}>
      {poll ? (
        poll.mine && !(editing && poll.is_open) ? <Result mine={poll.mine} lang={lang} isOpen={poll.is_open} left={leftIn(poll, poll.mine.answers)} onEdit={() => { setEditing(true); window.scrollTo({ top: 0 }); }} />
          : poll.is_open ? <Survey poll={poll} lang={lang} saving={saving} onSave={save} />
          : <EmptyState bare text={t.closed} action={{ label: t.home, href: '/' }} />
      ) : error ? (
        <EmptyState bare text={t.loadFail} action={{ label: t.retry, onClick: () => void mutate() }} />
      ) : (
        <div className="mx-auto mt-6 h-[400px] max-w-[520px] animate-pulse rounded-[28px] bg-pc-surface" />
      )}
    </Screen>
  );
}
