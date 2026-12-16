// Accounts (email + password through Supabase) and syncing progress to the cloud.
//
// Progress always lives in localStorage first, so the game works signed out and offline.
// When signed in, it is also kept in one Supabase row per user (supabase/schema.sql):
//  - on sign-in, the browser's progress and the account's progress are merged;
//  - after every run (and when settings change), the merged progress is saved back.

const Account = {
  client: null,
  user: null,
  configured: Boolean(window.SUPABASE_URL && window.SUPABASE_ANON_KEY && window.supabase),

  init() {
    if (!this.configured) { renderAccountBar(); return; }
    this.client = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
    this.client.auth.onAuthStateChange((event, session) => {
      const previous = this.user && this.user.id;
      this.user = session ? session.user : null;
      renderAccountBar();
      if (event === 'PASSWORD_RECOVERY') openAuth('newPassword');
      // Supabase advises not to await its own calls inside this callback, so defer the sync.
      if (this.user && this.user.id !== previous) setTimeout(() => this.pull(), 0);
    });
  },

  // Merge the account's saved progress with this browser's, keep the result in both places.
  async pull() {
    const { data, error } = await this.client
      .from('progress').select('stats, runs, settings').eq('user_id', this.user.id).maybeSingle();
    if (error) { console.error('Could not load progress', error); return; }
    if (data) {
      Stats.replace(mergeStats(Stats.data, data.stats || {}));
      Runs.replace(mergeRuns(Runs.all(), data.runs || []));
      if (data.settings && data.settings.chaser) applyChaser(data.settings.chaser);
    }
    await this.push();
    if (!$('home').classList.contains('hidden')) renderHome();
  },

  async push() {
    if (!this.user) return;
    const { error } = await this.client.from('progress').upsert({
      user_id: this.user.id,
      stats: Stats.data,
      runs: Runs.all(),
      settings: { chaser },
      updated_at: new Date().toISOString(),
    });
    if (error) console.error('Could not save progress', error);
  },

  async signOut() {
    await this.client.auth.signOut();
    // Clear this browser's copy so the next person here starts fresh. The account keeps it.
    Stats.reset();
    Runs.replace([]);
    renderHome();
  },
};

// Same question type in both places: keep whichever has seen more answers.
function mergeStats(a, b) {
  const out = { ...a };
  for (const [bucket, s] of Object.entries(b)) {
    if (!out[bucket] || s.n > out[bucket].n) out[bucket] = s;
  }
  return out;
}

// Runs are identified by when they finished, so the same run is never counted twice.
function mergeRuns(a, b) {
  const byTime = new Map();
  for (const r of [...a, ...b]) byTime.set(r.at, r);
  return [...byTime.values()].sort((x, y) => x.at - y.at);
}

// ---------- Account bar and sign-in screen ----------

function renderAccountBar() {
  const signedIn = Boolean(Account.user);
  $('account-email').textContent = signedIn ? Account.user.email : '';
  $('account-email').hidden = !signedIn;
  $('sign-in').hidden = signedIn;
  $('sign-out').hidden = !signedIn;
}

const AUTH_MODES = {
  signIn:      { title: 'Sign in',            button: 'Sign in',          email: true,  password: true },
  signUp:      { title: 'Create an account',  button: 'Create account',   email: true,  password: true },
  forgot:      { title: 'Reset your password', button: 'Send reset link', email: true,  password: false },
  newPassword: { title: 'Set a new password', button: 'Save password',    email: false, password: true },
};
let authMode = 'signIn';

function openAuth(mode) {
  authMode = mode;
  const m = AUTH_MODES[mode];
  $('auth-title').textContent = m.title;
  $('auth-submit').textContent = m.button;
  $('auth-email-field').hidden = !m.email;
  $('auth-password-field').hidden = !m.password;
  $('auth-email').required = m.email;
  $('auth-password').required = m.password;
  $('auth-password').autocomplete = mode === 'signIn' ? 'current-password' : 'new-password';
  $('to-sign-up').hidden = mode !== 'signIn';
  $('to-forgot').hidden = mode !== 'signIn';
  $('to-sign-in').hidden = mode === 'signIn' || mode === 'newPassword';
  $('auth-not-configured').hidden = Account.configured;
  $('auth-form').hidden = !Account.configured;
  authMessage('');
  show('account');
  if (Account.configured) (m.email ? $('auth-email') : $('auth-password')).focus();
}

function authMessage(text, isError) {
  $('auth-message').textContent = text;
  $('auth-message').classList.toggle('error', Boolean(isError));
}

async function submitAuth(e) {
  e.preventDefault();
  const email = $('auth-email').value.trim();
  const password = $('auth-password').value;
  const auth = Account.client.auth;
  const back = location.origin + location.pathname; // where emailed links return to
  $('auth-submit').disabled = true;
  authMessage('');

  let result;
  if (authMode === 'signIn') result = await auth.signInWithPassword({ email, password });
  else if (authMode === 'signUp') result = await auth.signUp({ email, password, options: { emailRedirectTo: back } });
  else if (authMode === 'forgot') result = await auth.resetPasswordForEmail(email, { redirectTo: back });
  else result = await auth.updateUser({ password });

  $('auth-submit').disabled = false;
  if (result.error) { authMessage(result.error.message, true); return; }

  $('auth-password').value = '';
  if (authMode === 'signUp' && !result.data.session) {
    authMessage(`Check ${email} for a link to confirm your account, then sign in.`);
  } else if (authMode === 'forgot') {
    authMessage(`If ${email} has an account, a reset link is on its way.`);
  } else {
    renderHome(); // signed in, or password changed
  }
}

$('auth-form').addEventListener('submit', submitAuth);
$('sign-in').onclick = () => openAuth('signIn');
$('sign-out').onclick = () => Account.signOut();
$('to-sign-up').onclick = () => openAuth('signUp');
$('to-forgot').onclick = () => openAuth('forgot');
$('to-sign-in').onclick = () => openAuth('signIn');
$('auth-back').onclick = renderHome;

Account.init();
