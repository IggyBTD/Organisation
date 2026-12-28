# Organisation

A simple, distraction-free planner for study time, to-dos and events. Installs on iPhone or Mac, works offline and keeps your data on your device. It can optionally sync iPhone and Mac through a private GitHub repository you own.

For sync, use a fine-grained token that can only reach the data repository and that expires.

Each day it suggests what to study and when, from the daily goal, how far each subject is behind its weekly target, and how close its next exam or deadline is. Sessions last about an hour with 20-minute breaks, start at the time set in Profile, and go around events that have a time. The logic is in plan.js.

## Google Calendar

google/calendar.gs copies your Google Calendar into the private data repository every 15 minutes, and the app shows those events read-only. It needs sync to be on.

1. Create a fine-grained GitHub token that can only reach the data repository, with Contents: Read and write.
2. At script.google.com, make a new project and paste in google/calendar.gs.
3. In Project Settings, add two script properties: `GITHUB_TOKEN`, and `REPO` as owner/name.
4. Run `install` once and allow access. Run `uninstall` to stop.

It covers the calendars ticked in Google Calendar, from 7 days ago to 60 days ahead. Keep the token in script properties only, never in this public repository.

Font: IBM Plex Sans (SIL Open Font License, see fonts/LICENSE.txt).
