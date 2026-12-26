import { router } from 'expo-router';
import { Banknote, Clock, Gift, Heart, Undo2, type LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AnimatedPressable,
  BackHeader,
  Button,
  Cutout,
  EmptyState,
  IconButton,
  PopIn,
  Skeleton,
  Text,
} from '@/components/ui';
import type { PlacementReceipt } from '@/features/items/mutations';
import { useCurrentDay } from '@/features/today/useCurrentDay';
import { useTheme } from '@/theme/ThemeProvider';
import { springs, type ColorToken } from '@/theme/tokens';

import { DeckCard } from './DeckCard';
import { applyDecision, undoDecision, useDeclutterQueue, type DeckPiece } from './decisions';
import {
  currentId,
  decide,
  ROUND_SIZE,
  startRound,
  summaryLine,
  tally,
  undoLast,
  type Decision,
  type Round,
} from './queue';

const DECISIONS: { key: Decision; label: string; dot: ColorToken }[] = [
  { key: 'keep', label: 'Keep', dot: 'accentSecondary' },
  { key: 'donate', label: 'Donate', dot: 'accent' },
  { key: 'sell', label: 'Sell', dot: 'warning' },
  { key: 'later', label: 'Later', dot: 'faint' },
];

const CARD_MAX_H = 470;
/** Room under the card for the two peeking out behind it. */
const PEEK = 36;

function ActionButton({
  label,
  hint,
  icon: Icon,
  size,
  tone,
  onPress,
}: {
  label: string;
  hint: string;
  icon: LucideIcon;
  size: number;
  tone: 'keep' | ColorToken;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const filled = tone === 'keep';
  return (
    <AnimatedPressable
      accessibilityLabel={label}
      accessibilityHint={hint}
      // The decision itself has a haptic.
      haptic="none"
      onPress={onPress}
      scaleTo={0.9}
      className="items-center gap-1.5"
      style={{ minWidth: 64 }}
    >
      <View
        className={['items-center justify-center rounded-pill', filled ? '' : 'border border-line-strong'].join(' ')}
        style={{ width: size, height: size, backgroundColor: filled ? colors.accentSecondary : colors.surface }}
      >
        <Icon
          size={size > 60 ? 26 : 22}
          color={filled ? colors.onAccentSecondary : colors[tone]}
          fill={filled ? colors.onAccentSecondary : 'transparent'}
          strokeWidth={1.8}
        />
      </View>
      <Text variant="caption" weight="semibold" tone="ink">
        {label}
      </Text>
    </AnimatedPressable>
  );
}

function Tallies({ round }: { round: Round }) {
  const { colors } = useTheme();
  const counts = tally(round);
  return (
    <View className="flex-row flex-wrap gap-1.5">
      {DECISIONS.map((d) => (
        // A new key pops the pill whose count just changed.
        <PopIn key={`${d.key}:${counts[d.key]}`} from={0.86}>
          <View
            className="h-7 flex-row items-center gap-1.5 rounded-pill border border-line bg-surface px-2.5"
            accessible
            accessibilityLabel={`${d.label}, ${counts[d.key]}`}
          >
            <View className="h-2 w-2 rounded-pill" style={{ backgroundColor: colors[d.dot] }} />
            <Text variant="caption" weight="semibold" tone="ink">
              {d.label} {counts[d.key]}
            </Text>
          </View>
        </PopIn>
      ))}
    </View>
  );
}

function Bag({ title, pieces }: { title: string; pieces: readonly DeckPiece[] }) {
  if (pieces.length === 0) return null;
  return (
    <View className="mt-5">
      <Text variant="eyebrow">{title}</Text>
      <View className="mt-2.5 flex-row flex-wrap gap-1.5">
        {pieces.map((p) => (
          <View
            key={p.id}
            accessible
            accessibilityLabel={p.name}
            className="items-center justify-center rounded-[14px] bg-surface-tinted"
            style={{ width: 52, height: 56 }}
          >
            <Cutout uri={p.thumbUri} width={38} height={42} />
          </View>
        ))}
      </View>
    </View>
  );
}

function Summary({
  round,
  pieces,
  waiting,
  onNext,
}: {
  round: Round;
  pieces: ReadonlyMap<string, DeckPiece>;
  waiting: number;
  onNext: () => void;
}) {
  const insets = useSafeAreaInsets();
  const counts = tally(round);
  const chosen = (decision: Decision) =>
    round.made.filter((m) => m.decision === decision).flatMap((m) => pieces.get(m.id) ?? []);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/me'));
  const notes = [
    counts.keep > 0 ? 'Kept pieces won’t come up again for 90 days.' : null,
    counts.donate + counts.sell > 0 ? 'Donated and sold ones are under Me, in Donated & sold.' : null,
    counts.later > 0 ? 'The ones for later stay on the list.' : null,
  ].filter(Boolean);
  return (
    <View className="flex-1">
      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 20, paddingBottom: 24 }}>
        <PopIn from={0.92}>
          <View
            className="rounded-[30px] border border-line bg-surface px-[22px] py-6"
            accessibilityLiveRegion="polite"
          >
            <Text variant="eyebrow" tone="success">
              All sorted
            </Text>
            <Text variant="display2" className="mt-2" accessibilityRole="header">
              {summaryLine(round)}
            </Text>
            <View className="mt-5 flex-row gap-2">
              {DECISIONS.map((d) => (
                <View
                  key={d.key}
                  accessible
                  accessibilityLabel={`${d.label}, ${counts[d.key]}`}
                  className="flex-1 items-center rounded-[16px] bg-surface-tinted px-1 py-3"
                >
                  <Text variant="display3">{counts[d.key]}</Text>
                  <Text variant="caption" weight="semibold">
                    {d.label}
                  </Text>
                </View>
              ))}
            </View>
            <Bag title="Donate bag" pieces={chosen('donate')} />
            <Bag title="To sell" pieces={chosen('sell')} />
            <Text variant="bodySm" tone="muted" className="mt-5">
              {notes.join(' ')}
            </Text>
          </View>
        </PopIn>
      </ScrollView>
      <View className="flex-row gap-2.5 px-6" style={{ paddingBottom: insets.bottom + 16 }}>
        {waiting > 0 ? (
          <>
            <Button label="Done" variant="secondary" className="flex-1" onPress={close} />
            <Button label={`Next ${Math.min(waiting, ROUND_SIZE)}`} className="flex-1" onPress={onNext} />
          </>
        ) : (
          <Button label="Done" fullWidth className="flex-1" onPress={close} />
        )}
      </View>
    </View>
  );
}

