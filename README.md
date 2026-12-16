# Zetamac Trainer

A mental math speed trainer based on [Zetamac](https://arithmetic.zetamac.com), built for quant interview prep.

## Modes

**Final run**: the standard test. 120 seconds of mixed + − × ÷ with the usual ranges:
- Addition: (2–100) + (2–100)
- Subtraction: addition in reverse
- Multiplication: (2–12) × (2–100)
- Division: multiplication in reverse

**Training**: as many questions as you can answer in a length you choose (2–5 minutes). It tracks
how long you take on each question type and asks the slow ones more often:
- Question types: addition with or without a carry, subtraction with or without a borrow,
  and × / ÷ by each small factor from 2 to 12.
- A running average of your time per type is saved in your browser between sessions.
- If you're unusually slow on a question or skip it (Tab), that exact question comes back
  3–6 questions later (marked ↺).

## Run it

Open `index.html` in a browser. No build step.

## Accounts (optional)

Without setup, progress is saved in the browser. To let people sign up with an email and
password and keep their progress on any device, connect a free [Supabase](https://supabase.com) project:

1. Create a project at supabase.com.
2. In **SQL Editor**, run [`supabase/schema.sql`](supabase/schema.sql). It creates the `progress`
   table and the rules that let each user see only their own row.
3. In **Project Settings → API**, copy the Project URL and the `anon` public key into
   [`config.js`](config.js). Never use the `service_role` key here.
4. In **Authentication → URL Configuration**, set the Site URL to where the site is hosted
   (and add `http://localhost:8737` while testing). The confirmation and password reset
   emails link back there.

When someone signs in, their browser's progress is merged into their account. After that,
every finished run is saved to it. Signing out clears the browser's copy.

## Files

- `questions.js`: question generation and question types
- `stats.js`: saved timing stats and the adaptive picker for training
- `app.js`: UI and game loop
- `account.js`: sign-in, sign-up, password reset and syncing progress to Supabase
- `config.js`: your Supabase project URL and public key
