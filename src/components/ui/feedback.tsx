import { useContext, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import type { IconName } from '../../icons';
import { radius, space, type Tone } from '../../theme';
import { useTheme } from '../../use-theme';
import { Toast } from '../motion';
import { curve, shared, ios, SurfaceContext, useAnnounce } from './base';
import { Button } from './buttons';
import { Stack, useScrollStyle, Screen } from './layout';
import { Text, Icon } from './text';

const noticeIcons: Record<Tone, IconName> = {
  success: 'checkmark-circle', warning: 'warning', danger: 'alert-circle', neutral: 'information-circle',
};

export function Notice({ title, children, tone = 'neutral', action }: { title?: string; children?: ReactNode; tone?: Tone; action?: ReactNode }) {
  useAnnounce([title, typeof children === 'string' ? children : ''].filter(Boolean).join('. '));
  const { colors, tones } = useTheme();
  const nested = useContext(SurfaceContext);
  const plain = tone === 'neutral' && !nested;
  return (
    <View style={[fixed.notice, { backgroundColor: plain ? colors.surface : tones[tone].soft }]}>
      <View style={fixed.noticeBody} role={tone === 'danger' ? 'alert' : 'status'} aria-live={tone === 'danger' ? 'assertive' : 'polite'}>
        <Icon name={noticeIcons[tone]} color={tone === 'neutral' ? colors.tint : tones[tone].ink} />
        <Stack gap={2} style={shared.cell}>
          {title ? <Text variant="subheadStrong">{title}</Text> : null}
          {children ? <Text variant="subhead" color={title ? 'secondary' : 'primary'}>{children}</Text> : null}
        </Stack>
      </View>
      {action ? <SurfaceContext.Provider value>{action}</SurfaceContext.Provider> : null}
    </View>
  );
}

export function Flash({ text, tone = 'neutral' }: { text: string; tone?: Tone }) {
  return text ? <Toast key={text}><Notice tone={tone}>{text}</Notice></Toast> : null;
}

export function Loading({ label = 'Loading', full }: { label?: string; full?: boolean }) {
  const { colors } = useTheme();
  const spinner = (
    <View style={fixed.loading}>
      <ActivityIndicator accessibilityLabel={label} color={ios ? undefined : colors.tint} />
    </View>
  );
  return full ? <Screen style={fixed.center}>{spinner}</Screen> : spinner;
}

/** Modeled on the system content-unavailable view: a symbol and words, with no box around them. */
export function EmptyState({ icon = 'file-tray-outline', title, message, children, plain }: {
  icon?: IconName; title: string; message?: string; children?: ReactNode; plain?: boolean;
}) {
  return (
    <SurfaceContext.Provider value={false}>
      <View style={fixed.empty}>
        <Icon name={icon} size="hero" />
        <Stack gap={4}>
          <Text variant="title3" heading={plain ? 1 : 3} align="center">{title}</Text>
          {message ? <Text variant="subhead" color="secondary" align="center">{message}</Text> : null}
        </Stack>
        {children ? <View style={fixed.emptyActions}>{children}</View> : null}
      </View>
    </SurfaceContext.Provider>
  );
}

/** A whole screen that explains why content is unavailable. */
export function MessageScreen(props: Omit<ComponentProps<typeof EmptyState>, 'plain'> & { safeTop?: boolean }) {
  const { safeTop, ...rest } = props;
  const content = useScrollStyle('narrow');
  return (
    <Screen safeTop={safeTop}>
      <ScrollView contentContainerStyle={[content, fixed.centered]} contentInsetAdjustmentBehavior={safeTop ? 'never' : 'automatic'}>
        <EmptyState {...rest} plain />
      </ScrollView>
    </Screen>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Stack gap={12}>
      <Notice tone="danger">{message}</Notice>
      <Button label="Try again" variant="secondary" icon="refresh" onPress={onRetry} />
    </Stack>
  );
}

const fixed = StyleSheet.create({
  center: { justifyContent: 'center' },
  centered: { flexGrow: 1, justifyContent: 'center' },
  notice: { ...curve, borderRadius: radius.large, padding: space[16], gap: space[12] },
  noticeBody: { flexDirection: 'row', alignItems: 'flex-start', gap: space[12] },
  loading: { paddingVertical: space[24], alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: space[12], paddingVertical: space[32], paddingHorizontal: space[24] },
  emptyActions: { alignSelf: 'stretch', gap: space[12], paddingTop: space[8] },
});
