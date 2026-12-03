# Habit Tracker

Habit Tracker is an installable, offline-first personal habit tracker. Set up your own habits, check them off in Today, and watch your progress grow in the Month garden. The sky follows Fort Wayne sunrise and sunset, with a manual theme override.

Use Node.js 22 or newer to run it locally.

```sh
npm test
npm run build
npm start
```

Open `http://127.0.0.1:4173/habit-tracker/`. After the first load over HTTPS or localhost, use your browser’s **Install** or **Add to Home Screen** action (on iPhone, Safari’s Share menu). The app works offline after that first load. The localhost address above is for the device running the server.

Habits, settings, and logs stay in the browser on your device. Under **New → Backup**, use **Export JSON** to save a copy and **Import JSON** to restore it. Import replaces the current garden after you confirm. Keep backup files private and outside this repository.

This private repository has no GitHub Pages deploy. Pages can expose a public site even from a private repository. Publishing live requires Kaelen’s explicit approval.

The skills in `.agents/skills` and `.cursor/skills` are copies from [mattpocock/skills](https://github.com/mattpocock/skills) (commit `bbadaa631c37af594e5a05c9cefacd9956136b18`) under the MIT License. Copyright (c) 2026 Matt Pocock. See `.agents/skills/THIRD_PARTY_NOTICES.md`.
