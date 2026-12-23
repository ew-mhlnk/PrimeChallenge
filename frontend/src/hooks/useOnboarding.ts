'use client';

import { useCallback, useEffect, useState } from 'react';
import { markSeen, needsStep, OnboardingStep } from '@/lib/onboarding';

/** Шаг знакомства: показывать ли его сейчас. close — игрок закрыл или выполнил, больше не покажем. */
export function useOnboarding(step: OnboardingStep) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let alive = true;
    needsStep(step).then((need) => { if (alive && need) setShow(true); });
    return () => { alive = false; };
  }, [step]);
  const close = useCallback(() => { markSeen(step); setShow(false); }, [step]);
  return { show, close };
}
