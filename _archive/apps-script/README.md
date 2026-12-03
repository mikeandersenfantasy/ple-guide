# Picks backend (Google Apps Script)

The site's picks, results and leaderboards live in one Google Sheet. `Code.gs` is the script attached to that sheet.

## You must redeploy after the December 2026 update
The new Royal Rumble scorecard page needs the updated `Code.gs`. Until it is deployed, saving a card on that page will not confirm.

1. Open the picks Google Sheet, then Extensions, Apps Script.
2. Replace everything in `Code.gs` with the file from this folder and save.
3. Project Settings (gear icon), Script Properties, add a property named `ADMIN_PIN` with the commissioner PIN you want. This keeps the PIN on the server instead of in page source.
4. Deploy, Manage deployments, edit the existing web app deployment, choose "New version", Deploy. Editing the existing deployment keeps the same URL, so `js/picks-api.js` does not change.
5. The first Wikipedia pull asks the script for permission to fetch outside pages. Approve it once from the Apps Script editor by running `fetchRumbleFromWikipedia` with any value, or by using the button and following the prompt.

Older event pages (WrestleMania 42, Backlash) keep working. Once `ADMIN_PIN` is set, their results screens can no longer save, because they do not send the PIN to the server. They are finished events, so that only matters if you need to correct an old result.

## What the update added
- `action=admin`: checks the commissioner PIN.
- `action=mine`: returns one person's own card when name and PIN match.
- `action=wiki&page=Royal_Rumble_(2027)`: reads the entry and elimination tables from Wikipedia. Only pages named `Royal_Rumble_(YYYY)` are allowed.
- Results JSON may hold `lockAt` (picks saved after it are refused) and `hidePicks` (other people's picks are not sent to browsers before the lock).

## Running a Rumble
1. On the Rumble page open Leaderboard, Commissioner screen, and enter the PIN.
2. Setup: set the lock time to the bell time and paste the announced entrants, one per line. Add names as WWE announces them and save again.
3. During the match: tap each entrant as they come out, tap Eliminate and who did it. Times and records are worked out for you.
4. After the show: "Pull the full log from Wikipedia" replaces your log with the published table, which fixes any timing or spelling slips.

## Next year
Copy `events/royal-rumble/rr-2027/` to a new folder, change `eventKey`, `name` and `wikiPage` in the `RUMBLE_EVENT` block, and add the event to `js/events/registry.js`.

## Tests
`node tests/rumble/run.js` checks the scoring rules and the Wikipedia parser against the real 2026 men's table.
