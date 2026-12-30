import { useEffect, useMemo, useState } from 'react';
import { venueClock } from './locations';
import { gameSchedule } from './schedule';
import type { Group } from './types';

/** The schedule for these groups, recomputed when they change or the minute turns over. */
export function useSchedule(groups: Group[]) {
  const [minute, setMinute] = useState(() => venueClock(new Date()));
  useEffect(() => {
    const timer = setInterval(() => setMinute(venueClock(new Date())), 15_000);
    return () => clearInterval(timer);
  }, []);
  return useMemo(() => {
    const [date, time] = minute.split('T');
    const [year, month, day] = date.split('-').map(Number);
    const [hour, minutes] = time.split(':').map(Number);
    return gameSchedule(groups, new Date(year, month - 1, day, hour, minutes));
  }, [groups, minute]);
}
