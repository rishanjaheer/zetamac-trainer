// Question generation.
// Standard (Zetamac-style) ranges:
//   +  : (2–100) + (2–100)
//   −  : addition in reverse
//   ×  : (2–12) × (2–100)
//   ÷  : multiplication in reverse
//
// Every question belongs to a "bucket" (a question type). Training mode tracks
// how long each bucket takes and asks slow buckets more often.

const OPS = ['add', 'sub', 'mul', 'div'];
const SYMBOL = { add: '+', sub: '−', mul: '×', div: '÷' };
const OP_NAME = { add: 'Addition', sub: 'Subtraction', mul: 'Multiplication', div: 'Division' };

const rand = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));

function bucketsFor(op) {
  if (op === 'add') return ['add:carry', 'add:nocarry'];
  if (op === 'sub') return ['sub:borrow', 'sub:noborrow'];
  const out = [];
  for (let n = 2; n <= 12; n++) out.push(`${op}:${n}`);
  return out;
}

function bucketLabel(bucket) {
  const [op, kind] = bucket.split(':');
  if (op === 'add') return kind === 'carry' ? 'Addition, with carry' : 'Addition, no carry';
  if (op === 'sub') return kind === 'borrow' ? 'Subtraction, with borrow' : 'Subtraction, no borrow';
  return `${OP_NAME[op]} ${SYMBOL[op]} ${kind}`;
}

// Build a question from an op and two "base" numbers:
//   add/sub use a, b in 2–100; mul/div use a in 2–12 (small factor), b in 2–100.
function makeQuestion(op, a, b) {
  let text, answer, bucket;
  if (op === 'add') {
    text = `${a} + ${b}`;
    answer = a + b;
    bucket = (a % 10) + (b % 10) >= 10 ? 'add:carry' : 'add:nocarry';
  } else if (op === 'sub') {
    const sum = a + b;
    text = `${sum} − ${a}`;
    answer = b;
    bucket = (sum % 10) < (a % 10) ? 'sub:borrow' : 'sub:noborrow';
  } else if (op === 'mul') {
    text = `${a} × ${b}`;
    answer = a * b;
    bucket = `mul:${a}`;
  } else {
    text = `${a * b} ÷ ${a}`;
    answer = b;
    bucket = `div:${a}`;
  }
  return { op, a, b, text, answer, bucket, key: `${op}|${a}|${b}` };
}

function baseNumbers(op) {
  if (op === 'add' || op === 'sub') return [rand(2, 100), rand(2, 100)];
  return [rand(2, 12), rand(2, 100)];
}

// Uniform random question, exactly like the standard game.
function randomQuestion(ops) {
  const op = ops[rand(0, ops.length - 1)];
  const [a, b] = baseNumbers(op);
  return makeQuestion(op, a, b);
}

// Random question that falls in a specific bucket.
function questionForBucket(bucket) {
  const [op, kind] = bucket.split(':');
  if (op === 'mul' || op === 'div') return makeQuestion(op, Number(kind), rand(2, 100));
  for (;;) {
    const [a, b] = baseNumbers(op);
    const q = makeQuestion(op, a, b);
    if (q.bucket === bucket) return q;
  }
}