function RoundView({
  dealt,
  waiting,
  now,
  onNext,
}: {
  /** This round's pieces, as they were when it was dealt. */
  dealt: readonly DeckPiece[];
  waiting: number;
  now: Date;
  /** Ends the round, with the pieces left for later. */
  onNext: (later: string[]) => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const [state, setState] = useState<{ round: Round; receipts: PlacementReceipt[] }>(() => ({
    round: startRound(dealt.map((p) => p.id)),
    receipts: [],
  }));
  const [space, setSpace] = useState(0);
  const lift = useSharedValue(0);
  /** Decided but maybe not rendered yet, so a swipe and a tap can't both count. */
  const settled = useRef(new Set<string>());
  const { round, receipts } = state;
  const made = round.made.length;
  const finished = currentId(round) === null;
  const byId = new Map(dealt.map((p) => [p.id, p]));

  // The cards behind step forward as the lift that previewed it eases off.
  useEffect(() => {
    lift.set(withSpring(0, springs.gentle));
  }, [lift, made]);

  const onDecide = (id: string, decision: Decision) => {
    if (currentId(round) !== id || settled.current.has(id)) return;
    settled.current.add(id);
    const receipt = applyDecision(id, decision);
    setState((s) => ({ round: decide(s.round, id, decision), receipts: [...s.receipts, receipt] }));
  };
  const onUndo = () => {
    const { undone, round: before } = undoLast(round);
    if (!undone) return;
    undoDecision(receipts[receipts.length - 1] ?? []);
    settled.current.delete(undone.id);
    setState({ round: before, receipts: receipts.slice(0, -1) });
  };
  const top = currentId(round);
  const act = (decision: Decision) => {
    if (top) onDecide(top, decision);
  };

  const cardW = Math.min(screenWidth - 56, 420);
  const cardH = Math.min(CARD_MAX_H, space - PEEK);
  const near = round.ids.map((id, i) => ({ id, depth: i - made })).filter((c) => c.depth >= -1 && c.depth <= 2);

  return (
    <View className="flex-1">
      <BackHeader
        title="Declutter"
        trailing={
          <IconButton
            icon={Undo2}
            accessibilityLabel="Undo the last decision"
            disabled={made === 0}
            style={{ opacity: made === 0 ? 0.35 : 1 }}
            haptic="none"
            onPress={onUndo}
          />
        }
      />
      <View className="gap-2.5 px-5 pt-3">
        <Text variant="caption" weight="semibold" accessibilityLiveRegion="polite">
          Unworn for 90+ days · {finished ? 'done for now' : `${made + 1} of ${round.ids.length}`}
          {!finished && waiting > 0 ? ` · ${waiting} more after these` : ''}
        </Text>
        <View className="flex-row gap-1" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {round.ids.map((id, i) => (
            <View
              key={id}
              className={['h-1 flex-1 rounded-pill', i < made ? 'bg-ink' : i === made ? 'bg-accent' : ''].join(' ')}
              style={i > made ? { backgroundColor: colors.surfaceTintedStrong } : undefined}
            />
          ))}
        </View>
        {finished ? null : <Tallies round={round} />}
      </View>
      {finished ? (
        <Summary
          round={round}
          pieces={byId}
          waiting={waiting}
          onNext={() => onNext(round.made.filter((m) => m.decision === 'later').map((m) => m.id))}
        />
      ) : (
        <>
          <View
            className="mt-4 flex-1 items-center"
            style={{ zIndex: 1 }}
            onLayout={(e) => setSpace(e.nativeEvent.layout.height)}
          >
            {space > 0
              ? near.map(({ id, depth }) => {
                  const piece = byId.get(id);
                  return piece ? (
                    <DeckCard
                      key={id}
                      piece={piece}
                      depth={depth}
                      decision={round.made.find((m) => m.id === id)?.decision ?? null}
                      width={cardW}
                      height={cardH}
                      now={now}
                      lift={lift}
                      onDecide={onDecide}
                    />
                  ) : null;
                })
              : null}
          </View>
          <View className="flex-row items-end justify-between px-6 pt-3" style={{ paddingBottom: insets.bottom + 12 }}>
            <ActionButton
              label="Donate"
              hint="Moves it to Donated & sold"
              icon={Gift}
              size={64}
              tone="accentText"
              onPress={() => act('donate')}
            />
            <ActionButton
              label="Sell"
              hint="Moves it to Donated & sold"
              icon={Banknote}
              size={54}
              tone="warning"
              onPress={() => act('sell')}
            />
            <ActionButton
              label="Later"
              hint="Leaves it on the list"
              icon={Clock}
              size={54}
              tone="ink"
              onPress={() => act('later')}
            />
            <ActionButton
              label="Keep"
              hint="It won’t come up again for 90 days"
              icon={Heart}
              size={64}
              tone="keep"
              onPress={() => act('keep')}
            />
          </View>
        </>
      )}
    </View>
  );
}

/** Declutter (Declutter.dc.html): forgotten pieces, one card at a time. */
export function DeclutterScreen() {
  const insets = useSafeAreaInsets();
  const now = useCurrentDay();
  const { queue, loaded } = useDeclutterQueue(now);
  const [later, setLater] = useState<ReadonlySet<string>>(new Set());
  const [dealt, setDealt] = useState<readonly DeckPiece[] | null>(null);

  // A round is dealt once: pieces that are decided leave the live queue, not the deck.
  if (loaded && dealt === null) setDealt(queue.slice(0, ROUND_SIZE));
  const inRound = new Set(dealt?.map((p) => p.id));
  const waiting = queue.filter((p) => !inRound.has(p.id) && !later.has(p.id));

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top + 8 }}>
      {dealt === null ? (
        <>
          <BackHeader title="Declutter" />
          <View className="px-7 pt-20" accessibilityLabel="Loading">
            <Skeleton height={440} radius={30} />
          </View>
        </>
      ) : dealt.length === 0 ? (
        <>
          <BackHeader title="Declutter" />
          <View className="px-5 pt-8">
            <EmptyState
              title="Nothing to review"
              body="Pieces turn up here when they’ve hung unworn for 90 days. Right now everything’s earning its hanger."
              actionLabel="Back to Me"
              onAction={() => (router.canGoBack() ? router.back() : router.replace('/me'))}
            />
          </View>
        </>
      ) : (
        <RoundView
          key={dealt[0]!.id}
          dealt={dealt}
          waiting={waiting.length}
          now={now}
          onNext={(left) => {
            setLater(new Set([...later, ...left]));
            setDealt(waiting.slice(0, ROUND_SIZE));
          }}
        />
      )}
    </View>
  );
}
