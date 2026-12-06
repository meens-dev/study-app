# Study Tracker

Your study app for iPhone. It works offline and syncs to your own free Firebase account when you're online. It's free to run: GitHub Pages hosts it, and Firebase's free Spark plan stores your progress and handles login.

## What's inside

| Page | What it does |
| --- | --- |
| Today | Today's session as a checklist of topics, a 2-hour timer, your 5-line note, streak and weekly stamps |
| Schedule | Today, tomorrow, this week, next 4 weeks |
| Subjects | Every topic of your plan, one by one, grouped by subject. **Edit topics** lets you rename, reorder, add or remove them |
| Revise | Checked revision packs: Study sheets, Flashcards (spaced: 1, 2, 4, 8, 16 days), Q&A, My notes, plus an export of your notes for checking |
| More › Timetable | 1, 2 or 3 sessions a day, start times, weekly rotation |
| More › Alarms | In-app alarms, and sessions and alarms added to your iPhone Calendar |
| More › Syllabus | All 5 units (Core CS, AI and ML, Engineering and Infra, AI Engineering, Good to Know): 39 subjects, 1,271 topics, Core vs depth, red/amber/green rating. Also editable |
| More › Study guide, Projects, Interview prep, Timeline | Your docs, readable offline. Question banks and project features are tickable |
| More › Job search | Application tracker with statuses, follow-up dates and the 10-a-week target |

**The plan:** starts Mon 7 Dec 2026 with one 2-hour session a day (DSA / Theory / Build rotation, Friday flex, Sunday review).
- Months 1–4 come from your 4-Month Study Planner, with every problem and sub-topic listed separately.
- Months 5–8 come from your Timeline and Syllabus: every depth unit, NeetCode 150, and Projects 3–6.

A session stays "next up" until its topics are ticked, so you can never fall behind.

---

## 1. Try it on your laptop (no setup)

```bash
cd study-app
python3 -m http.server 8000
```
Open http://localhost:8000. It saves in that browser until you connect Firebase.

## 2. Put it on GitHub Pages (free hosting, ~5 minutes)

1. Create a GitHub repo, for example `study-app`. It can be **private** if you have GitHub Pro; on a free account, Pages needs a **public** repo. Nothing private is stored in the code: your progress lives in Firebase.
2. Upload this folder's contents to the repo (drag and drop in GitHub's web page works, or `git push`).
3. Repo **Settings › Pages › Build and deployment › Source: Deploy from a branch › main / (root) › Save**.
4. After a minute your app is at `https://<your-username>.github.io/study-app/`.

## 3. Connect Firebase for login and sync (~10 minutes)

1. https://console.firebase.google.com › **Add project** › name it `study-tracker` (Analytics off is fine).
2. **Build › Authentication › Get started › Email/Password › Enable**.
3. **Authentication › Settings › Authorized domains › Add domain:** `<your-username>.github.io`
4. **Build › Firestore Database › Create database** › location `asia-south1` (Mumbai) › **production mode**.
5. **Firestore › Rules** tab: replace the rules with the contents of `firestore.rules` from this folder › **Publish**. This lets each account read and write only its own data.
6. **Project settings (gear) › Your apps › Web (`</>`)** › register › copy the `firebaseConfig = {...}` object.
7. Paste it into `firebase-config.js` (replacing `null`), commit, and push. This config is meant to be public; the rules protect your data.

## 4. Install on your iPhone

1. Open your `github.io` link in **Safari**.
2. **Share › Add to Home Screen › Add**.
3. Open it from the home screen, tap **This phone** (top right) › **Create account**.

Offline, everything keeps working. Changes save on the phone and upload when you're online; the dot at the top right turns green once synced.

## 5. Weekly revision packs (automatic)

Revision packs are JSON files in `revision/`. Each one holds checked key facts, revision points, flashcards, Q&A and code for the coming week's topics. `revision/2026-w50.json` (week 1) is already included.

To have Claude add a new pack every Sunday:
1. In claude.ai, connect GitHub (**Settings › Connectors › GitHub**) and give the Claude GitHub App access to your `study-app` repo.
2. Tell Claude the repo name. Claude sets up a weekly scheduled task that writes the next pack into `revision/` and updates `revision/index.json`. GitHub Pages redeploys on its own, and the app loads the new pack the next time you open it online.

**Getting your notes checked:** Revise › My notes › **Copy notes**, then paste them into a chat with Claude. Corrections are added to the next pack and show up beside the topic, under "Correction to your note".

## 6. Alarms on iPhone

- **When the app is closed:** More › Alarms › **Add to iPhone Calendar** (next 8 weeks of sessions with alerts 10 minutes before and at the start, plus your repeating alarms). If nothing happens inside the home-screen app, open the site in Safari and tap it there, or use **Download calendar file instead**. Tip: create a calendar called "Study" and add the events to it, so you can delete and re-add them after changing your timetable.
- **While the app is open:** alarms ring with sound. Tap **Turn on sound** once per opening; iPhones need a tap before a page can play sound.
- **Morning reminder:** Claude sends one at 9:16 am through the Claude app.
- **Later:** true push notifications from the app itself, through a free Cloudflare Worker. Ask Claude when you want it.

## Updating the app

When files change, bump `VERSION` in `sw.js` (for example `study-v3`) and push. Close and reopen the app on your phone to get the new version. Revision packs don't need a version bump; they are always fetched fresh when online.

## Files

| File | What it does |
| --- | --- |
| `index.html`, `styles.css`, `app.js` | The pages, look and behaviour (light and dark mode follow your iPhone) |
| `logic.js` | Schedule, streaks, forecasts, topic edits, flashcard spacing, calendar export |
| `plan.js` | 352 session blocks: months 1–4 from your planner, months 5–8 from Timeline/Syllabus/Projects |
| `syllabus.js` | The complete 5-unit syllabus |
| `docs.js` | Study Guide, Interview Prep, Projects and Timeline docs |
| `revision/` | Weekly revision packs and their index |
| `store.js`, `firebase-config.js`, `firestore.rules` | Saving on the phone, Firebase sync, security rules |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline support and home-screen install |
