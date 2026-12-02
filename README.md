# Habit Tracker

Habit Tracker is an installable, offline-first personal habit tracker. Phase 1 includes a demo Daily screen and day and night themes. It does not save habit logs yet.

Use Node.js 22 or newer to run it locally.

```sh
npm test
npm run build
npm start
```

Open `http://127.0.0.1:4173/habit-tracker/`. After the first load, the app shell is available offline. Use your browser's install or Add to Home Screen action on a device that can access the app over HTTPS or localhost.

The skills in `.agents/skills` and `.cursor/skills` are copies from [mattpocock/skills](https://github.com/mattpocock/skills) (commit `bbadaa631c37af594e5a05c9cefacd9956136b18`) under the MIT License. Copyright (c) 2026 Matt Pocock. See `.agents/skills/THIRD_PARTY_NOTICES.md`.
