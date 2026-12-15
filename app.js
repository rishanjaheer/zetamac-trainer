// UI and game loop for both modes.

const $ = (id) => document.getElementById(id);
const ALL_OPS = ['add', 'sub', 'mul', 'div'];
const FINAL_SECONDS = 120;

let game = null; // the current session

function show(screen) {
  for (const id of ['home', 'game', 'results']) $(id).classList.toggle('hidden', id !== screen);
}

const fmtTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const fmtSec = (ms) => (ms / 1000).toFixed(1) + 's';

// ---------- Home ----------

function renderHome() {
  const runs = Runs.final();
  $('best').textContent = runs.length
    ? `Best: ${Runs.best()} · Last: ${runs.slice(-5).map((r) => r.score).join(', ')}`
    : 'No runs yet';

  const slow = Stats.slowest(5);
  $('weak').innerHTML = slow.length
    ? `<h2>Your slowest question types</h2>
       <p class="muted">Average time per answer, from all of your sessions. Training mode asks these more often.</p>
       <ol>${slow.map(([b, s]) => `<li>${bucketLabel(b)}: ${fmtSec(s.ema)}</li>`).join('')}</ol>
       <button id="reset" class="link">Reset saved stats</button>`
    : '';
  if (slow.length) {
    $('reset').onclick = () => {
      if (confirm('Clear all saved timing stats?')) { Stats.reset(); renderHome(); }
    };
  }
  show('home');
}

$('duration').oninput = (e) => { $('dur-label').textContent = fmtTime(Number(e.target.value)); };

// ---------- Game ----------

function start(mode) {
  let ops = ALL_OPS;
  let seconds = FINAL_SECONDS;
  if (mode === 'training') {
    ops = [...document.querySelectorAll('.ops input:checked')].map((el) => el.value);
    if (!ops.length) { alert('Pick at least one operation.'); return; }
    seconds = Number($('duration').value);
  }

  game = {
    mode, ops, seconds,
    trainer: mode === 'training' ? new Trainer(ops) : null,
    score: 0,
    skips: 0,
    endAt: performance.now() + seconds * 1000,
    times: {}, // bucket -> [ms, ...] for this session
    q: null,
    shownAt: 0,
  };

  $('score').textContent = '0';
  $('time').textContent = seconds;
  $('mode-label').textContent = mode === 'final' ? 'Final run' : 'Training';
  $('hint').textContent = mode === 'training'
    ? 'Tab to skip · Esc to quit · ↺ means a repeat of one you were slow on'
    : 'Esc to quit';
  show('game');
  nextQuestion();
  $('answer').focus();
  game.timer = setInterval(tick, 100);
}

function nextQuestion() {
  const q = game.trainer ? game.trainer.next() : randomQuestion(game.ops);
  game.q = q;
  game.shownAt = performance.now();
  $('problem').textContent = q.text;
  $('problem').classList.toggle('repeat', !!q.repeat);
  $('answer').value = '';
}

function finishQuestion(skipped) {
  const ms = performance.now() - game.shownAt;
  const q = game.q;
  if (game.trainer) game.trainer.answered(q, ms, skipped);
  Stats.record(q.bucket, ms, skipped);
  (game.times[q.bucket] ||= []).push(skipped ? Math.max(ms, SKIP_PENALTY_MS) : ms);
  if (skipped) game.skips += 1;
  else $('score').textContent = ++game.score;
  nextQuestion();
}

function tick() {
  const left = Math.max(0, Math.ceil((game.endAt - performance.now()) / 1000));
  $('time').textContent = left;
  if (left <= 0) end(true);
}

function end(completed) {
  clearInterval(game.timer);
  if (!completed) { renderHome(); return; }
  if (game.mode === 'final') Runs.add({ mode: 'final', score: game.score });
  else Runs.add({ mode: 'training', score: game.score, seconds: game.seconds, skips: game.skips, ops: game.ops });
  renderResults();
}

$('answer').addEventListener('input', (e) => {
  const v = e.target.value.trim();
  if (v !== '' && Number(v) === game.q.answer) finishQuestion(false);
});

$('answer').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') end(false);
  if (e.key === 'Tab' && game.mode === 'training') { e.preventDefault(); finishQuestion(true); }
});

// ---------- Results ----------

function renderResults() {
  const { mode, score, seconds } = game;
  $('res-title').textContent = mode === 'final' ? 'Final run complete' : `Training complete (${fmtTime(seconds)})`;
  $('res-score').textContent = score;

  if (mode === 'final') {
    const best = Runs.best();
    $('res-note').textContent = score >= best ? 'New best!' : `Best: ${best}`;
  } else {
    const perMin = (score / (seconds / 60)).toFixed(1);
    $('res-note').textContent = `${perMin} correct per minute (≈ ${Math.round(perMin * 2)} on a 120s run) · ${game.skips} skipped`;
  }

  // Per-type breakdown for this session, slowest first.
  const rows = Object.entries(game.times)
    .map(([b, ts]) => ({ b, n: ts.length, avg: ts.reduce((s, x) => s + x, 0) / ts.length, all: Stats.get(b) }))
    .sort((x, y) => y.avg - x.avg);
  const max = rows.length ? rows[0].avg : 1;

  $('res-table').innerHTML = rows.length ? `
    <table>
      <tr><th>Question type</th><th>Count</th><th>Avg this session</th><th></th><th>All-time avg</th></tr>
      ${rows.map((r, i) => `
        <tr>
          <td>${bucketLabel(r.b)} ${i < 3 && rows.length > 3 ? '<span class="tag">focus</span>' : ''}</td>
          <td class="num">${r.n}</td>
          <td class="num">${fmtSec(r.avg)}</td>
          <td style="width:30%"><div class="bar" style="width:${(r.avg / max) * 100}%"></div></td>
          <td class="num">${r.all ? fmtSec(r.all.ema) : '–'}</td>
        </tr>`).join('')}
    </table>` : '';

  show('results');
}

$('start-final').onclick = () => start('final');
$('start-training').onclick = () => start('training');
$('again').onclick = () => start(game.mode);
$('home-btn').onclick = renderHome;

renderHome();
