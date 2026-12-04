import { formatISODate, parseISODate } from './logic';
import { gameSchedule, type ScheduledGame } from './schedule';
import type { Group } from './types';

export function calendarMonth(date: string, offset = 0): string {
  const first = parseISODate(date);
  first.setMonth(first.getMonth() + offset, 1);
  return formatISODate(first);
}

export function calendarWeeks(month: string): (string | null)[][] {
  const first = parseISODate(month);
  first.setDate(1);
  const firstWeekday = first.getDay();
  const last = new Date(first);
  last.setMonth(first.getMonth() + 1, 0);
  const lastDay = last.getDate();
  const weekCount = Math.ceil((firstWeekday + lastDay) / 7);

  return Array.from({ length: weekCount }, (_, week) => (
    Array.from({ length: 7 }, (_, weekday) => {
      const day = week * 7 + weekday - firstWeekday + 1;
      if (day < 1 || day > lastDay) return null;
      return `${month.slice(0, 7)}-${String(day).padStart(2, '0')}`;
    })
  ));
}

export function calendarAgenda(groups: Group[], month: string, now = new Date()) {
  const { upcoming, history } = gameSchedule(groups, now);
  const monthKey = month.slice(0, 7);
  const gamesByDate = new Map<string, (ScheduledGame & { historical: boolean })[]>();

  function add(games: ScheduledGame[], historical: boolean) {
    for (const game of games) {
      const { date } = game.session;
      if (date.slice(0, 7) !== monthKey) continue;
      const day = gamesByDate.get(date) ?? [];
      day.push({ ...game, historical });
      gamesByDate.set(date, day);
    }
  }

  add(upcoming, false);
  add(history, true);

  for (const games of gamesByDate.values()) {
    games.sort((a, b) => (a.session.time || '00:00').localeCompare(b.session.time || '00:00'));
  }

  return gamesByDate;
}
