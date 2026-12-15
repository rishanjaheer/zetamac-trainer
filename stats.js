// Per-bucket timing stats (saved in localStorage) and the adaptive picker
// used by training mode.

const STATS_KEY = 'zt-stats-v1';
const RUNS_KEY = 'zt-runs-v1';
const SKIP_PENALTY_MS = 10000; // a skipped question counts as at least this slow
const EMA_ALPHA = 0.3;         // how fast the running average follows new answers

const Stats = {
  data: JSON.parse(localStorage.getItem(STATS_KEY) || '{}'),

  get(bucket) { return this.data[bucket]; },

  record(bucket, ms, skipped) {
    const t = skipped ? Math.max(ms, SKIP_PENALTY_MS) : ms;
    const s = this.data[bucket] || { n: 0, ema: t, skips: 0 };
    s.ema = s.n === 0 ? t : s.ema * (1 - EMA_ALPHA) + t * EMA_ALPHA;
    s.n += 1;
    if (skipped) s.skips += 1;
    this.data[bucket] = s;
    localStorage.setItem(STATS_KEY, JSON.stringify(this.data));
  },

  reset() {
    this.data = {};
    localStorage.removeItem(STATS_KEY);
  },

  // Slowest buckets you have seen, slowest first.
  slowest(limit) {
    return Object.entries(this.data)
      .sort((a, b) => b[1].ema - a[1].ema)
      .slice(0, limit);
  },
};

const Runs = {
  all() { return JSON.parse(localStorage.getItem(RUNS_KEY) || '[]'); },
  add(score) {
    const runs = this.all();
    runs.push({ score, at: Date.now() });
    localStorage.setItem(RUNS_KEY, JSON.stringify(runs));
  },
  best() { return this.all().reduce((m, r) => Math.max(m, r.score), 0); },
};

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

function weightedPick(items, weights) {
  let r = Math.random() * weights.reduce((s, w) => s + w, 0);
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

// Adaptive question picker.
//  1. Pick an operation, weighted by how slow you are at it overall.
//  2. Inside that operation, pick a bucket, weighted by how slow it is
//     compared with the operation's average. Buckets you have never seen get a
//     boost so they get measured.
//  3. If you were slow on (or skipped) a specific question, it is asked again
//     3–6 questions later, so you retrieve that exact fact again soon.
class Trainer {
  constructor(ops) {
    this.ops = ops;
    this.requeue = []; // { q, due }
    this.count = 0;
    this.lastKey = null;
  }

  opAverage(op) {
    const seen = bucketsFor(op).map((b) => Stats.get(b)).filter(Boolean);
    return seen.length ? mean(seen.map((s) => s.ema)) : null;
  }

  next() {
    this.count += 1;
    const dueIdx = this.requeue.findIndex((r) => r.due <= this.count);
    if (dueIdx !== -1) {
      const { q } = this.requeue.splice(dueIdx, 1)[0];
      return { ...q, repeat: true };
    }

    const opAvgs = this.ops.map((op) => this.opAverage(op));
    const known = opAvgs.filter((x) => x !== null);
    const overall = known.length ? mean(known) : null;
    const opWeights = opAvgs.map((avg) =>
      avg === null || overall === null ? 1.5 : clamp((avg / overall) ** 1.5, 0.5, 3));
    const op = weightedPick(this.ops, opWeights);

    const buckets = bucketsFor(op);
    const opAvg = this.opAverage(op);
    const bWeights = buckets.map((b) => {
      const s = Stats.get(b);
      if (!s || opAvg === null) return 1.5;
      return clamp((s.ema / opAvg) ** 2, 0.3, 4);
    });

    let q;
    do { q = questionForBucket(weightedPick(buckets, bWeights)); }
    while (q.key === this.lastKey);
    this.lastKey = q.key;
    return q;
  }

  // Call after each answer, before Stats.record, so we compare against the old average.
  answered(q, ms, skipped) {
    const s = Stats.get(q.bucket);
    const slow = skipped || (s && s.n >= 2 && ms > 1.5 * s.ema);
    const repeats = q.repeats || 0;
    if (slow && repeats < 2) {
      this.requeue.push({ q: { ...q, repeats: repeats + 1 }, due: this.count + rand(3, 6) });
    }
  }
}
