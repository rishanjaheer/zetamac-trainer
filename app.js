// UI and game loop for both modes.

const $ = (id) => document.getElementById(id);
const FINAL_SECONDS = 120;
const DURATIONS = [120, 150, 180, 210, 240, 270, 300];
const CHART_RUNS = 24; // how many recent final runs the chart shows

let game = null;                 // the current session
let duration = FINAL_SECONDS;    // chosen training length

// Chaser: during a final run, restart when you fall behind your target pace.
const CHASER_KEY = 'zt-chaser-v1';
const CHASER_GRACE_MS = 30000; // no restarts in the first 30 seconds
const chaser = { on: false, target: 50, ...JSON.parse(localStorage.getItem(CHASER_KEY) || '{}') };
const saveChaser = () => {
  localStorage.setItem(CHASER_KEY, JSON.stringify(chaser));
  Account.push();
};
// Show the current Chaser settings, after loading them here or from an account.
function applyChaser(settings) {
  Object.assign(chaser, settings);
  localStorage.setItem(CHASER_KEY, JSON.stringify(chaser));
  $('chaser-toggle').setAttribute('aria-pressed', chaser.on);
  $('chaser-target').value = chaser.target;
}
applyChaser({});
$('chaser-toggle').onclick = () => {
  chaser.on = !chaser.on;
  $('chaser-toggle').setAttribute('aria-pressed', chaser.on);
  saveChaser();
};
$('chaser-target').onchange = (e) => {
  chaser.target = Math.min(200, Math.max(1, Math.round(Number(e.target.value)) || 50));
  e.target.value = chaser.target;
  saveChaser();
};

// Behind if your current pace projects a final score more than CHASER_BUFFER below the target.
// Example: target 70, buffer 5 -> a pace of 65 or better keeps the run going.
const CHASER_BUFFER = 5;
function chaserBehind() {
  if (!game.chaser) return false;
  const total = game.seconds * 1000;
  const elapsed = total - (game.endAt - performance.now());
  if (elapsed < CHASER_GRACE_MS) return false;
  const projected = game.score * total / elapsed;
  return projected < chaser.target - CHASER_BUFFER;
}

function show(screen) {
  for (const id of ['home', 'game', 'results', 'account']) $(id).classList.toggle('hidden', id !== screen);
  window.scrollTo(0, 0);
}

const fmtTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const fmtSec = (ms) => (ms / 1000).toFixed(1) + 's';
const pressed = (group) => [...group.querySelectorAll('[aria-pressed="true"]')];

// ---------- Home ----------

// Training controls: duration segments and operation toggles.
$('durations').innerHTML = DURATIONS
  .map((s) => `<button type="button" data-s="${s}" aria-pressed="${s === duration}">${fmtTime(s)}</button>`)
  .join('');
$('durations').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  duration = Number(b.dataset.s);
  $('dur-label').textContent = fmtTime(duration);
  for (const x of $('durations').children) x.setAttribute('aria-pressed', x === b);
};
$('ops').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const on = b.getAttribute('aria-pressed') === 'true';
  if (on && pressed($('ops')).length === 1) return; // keep at least one operation
  b.setAttribute('aria-pressed', !on);
};

function renderHome() {
  const finals = Runs.final();
  const trainings = Runs.training();
  $('final-recent').textContent = finals.length
    ? `Best ${Runs.best(finals)} · Last run ${finals[finals.length - 1].score}`
    : 'No runs yet.';
  renderProgress(finals, trainings);
  show('home');
}

const figure = (val, lbl) => `<div><div class="val">${val}</div><div class="lbl">${lbl}</div></div>`;

function barRows(items, hotCount) {
  const max = Math.max(...items.map((i) => i.ms));
  return `<div class="rows">${items.map((i, idx) => `
    <div class="row${idx < hotCount ? ' hot' : ''}">
      <span class="name">${i.name}</span><span class="val">${fmtSec(i.ms)}</span>
      <div class="track"><div style="width:${(i.ms / max) * 100}%"></div></div>
    </div>`).join('')}</div>`;
}

