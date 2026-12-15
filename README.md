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

## Files

- `questions.js`: question generation and question types
- `stats.js`: saved timing stats and the adaptive picker for training
- `app.js`: UI and game loop
