import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateGoalProbability,
  simulateGoals,
  splitSavingsShares,
  monthsUntil,
} from "../src/lib/probability.ts";

const base = { monthlyIncome: 4000, monthlySpending: 3000, currentSavings: 1000, goalAmount: 10000, monthsToGoal: 12 };

test("same inputs give the same probability (seeded, no render jitter)", () => {
  assert.deepEqual(calculateGoalProbability(base), calculateGoalProbability(base));
});

test("probability rises with more savings and stays within 1..99", () => {
  const tight = calculateGoalProbability({ ...base, monthlySpending: 3500 });
  const easy = calculateGoalProbability({ ...base, monthlySpending: 2000 });
  assert.ok(easy.probability > tight.probability);
  for (const r of [tight, easy]) assert.ok(r.probability >= 1 && r.probability <= 99);
});

test("degenerate inputs never produce NaN or Infinity", () => {
  const cases = [
    { ...base, monthsToGoal: 0 },
    { ...base, monthsToGoal: -5 },
    { ...base, monthsToGoal: NaN },
    { ...base, goalAmount: 0 },
    { ...base, monthlyIncome: NaN, monthlySpending: Infinity },
    { ...base, currentSavings: -500 },
    { ...base, monthsToGoal: 100000 },
  ];
  for (const input of cases) {
    const r = calculateGoalProbability(input);
    for (const [key, value] of Object.entries(r)) {
      assert.ok(Number.isFinite(value), `${key} for ${JSON.stringify(input)}`);
    }
  }
});

test("a goal already reached reports the maximum, not 100% certainty", () => {
  assert.equal(calculateGoalProbability({ ...base, currentSavings: 20000 }).probability, 99);
});

test("savings are split across goals instead of counted twice", () => {
  assert.deepEqual(splitSavingsShares([300, 100]), [0.75, 0.25]);
  assert.deepEqual(splitSavingsShares([0, 0]), [0.5, 0.5]);
  assert.deepEqual(splitSavingsShares([]), []);

  const goal = { currentSavings: 0, goalAmount: 9000, monthsToGoal: 12, savingsShare: 1 };
  const alone = simulateGoals([goal], 4000, 3000).perGoal[0];
  const shared = simulateGoals([{ ...goal, savingsShare: 0.5 }, { ...goal, savingsShare: 0.5 }], 4000, 3000);
  assert.ok(shared.perGoal[0] < alone, "half the savings should lower the odds");
  assert.ok(shared.allGoals <= Math.min(...shared.perGoal));
});

test("monthsUntil counts calendar months in local time", () => {
  const today = new Date(2026, 11, 9); // 9 Dec 2026
  assert.equal(monthsUntil(new Date(2026, 11, 31), today), 1);
  assert.equal(monthsUntil(new Date(2027, 0, 5), today), 1);
  assert.equal(monthsUntil(new Date(2027, 0, 20), today), 2);
  assert.equal(monthsUntil(new Date(2027, 11, 9), today), 12);
  assert.equal(monthsUntil(new Date(2020, 0, 1), today), 1);
  assert.equal(monthsUntil(new Date("bad"), today), 1);
});

test("trailingMonthlyAverage divides by the history actually covered", async () => {
  const { trailingMonthlyAverage } = await import("../src/lib/probability.ts");
  const today = new Date(2026, 11, 9);
  const daysAgo = (n: number) => new Date(today.getTime() - n * 86400000);
  assert.equal(trailingMonthlyAverage([], today), 0);
  // one paycheck 3 days ago: one month of history, not a third of a month
  assert.equal(trailingMonthlyAverage([{ date: daysAgo(3), amount: 3000 }], today), 3000);
  // three monthly paychecks: average of 3000
  const three = [10, 40, 70].map((d) => ({ date: daysAgo(d), amount: 3000 }));
  assert.ok(Math.abs(trailingMonthlyAverage(three, today) - 3000 * 3 / (70 / 30.44)) < 1e-6);
  // older than 90 days is ignored; negative amounts count by size
  assert.equal(trailingMonthlyAverage([{ date: daysAgo(120), amount: 999 }, { date: daysAgo(1), amount: -50 }], today), 50);
});
