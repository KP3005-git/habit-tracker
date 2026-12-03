# Cross-device sync

Habit Tracker saves changes on the device first. You can use a private Google Sheet to sync your garden across devices. The app never uses Google sign-in.

## Set up your Sheet

1. In your Google account, create a new Google Sheet and leave its sharing set to **Restricted**.
2. In the Sheet, open **Extensions → Apps Script**. Replace the editor contents with [Code.gs](../apps-script/Code.gs) and save.
3. In **Project Settings → Script properties**, add `HABIT_SYNC_KEY`. Generate a long random value in your password manager and save it there too.
4. In the editor's function menu, select `setupHabitSync` and click **Run**. Authorize when prompted. This records the Sheet binding privately in Script Properties so the web app can reach its container.
5. Choose **Deploy → New deployment → Web app**. Set **Execute as** to **Me** and **Who has access** to **Anyone**. Deploy, authorize if prompted, and copy the web app URL ending in `/exec`.
6. On **each device**, open Habit Tracker, then **New → Sync**. Paste the URL and shared key, then tap **Save**. Look for **Synced at**. On first use the script creates a **Records** tab.

## Privacy and maintenance

The Sheet holds habit names, custom categories, completion and weed logs, the identity line, and record timestamps, including deletion markers. Anyone with both the web app URL and shared key can read or write these records. Keep the key secret and the Sheet private. Theme and location stay on the device. The app stores the connection settings separately from the garden and its JSON backups.

- To revoke access, change `HABIT_SYNC_KEY` in **Project Settings → Script properties** and save the new key on each device you want to keep connected.
- To update the script, replace the editor contents and save. Open **Deploy → Manage deployments**, edit the existing web app, select **New version**, and deploy. Keep using its existing `/exec` URL.
- **Disconnect** clears sync settings on that device. Its garden and the Sheet data remain available.

## Conflicts and offline use

Each record has an ID and an update time. The latest update wins for that ID. A live record wins an exact timestamp tie with a deletion. Other ties use a deterministic comparison of the record contents. When two devices mark the same habit done on the same date, the earlier logged completion stays and the duplicate receives a deletion marker. Independent weed notes have their own IDs and both count. Archive dates preserve history. An old record without an update time uses its recorded creation or log time, or the Unix epoch if it has neither.

Edits are saved on the device before sync starts. The app retries on open, after edits, when it comes back online, and when you return to a visible tab. Failed attempts retry with delays up to five minutes. **Sync now** runs a check immediately. A JSON backup restore creates new revisions and marks local records omitted from the backup as deleted. With sync enabled, those changes can reach other devices. Records known only to the Sheet can still appear after a pull.

If you see **Check the URL and key**, verify the full `/exec` URL, the script property, and the deployment's **Anyone** access setting. If the request still fails, run `setupHabitSync` from the Sheet's script editor and verify that the existing deployment uses the latest version. If you see **Offline**, reconnect and tap **Sync now**. A refused request or lost acknowledgment leaves edits pending. Keep the **Records** headers and rows intact so the script can read the stored garden.

## Wire format

POST JSON with `Content-Type: text/plain;charset=UTF-8` and no credentials or referrer. The request is `{ key, action: 'push' | 'pull' | 'sync', since?, records? }`. The response is `{ ok, serverTime, records, accepted }`. Times use UTC ISO strings with millisecond precision. Errors use `{ ok: false, error }`, with generic messages such as `Check shared key` and `Invalid request`.

Records use `{ kind: 'habit' | 'category' | 'log' | 'identity', id, updatedAt, deletedAt?, data }`. The identity uses ID `identity` and data `{ line }`. The Sheet stores one row per kind and ID, with the data as JSON. Pushes are merged under a script lock. `accepted` counts all processed input records, including safe retries and stale versions. `push` acknowledges without returning rows, `pull` returns all rows, and `sync` applies pushes then returns all rows. This implementation ignores the optional `since` cursor. Requests are limited to 1,000,000 characters and 2,000 records, with 45,000 characters of JSON per record's data.
