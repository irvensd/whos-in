import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, type PressableProps, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Animated, { cubicBezier, Easing, FadeIn, FadeOut, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { motion, opacity } from '../theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const easeOut = Easing.bezier(...motion.easeOut);
const cssEaseOut = cubicBezier(...motion.easeOut);
const transition = { transitionProperty: ['transform', 'opacity', 'backgroundColor'], transitionDuration: motion.press, transitionTimingFunction: cssEaseOut };
const retention = { top: 16, bottom: 16, left: 16, right: 16 };

/* ---------- Haptics. One per meaningful event, always alongside a visible change. ---------- */

const quiet = () => undefined;
const canBuzz = Platform.OS !== 'web';

export const haptic = {
  select: () => { if (canBuzz) Haptics.selectionAsync().catch(quiet); },
  tap: () => { if (canBuzz) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(quiet); },
  success: () => { if (canBuzz) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(quiet); },
  error: () => { if (canBuzz) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(quiet); },
};

/* ---------- Press feedback ---------- */

/** A pressable that gives slightly under the finger. With Reduce Motion it dims instead. */
export function Springy({ style, pressedStyle, feedback = 'scale', children, onPressIn, onPressOut, ...props }: Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  pressedStyle?: StyleProp<ViewStyle>;
  feedback?: 'scale' | 'fade';
  children?: ReactNode;
}) {
  const [pressed, setPressed] = useState(false);
  const reduced = useReducedMotion();
  const scale = feedback === 'scale' && !reduced;
  return (
    <AnimatedPressable
      pressRetentionOffset={retention}
      {...props}
      onPressIn={(event) => { setPressed(true); onPressIn?.(event); }}
      onPressOut={(event) => { setPressed(false); onPressOut?.(event); }}
      style={[
        transition as object,
        style,
        scale ? { transform: [{ scale: pressed ? motion.pressScale : 1 }] } : pressed ? { opacity: opacity.pressed } : null,
        pressed ? pressedStyle : null,
      ]}
    >
      {children}
    </AnimatedPressable>
  );
}

/* ---------- Entering ---------- */

const fadeIn = FadeIn.duration(motion.enter).easing(easeOut).reduceMotion(ReduceMotion.Never);
const fadeOut = FadeOut.duration(motion.exit).easing(easeOut).reduceMotion(ReduceMotion.Never);

/** Content that appears in place after a tap. */
export function Reveal({ children, ...props }: ViewProps & { children?: ReactNode }) {
  return <Animated.View entering={fadeIn} {...props}>{children}</Animated.View>;
}

/** A short-lived message. */
export function Toast({ children, ...props }: ViewProps & { children?: ReactNode }) {
  return <Animated.View entering={fadeIn} exiting={fadeOut} {...props}>{children}</Animated.View>;
}

/** True once a view has been on screen, so opening it stays still and later arrivals animate. */
export function useSettled() {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return settled;
}

/** Springs a newly added item into place. */
export function Pop({ animate, children, style }: { animate: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const [play] = useState(animate);
  const progress = useSharedValue(play ? 0 : 1);
  useEffect(() => {
    if (!play) return;
    progress.set(reduced
      ? withTiming(1, { duration: motion.state, easing: easeOut, reduceMotion: ReduceMotion.Never })
      : withSpring(1, motion.pop));
  }, [play, progress, reduced]);
  const animated = useAnimatedStyle(() => {
    const value = progress.get();
    return { opacity: Math.min(1, value * 1.5), transform: [{ scale: reduced ? 1 : 0.6 + 0.4 * value }] };
  });
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

/** The sliding thumb behind a segmented choice. */
export function Thumb({ index, count, inset, style }: { index: number; count: number; inset: number; style?: StyleProp<ViewStyle> }) {
  const [width, setWidth] = useState(0);
  const reduced = useReducedMotion();
  const offset = useSharedValue(0);
  const placed = useRef(false);
  const step = width / Math.max(count, 1);
  useEffect(() => {
    if (!step) return;
    const target = Math.max(index, 0) * step;
    if (!placed.current || reduced) offset.set(target);
    else offset.set(withSpring(target, motion.spring));
    placed.current = true;
  }, [index, offset, reduced, step]);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));
  return (
    <Animated.View pointerEvents="none" onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ position: 'absolute', top: inset, bottom: inset, left: inset, right: inset }}>
      {step && index >= 0 ? <Animated.View style={[style, { width: step, height: '100%' }, animated]} /> : null}
    </Animated.View>
  );
}

/** Turns a chevron to show that a row is open. */
export function Turn({ on, children }: { on: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <Animated.View style={[
      { transform: [{ rotate: on ? '180deg' : '0deg' }] },
      reduced ? null : ({ transitionProperty: 'transform', transitionDuration: motion.state, transitionTimingFunction: cssEaseOut } as object),
    ]}>
      {children}
    </Animated.View>
  );
}
