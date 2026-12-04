import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { calendarWeeks } from '../calendar';
import { parseISODate } from '../logic';
import { colors } from '../theme';
import { textStyles } from './ui';

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
const dayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

export function MonthCalendar({ month, today, selected, gamesByDate, onMonthChange, onSelect }: {
  month: string;
  today: string;
  selected: string | null;
  gamesByDate: ReadonlyMap<string, readonly unknown[]>;
  onMonthChange: (offset: number) => void;
  onSelect: (date: string) => void;
}) {
  const monthLabel = monthFormat.format(parseISODate(month));

  return (
    <View style={styles.calendar}>
      <View style={styles.monthBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          onPress={() => onMonthChange(-1)}
          style={({ pressed }) => [styles.monthArrow, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.lime} />
        </Pressable>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.monthLabel}>{monthLabel}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next month"
          onPress={() => onMonthChange(1)}
          style={({ pressed }) => [styles.monthArrow, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-forward" size={22} color={colors.lime} />
        </Pressable>
      </View>
      <View style={styles.grid}>
        <View style={styles.week} aria-hidden>
          {weekdays.map((weekday) => <Text key={weekday} style={styles.weekday}>{weekday}</Text>)}
        </View>
        {calendarWeeks(month).map((week, index) => (
          <View key={index} style={styles.week}>
            {week.map((date, weekday) => {
              if (!date) return <View key={weekday} style={styles.cell} />;

              const count = gamesByDate.get(date)?.length ?? 0;
              const isToday = date === today;
              const isSelected = date === selected;
              const gameLabel = count === 1 ? '1 game' : `${count} games`;

              return (
                <Pressable
                  key={date}
                  accessibilityRole="button"
                  accessibilityLabel={`${dayFormat.format(parseISODate(date))}${isToday ? ', today' : ''}, ${gameLabel}`}
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => onSelect(date)}
                  style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
                >
                  <View style={[styles.day, count > 0 && styles.gameDay, isToday && styles.today, isSelected && styles.selected]}>
                    <Text style={[styles.dayLabel, isSelected && styles.selectedLabel]}>{Number(date.slice(-2))}</Text>
                    <View style={[styles.dot, count > 0 && (isSelected ? styles.selectedDot : styles.gameDot)]} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  calendar: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    backgroundColor: colors.card,
    overflow: 'hidden',
  },
  monthBar: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    backgroundColor: colors.court,
  },
  monthArrow: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  monthLabel: { ...textStyles.cardTitle, flex: 1, color: colors.white, textAlign: 'center', paddingVertical: 10 },
  grid: { paddingVertical: 8 },
  week: { flexDirection: 'row' },
  weekday: { ...textStyles.strong, flex: 1, color: colors.faint, textAlign: 'center', fontSize: 12, paddingVertical: 8 },
  cell: { flex: 1, minHeight: 46, alignItems: 'stretch', justifyContent: 'center', paddingHorizontal: 2, paddingVertical: 2 },
  day: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 12, borderWidth: 1, borderColor: 'transparent' },
  gameDay: { backgroundColor: colors.inSoft },
  today: { borderColor: colors.grass },
  selected: { backgroundColor: colors.court, borderColor: colors.court },
  dayLabel: { ...textStyles.strong, fontSize: 15, fontVariant: ['tabular-nums'] },
  selectedLabel: { color: colors.white },
  dot: { width: 5, height: 5, borderRadius: 3 },
  gameDot: { backgroundColor: colors.grass },
  selectedDot: { backgroundColor: colors.lime },
  pressed: { opacity: 0.65 },
});
