// Goal probability: Monte Carlo over monthly income and spending.
// Each month draws income and spending from normal distributions around the user's
// recent figures; a goal succeeds in a trial if its saved amount reaches the target by
// its deadline. Draws come from a seeded PRNG, so the same inputs always give the same
// number (no jitter between renders).

export interface ProbabilityInput {
  monthlyIncome: number;
  monthlySpending: number;
  currentSavings: number;
  goalAmount: number;
  monthsToGoal: number;
  /** Fraction of monthly net savings that goes to this goal (0..1). Default 1. */
  savingsShare?: number;
}

export interface ProbabilityResult {
  probability: number;
  monthlyShortfall: number;
  recommendedIncrease: number;
  projectedAmount: number;
}

export interface GoalSimulationInput {
  currentSavings: number;
  goalAmount: number;
  monthsToGoal: number;
  savingsShare: number;
}

const ITERATIONS = 1500;
const MAX_MONTHS = 600; // 50 years; longer horizons add cost, not information
const MIN_PROBABILITY = 1;
const MAX_PROBABILITY = 99; // a forecast never claims certainty

const finite = (value: unknown, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalDraw(rng: () => number): number {
  // Box–Muller; 1 - rng() keeps the log argument in (0, 1].
  const u = 1 - rng();
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Splits monthly net savings across goals in proportion to what each needs per month.
 * Returns one share per goal; shares sum to 1 (or are all 0 when there are no goals).
 */
export function splitSavingsShares(requiredMonthly: number[]): number[] {
  const required = requiredMonthly.map((r) => Math.max(0, finite(r)));
  const total = required.reduce((sum, r) => sum + r, 0);
  if (required.length === 0) return [];
  if (total <= 0) return required.map(() => 1 / required.length);
  return required.map((r) => r / total);
}

/**
 * Runs every goal through the same simulated months, so "all goals" reflects shared
 * income shocks instead of multiplying independent probabilities.
 */
export function simulateGoals(
  goals: GoalSimulationInput[],
  monthlyIncome: number,
  monthlySpending: number,
): { perGoal: number[]; allGoals: number } {
  const income = Math.max(0, finite(monthlyIncome));
  const spending = Math.max(0, finite(monthlySpending));
  const cleanGoals = goals.map((g) => ({
    current: finite(g.currentSavings),
    target: Math.max(0, finite(g.goalAmount)),
    months: clamp(Math.round(finite(g.monthsToGoal, 1)), 0, MAX_MONTHS),
    share: clamp(finite(g.savingsShare, 1), 0, 1),
  }));
  if (cleanGoals.length === 0) return { perGoal: [], allGoals: 0 };

  const incomeSd = Math.max(25, income * 0.08);
  const spendingSd = Math.max(25, spending * 0.1);
  const horizon = Math.max(...cleanGoals.map((g) => g.months));
  const rng = mulberry32(
    hashSeed(JSON.stringify([income, spending, cleanGoals.map((g) => [g.current, g.target, g.months, g.share])])),
  );

  const successes = new Array(cleanGoals.length).fill(0);
  let allSuccesses = 0;
  const saved = new Array(cleanGoals.length);

  for (let trial = 0; trial < ITERATIONS; trial++) {
    for (let i = 0; i < cleanGoals.length; i++) saved[i] = cleanGoals[i].current;

    for (let month = 0; month < horizon; month++) {
      const net = (income + normalDraw(rng) * incomeSd) - (spending + normalDraw(rng) * spendingSd);
      for (let i = 0; i < cleanGoals.length; i++) {
        if (month < cleanGoals[i].months) {
          // A bad month can draw down savings, but not below zero.
          saved[i] = Math.max(0, saved[i] + net * cleanGoals[i].share);
        }
      }
    }

    let all = true;
    for (let i = 0; i < cleanGoals.length; i++) {
      if (saved[i] >= cleanGoals[i].target) successes[i]++;
      else all = false;
    }
    if (all) allSuccesses++;
  }

  const toPercent = (count: number) => clamp((count / ITERATIONS) * 100, MIN_PROBABILITY, MAX_PROBABILITY);
  return { perGoal: successes.map(toPercent), allGoals: toPercent(allSuccesses) };
}

/** Probability and planning numbers for one goal. */
export function calculateGoalProbability(input: ProbabilityInput): ProbabilityResult {
  const income = Math.max(0, finite(input.monthlyIncome));
  const spending = Math.max(0, finite(input.monthlySpending));
  const current = finite(input.currentSavings);
  const target = Math.max(0, finite(input.goalAmount));
  const months = Math.max(1, Math.round(finite(input.monthsToGoal, 1)));
  const share = clamp(finite(input.savingsShare, 1), 0, 1);

  const contribution = (income - spending) * share;
  const requiredMonthly = Math.max(0, target - current) / months;
  const projectedAmount = current + Math.max(0, contribution) * months;

  const { perGoal } = simulateGoals(
    [{ currentSavings: current, goalAmount: target, monthsToGoal: months, savingsShare: share }],
    income,
    spending,
  );
  const probability = current >= target ? MAX_PROBABILITY : perGoal[0];

  // Extra per month that would cover the gap with a 10% buffer for bad months.
  const recommendedIncrease = probability < 75 ? Math.max(0, requiredMonthly * 1.1 - contribution) : 0;

  return {
    probability: Math.round(probability),
    monthlyShortfall: Math.max(0, requiredMonthly - Math.max(0, contribution)),
    recommendedIncrease: Math.round(recommendedIncrease),
    projectedAmount: Math.round(projectedAmount),
  };
}

/**
 * Whole calendar months from today until a goal's end date (local time), at least 1.
 */
export function monthsUntil(endDate: Date, today: Date = new Date()): number {
  if (!(endDate instanceof Date) || Number.isNaN(endDate.getTime())) return 1;
  let months = (endDate.getFullYear() - today.getFullYear()) * 12 + (endDate.getMonth() - today.getMonth());
  if (endDate.getDate() > today.getDate()) months += 1; // a partial month still counts as a month to save in
  return Math.max(1, months);
}

export function getProbabilityColor(probability: number): string {
  if (probability < 50) return "destructive";
  if (probability < 70) return "warning";
  return "success";
}

export function getProbabilityTextClass(probability: number): string {
  if (probability < 50) return "text-destructive";
  if (probability < 70) return "text-yellow-600 dark:text-yellow-500";
  return "text-success";
}

export function getProbabilityBgClass(probability: number): string {
  if (probability < 50) return "bg-destructive/10 border-destructive/20";
  if (probability < 70) return "bg-yellow-500/10 border-yellow-500/20";
  return "bg-success/10 border-success/20";
}

/**
 * Average monthly total of dated amounts over the last 90 days. Divides by the months of
 * history actually covered (1 to 3), so a new user's first paycheck is not spread over
 * three months, and day 2 of a month does not look like a month with no income.
 */
export function trailingMonthlyAverage(entries: { date: Date; amount: number }[], today: Date = new Date()): number {
  const DAY = 24 * 60 * 60 * 1000;
  const windowStart = today.getTime() - 90 * DAY;
  const recent = entries.filter((e) => {
    const t = e.date.getTime();
    return Number.isFinite(t) && t >= windowStart && t <= today.getTime();
  });
  if (recent.length === 0) return 0;
  const earliest = Math.min(...recent.map((e) => e.date.getTime()));
  const monthsCovered = clamp((today.getTime() - earliest) / DAY / 30.44, 1, 3);
  const total = recent.reduce((sum, e) => sum + Math.abs(finite(e.amount)), 0);
  return total / monthsCovered;
}