function trainingSummary(trainings) {
  const minutes = trainings.reduce((s, r) => s + r.seconds, 0) / 60;
  const correct = trainings.reduce((s, r) => s + r.score, 0);
  const sessions = `${trainings.length} session${trainings.length > 1 ? 's' : ''}`;
  return `<p class="foot">Training: ${sessions}, ${Math.round(minutes)} min, ${correct} answered, ${(correct / minutes).toFixed(1)} per minute.</p>`;
}

function renderProgress(finals, trainings) {
  const ops = opAverageTimes();
  const slow = Stats.slowest(5);

  let html = '<h2>Your progress</h2>';

  if (!finals.length && !trainings.length && !slow.length) {
    $('progress').innerHTML = html + '<div class="panel wide"><p class="empty">Your scores and slowest question types show up here after your first run.</p></div>';
    return;
  }

  if (finals.length) {
    const scores = finals.map((r) => r.score);
    const recent = scores.slice(-CHART_RUNS);
    const max = Math.max(...recent, 1);
    html += `
      <div class="panel wide">
        <h3>Final runs</h3>
        <div class="figures">
          ${figure(Math.max(...scores), 'Best')}
          ${figure(mean(scores).toFixed(1), 'Average')}
          ${figure(mean(scores.slice(-10)).toFixed(1), 'Average of last 10')}
          ${figure(finals.length, 'Runs')}
        </div>
        <div class="chart" style="grid-template-columns: repeat(${CHART_RUNS}, 1fr)">${recent.map((s, i) =>
          `<div class="${i === recent.length - 1 ? 'latest' : ''}" style="height:${(s / max) * 100}%" title="${s}"></div>`).join('')}</div>
        <p class="chart-note">Last ${recent.length} scores, oldest to newest. Latest in amber.</p>
      </div>`;
  }

  const opItems = OPS.filter((op) => ops[op])
    .map((op) => ({ name: OP_NAME[op], ms: ops[op].avg }))
    .sort((a, b) => b.ms - a.ms);
  if (opItems.length) {
    const summary = trainings.length ? trainingSummary(trainings) : '';
    html += `<div class="panel"><h3>Time per answer</h3>${barRows(opItems, 1)}${summary}</div>`;
  }

  if (slow.length) {
    html += `
      <div class="panel">
        <h3>Slowest question types</h3>
        ${barRows(slow.map(([b, s]) => ({ name: bucketLabel(b), ms: s.ema })), 3)}
        <button id="reset" class="link" type="button">Reset saved stats</button>
      </div>`;
  }

  $('progress').innerHTML = html;
  if (slow.length) {
    $('reset').onclick = () => {
      if (confirm('Clear all saved timing stats? Your run history is kept.')) { Stats.reset(); Account.push(); renderHome(); }
    };
  }
}

// ---------- Game ----------

function start(mode) {
  let ops = OPS;
  let seconds = FINAL_SECONDS;
  if (mode === 'training') {
    ops = pressed($('ops')).map((b) => b.dataset.op);
    seconds = duration;
  }

  game = {
    mode, ops, seconds,
    trainer: mode === 'training' ? new Trainer(ops) : null,
    chaser: mode === 'final' && chaser.on,
    score: 0,
    skips: 0,
    endAt: performance.now() + seconds * 1000,
    times: {}, // bucket -> [ms, ...] for this session
    q: null,
    shownAt: 0,
  };

  $('score').textContent = '0';
  $('time').textContent = fmtTime(seconds);
  $('mode-label').textContent = mode === 'final' ? 'Final run' : 'Training';
  $('hint').textContent = mode === 'training' ? 'Tab to skip · Esc to quit' : 'Esc to quit';
  $('pace').hidden = !game.chaser;
  $('pace').textContent = `Target ${chaser.target}`;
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
  $('repeat').hidden = !q.repeat;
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
  const leftMs = Math.max(0, game.endAt - performance.now());
  $('time').textContent = fmtTime(Math.ceil(leftMs / 1000));
  $('timefill').style.transform = `scaleX(${leftMs / (game.seconds * 1000)})`;
  if (leftMs <= 0) return end(true);
  if (chaserBehind()) chaserCountdown();
}

