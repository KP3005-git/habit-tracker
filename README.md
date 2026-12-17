# Habit Tracker

Habit Tracker is an installable, offline-first personal habit tracker. Set up your own habits, check them off in Today, and watch your progress grow in the Month garden. The sky follows Fort Wayne sunrise and sunset, with a manual theme override.

Use Node.js 22 or newer to run it locally.

```sh
npm test
npm run build
npm start
```

The live app is at [https://kp3005-git.github.io/habit-tracker/](https://kp3005-git.github.io/habit-tracker/). Habits and logs are saved in your browser first. To sync across devices, follow the [private Google Sheet setup](docs/SYNC.md). Under **New → Backup**, use **Export JSON** to save a copy and **Import JSON** to restore it. Import replaces the current garden after you confirm.

To install on an iPhone: open that link in Safari, tap Share, then **Add to Home Screen**. On Android, open it in Chrome and use **Install app** or **Add to Home Screen**. After the first load, the app works offline.

To run it locally with Node.js 22 or newer, use the commands above and open `http://127.0.0.1:4173/habit-tracker/`.

The Matt Pocock skills in `.agents/skills` and `.cursor/skills` are copies from [mattpocock/skills](https://github.com/mattpocock/skills) (commit `61703f8f71d668e40369940cc95e0d758d02e67b`) under the MIT License. Copyright (c) 2026 Matt Pocock. See `.agents/skills/THIRD_PARTY_NOTICES.md`.
