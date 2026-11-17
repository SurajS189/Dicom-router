# R1-5560 Router Enhancements: router-side implementation

Branch: `feat/r1-5560-router-enhancements` (from `origin/develop` @ 6d6eb61).

## What changed

| Subtask | Change | Files |
|---|---|---|
| R1-5692 Wire heartbeat, real service status | `startRouterHeartbeat()` now runs at startup, before the servers, so a failed start still reports. The router is refreshed on every tick. Orthanc, Labmat and RIS are not marked (see Known gaps). | `index.ts`, `heartbeat/heartbeat-service.ts`, `heartbeat/heartbeat.ts` |
| R1-5693 Last data received timestamp | Each stored order calls `markData()`. The heartbeat sends it as a `lastData` entry, so the cloud validator needs no change. | `heartbeat/heartbeat-status.ts`, `db-manager/services/worklist-service.ts` |
| R1-5691 Windows service | Not changed in this branch. Still open: LocalSystem may read a different config folder. Verify on a Windows PC. | none |
| R1-5694 CS portal display | Cloud/CS work. Not in this repo. | none |
| R1-5695 / 5696 / 5697 RIS endpoints and sync | Not started. Need decisions and cloud API work. | none |

## Behaviour after the change

- The router sends a heartbeat every 2 minutes with one entry per started service plus `lastData`.
- `lastData` is absent until the first order is stored after a restart.
- A service with no OK mark is absent from the heartbeat, not reported as down. Only services that have been OK and then silent for 10 minutes become `down`.
- Empty messages are never sent. The cloud validator rejects `message: ''`.
- A restart reason from `last-stop.json` is kept until the cloud accepts a heartbeat. A corrupt file is logged and skipped, and does not stop boot.
- Orthanc study receipts do not update `lastData`. Only the order funnel does.

## Testing

- `npx tsx --test router-manager/heartbeat/*.test.ts health-checker/restart-reason.test.ts`: 12 pass, 0 fail. The new tests in `heartbeat-status.test.ts` cover the empty-message rule, the absent-when-never-OK rule, and the down window.
- Code review (subagent, read-only) found 2 Critical and 3 Important issues. All five are fixed here. Items 1 and 2 are covered by tests.
- `npx tsc --noEmit -p tsconfig.json`: no errors.
- `eslint` on the changed files: 0 errors, 4 warnings (existing `no-sync` warnings in `restart-reason.ts`).
- Not run: a live `npm run dev`. The Mac router already holds ports 2575 and 3500, so a second start exits as designed. Run it on a test machine with a test config before release.

## Known gaps

- Heartbeat code and `restart-reason.ts` were untracked on `develop`. They are copied into this branch, so the branch carries them as new files.
- `restart-service` remote command is Windows-only (`sc.exe`).
- The cloud side still needs the `lastData` entry to be stored and shown (R1-5693 cloud part, R1-5694).
- Orthanc, Labmat and RIS have no OK hooks yet. Their status is absent, so the cloud cannot see their health. Add `markOk`/`markFail` in each poll path (Orthanc status poll, RIS poll) and decide what "silent" means for Labmat, which is push-based and can be quiet for hours. This is a product decision, not a code fix.