// Fell behind: stop the run and count down before starting a fresh one.
const COUNTDOWN_SECONDS = 5;
function chaserCountdown() {
  clearInterval(game.timer);
  game.paused = true;
  $('answer').value = '';
  $('repeat').hidden = true;
  $('notice').textContent = `Fell behind pace for ${chaser.target}`;
  $('notice').hidden = false;
  let left = COUNTDOWN_SECONDS;
  const show = () => { $('problem').textContent = `Restarting in ${left}`; };
  show();
  game.countdown = setInterval(() => {
    left -= 1;
    if (left > 0) show();
    else restart();
  }, 1000);
}

// Throw away the current run (nothing is saved) and start a fresh one.
function restart() {
  stopTimers();
  $('notice').hidden = true;
  start(game.mode);
}

function stopTimers() {
  clearInterval(game.timer);
  clearInterval(game.countdown);
}

function end(completed) {
  stopTimers();
  $('notice').hidden = true;
  if (completed) {
    if (game.mode === 'final') Runs.add({ mode: 'final', score: game.score });
    else Runs.add({ mode: 'training', score: game.score, seconds: game.seconds, skips: game.skips, ops: game.ops });
  }
  Account.push(); // answer times were recorded even if the run was quit
  if (completed) renderResults(); else renderHome();
}

$('answer').addEventListener('input', (e) => {
  if (game.paused) { e.target.value = ''; return; } // ignore typing during the countdown
  const v = e.target.value.trim();
  if (v !== '' && Number(v) === game.q.answer) finishQuestion(false);
});

$('answer').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') end(false);
  if (e.key === 'Enter') { e.preventDefault(); restart(); } // answers submit on their own, so Enter is free
  if (e.key === 'Tab' && game.mode === 'training' && !game.paused) { e.preventDefault(); finishQuestion(true); }
});

// ---------- Results ----------

function renderResults() {
  const { mode, score, seconds } = game;
  $('res-title').textContent = mode === 'final' ? 'Final run' : `Training · ${fmtTime(seconds)}`;
  $('res-score').textContent = score;

  if (mode === 'final') {
    const best = Runs.best();
    $('res-note').textContent = score >= best ? 'Correct answers. A new best.' : `Correct answers. Your best is ${best}.`;
  } else {
    const perMin = score / (seconds / 60);
    const skipped = game.skips ? `, ${game.skips} skipped` : '';
    $('res-note').textContent = `Correct answers. ${perMin.toFixed(1)} per minute, about ${Math.round(perMin * FINAL_SECONDS / 60)} on a ${FINAL_SECONDS}-second run${skipped}.`;
  }

  // Per-type breakdown for this session, slowest first.
  const rows = Object.entries(game.times)
    .map(([b, ts]) => ({ b, n: ts.length, avg: mean(ts), all: Stats.get(b) }))
    .sort((x, y) => y.avg - x.avg);
  const max = rows.length ? rows[0].avg : 1;
  const hot = rows.length > 3 ? 3 : 0;

  $('res-table').innerHTML = !rows.length ? '' : `
    <h2>By question type</h2>
    <table>
      <thead><tr><th>Question type</th><th class="num">Answered</th><th class="num">This session</th><th class="track"></th><th class="num">All time</th></tr></thead>
      <tbody>${rows.map((r, i) => `
        <tr class="${i < hot ? 'hot' : ''}">
          <td>${bucketLabel(r.b)}${i < hot ? '<span class="tag">Focus</span>' : ''}</td>
          <td class="num">${r.n}</td>
          <td class="num">${fmtSec(r.avg)}</td>
          <td class="track"><div style="width:${(r.avg / max) * 100}%"></div></td>
          <td class="num">${r.all ? fmtSec(r.all.ema) : '–'}</td>
        </tr>`).join('')}</tbody>
    </table>`;

  show('results');
  $('again').focus(); // Enter starts another run
}

$('restart').onclick = () => restart();
$('start-final').onclick = () => start('final');
$('start-training').onclick = () => start('training');
$('again').onclick = () => start(game.mode);
$('home-btn').onclick = renderHome;

renderHome();
