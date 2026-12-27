import { buildDemoPlan } from '@/db/seed/demo-plan';
import { addDays } from '@/lib/dates';

import {
  currentId,
  decide,
  declutterQueue,
  isForgotten,
  ROUND_SIZE,
  snoozeUntil,
  startRound,
  summaryLine,
  swipeDecision,
  tally,
  undoLast,
  type ForgettableItem,
} from './queue';

const NOW = new Date(2026, 9, 15, 9);
const ago = (d: number) => addDays(NOW, -d);
const item = (over: Partial<ForgettableItem> = {}): ForgettableItem => ({
  status: 'in_wardrobe',
  lastWornAt: ago(120),
  createdAt: ago(300),
  snoozedUntil: null,
  ...over,
});

describe('who comes up', () => {
  it('takes pieces unworn for 90 days or more', () => {
    expect(isForgotten(item({ lastWornAt: ago(90) }), NOW)).toBe(true);
    expect(isForgotten(item({ lastWornAt: ago(89) }), NOW)).toBe(false);
  });

  it('takes never-worn pieces only once they are over 90 days old', () => {
    expect(isForgotten(item({ lastWornAt: null, createdAt: ago(91) }), NOW)).toBe(true);
    expect(isForgotten(item({ lastWornAt: null, createdAt: ago(90) }), NOW)).toBe(false);
  });

  it('counts calendar days, not hours', () => {
    const lateEvening = new Date(2026, 6, 17, 23, 30); // 90 days before, at night
    expect(isForgotten(item({ lastWornAt: lateEvening }), NOW)).toBe(true);
  });

  it.each(['worn', 'laundry', 'dry_cleaner', 'lent', 'storage', 'archived'] as const)('leaves out %s', (status) => {
    expect(isForgotten(item({ status }), NOW)).toBe(false);
  });

  it('puts the longest forgotten first', () => {
    const a = item({ lastWornAt: ago(100) });
    const b = item({ lastWornAt: null, createdAt: ago(200) });
    const c = item({ lastWornAt: ago(150) });
    expect(declutterQueue([a, b, c], NOW)).toEqual([b, c, a]);
  });

  it('finds the demo wardrobe’s forgotten pieces', () => {
    const plan = buildDemoPlan(NOW);
    const deck = declutterQueue(
      plan.items.map((i) => ({ ...i, snoozedUntil: null })),
      NOW,
    );
    expect(deck.length).toBeGreaterThanOrEqual(3);
    for (const i of deck) expect(i.status).toBe('in_wardrobe');
  });
});

describe('keeping', () => {
  it('snoozes for 90 days, then the piece comes back', () => {
    const kept = item({ snoozedUntil: snoozeUntil(NOW) });
    expect(isForgotten(kept, NOW)).toBe(false);
    expect(isForgotten(kept, addDays(NOW, 89))).toBe(false);
    expect(isForgotten(kept, addDays(NOW, 90))).toBe(true);
  });
});

describe('swipes', () => {
  it('reads the four directions past their thresholds', () => {
    expect(swipeDecision(101, 0)).toBe('keep');
    expect(swipeDecision(-101, 20)).toBe('donate');
    expect(swipeDecision(0, -111)).toBe('sell');
    expect(swipeDecision(30, 111)).toBe('later');
    expect(swipeDecision(99, 0)).toBeNull();
    expect(swipeDecision(0, -109)).toBeNull();
  });

  it('follows the dominant axis and counts a flick', () => {
    expect(swipeDecision(120, -115)).toBe('keep');
    expect(swipeDecision(40, 0, 900, 0)).toBe('keep');
    expect(swipeDecision(40, 0, -1500, 0)).toBe('donate');
  });
});

describe('a round', () => {
  it('deals at most ten and tallies decisions', () => {
    const ids = Array.from({ length: 14 }, (_, i) => `i${i}`);
    let round = startRound(ids);
    expect(round.ids).toHaveLength(ROUND_SIZE);
    round = decide(round, 'i0', 'keep');
    round = decide(round, 'i1', 'donate');
    round = decide(round, 'i1', 'sell'); // already gone
    expect(currentId(round)).toBe('i2');
    expect(tally(round)).toEqual({ keep: 1, donate: 1, sell: 0, later: 0 });
  });

  it('undoes the last decision only', () => {
    let round = startRound(['a', 'b']);
    expect(undoLast(round).undone).toBeNull();
    round = decide(decide(round, 'a', 'keep'), 'b', 'sell');
    expect(currentId(round)).toBeNull();
    const back = undoLast(round);
    expect(back.undone).toEqual({ id: 'b', decision: 'sell' });
    expect(currentId(back.round)).toBe('b');
  });

  it('sums up in a sentence', () => {
    let round = startRound(['a', 'b']);
    round = decide(round, 'a', 'keep');
    expect(summaryLine(round)).toBe('One decision, and everything stays.');
    round = decide(round, 'b', 'donate');
    expect(summaryLine(round)).toBe('Two decisions, one fewer piece to look past.');
  });
});
