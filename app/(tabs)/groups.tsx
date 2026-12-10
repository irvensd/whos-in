import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { GroupList } from '../../src/components/GroupList';
import { Button, Card, Hint, Screen, textStyles } from '../../src/components/ui';
import { useApp } from '../../src/context';
import { gameSchedule } from '../../src/schedule';
import { colors } from '../../src/theme';

const groupActions = [
  { label: 'Create group', icon: 'add-circle-outline', href: '/new-group' },
  { label: 'Join with a code', icon: 'key-outline', href: '/join' },
  { label: 'Find public groups', icon: 'compass-outline', href: '/search' },
] as const;

export default function GroupsScreen() {
  const { ready, state } = useApp();
  const router = useRouter();
  return (
    <Screen style={styles.screen}>
      {!ready ? <ActivityIndicator accessibilityLabel="Loading your groups" color={colors.court} /> : state.profile ? (
        <Groups key={state.profile.id} viewerId={state.profile.id} />
      ) : (
        <Card>
          <Hint>Sign in to see your groups.</Hint>
          <Button label="Home" onPress={() => router.navigate('/')} />
        </Card>
      )}
    </Screen>
  );
}

function Groups({ viewerId }: { viewerId: string }) {
  const router = useRouter();
  const { state, refresh } = useApp();
  const [query, setQuery] = useState('');
  const [addingGroup, setAddingGroup] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const needle = query.trim().toLowerCase();
  const groups = state.groups.filter(({ name, venue }) => name.toLowerCase().includes(needle) || venue?.toLowerCase().includes(needle));
  const { upcoming } = gameSchedule(state.groups);

  return (
    <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.court}
        onRefresh={async () => {
          setRefreshing(true);
          try {
            await refresh();
          } finally {
            setRefreshing(false);
          }
        }} />}>
      <View style={styles.toolbar}>
        <View style={styles.search}>
          <Ionicons name="search-outline" size={18} color={colors.muted} accessible={false} />
          <TextInput accessibilityLabel="Search your groups" placeholder="Search groups" placeholderTextColor={colors.faint}
            autoCapitalize="none" autoCorrect={false} returnKeyType="search" value={query} onChangeText={setQuery} style={styles.input} />
          {query ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear group search" style={styles.clear} onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color={colors.muted} accessible={false} />
            </Pressable>
          ) : null}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Add group" aria-expanded={addingGroup}
          style={({ pressed }) => [styles.add, pressed && styles.pressed]} onPress={() => setAddingGroup((open) => !open)}>
          <Ionicons name="add" size={17} color={colors.inInk} accessible={false} />
          <Text style={styles.addLabel}>Add group</Text>
        </Pressable>
      </View>
      {addingGroup ? (
        <View style={styles.menu}>
          {groupActions.map(({ label, icon, href }) => (
            <Pressable key={href} accessibilityRole="button" accessibilityLabel={label}
              style={({ pressed }) => [styles.menuAction, pressed && styles.pressed]}
              onPress={() => { setAddingGroup(false); router.push(href); }}>
              <Ionicons name={icon} size={19} color={colors.inInk} accessible={false} />
              <Text style={textStyles.strong}>{label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {groups.length ? <GroupList groups={groups} upcoming={upcoming} viewerId={viewerId} /> : (
        <Card>
          <Text style={textStyles.cardTitle}>{state.groups.length ? 'No matching groups' : 'No groups yet'}</Text>
          <Hint>{state.groups.length ? 'Try a different group name or court.' : 'Create a group or join one to start playing.'}</Hint>
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { paddingBottom: 0 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: 14, paddingTop: 8, paddingBottom: 24 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  search: {
    flexGrow: 1, flexShrink: 1, flexBasis: 156, flexDirection: 'row', alignItems: 'center', gap: 8,
    minHeight: 46, paddingStart: 11, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
    borderRadius: 14, backgroundColor: colors.card,
  },
  input: { flex: 1, minWidth: 0, minHeight: 44, paddingEnd: 4, paddingVertical: 8, color: colors.ink, fontSize: 15 },
  clear: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  add: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, borderRadius: 14, backgroundColor: colors.inSoft },
  addLabel: { ...textStyles.strong, color: colors.inInk, fontSize: 14 },
  menu: { padding: 4, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.card },
  menuAction: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, borderRadius: 12, paddingHorizontal: 10 },
  pressed: { opacity: 0.7 },
});
