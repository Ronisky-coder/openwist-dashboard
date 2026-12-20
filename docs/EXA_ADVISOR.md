# Exa Advisor

A floating chat window (bottom-right of every page) that answers questions about the company's numbers using the **Exa API** (https://platform.openwist.com/docs/api).

## What it does
- Answers from the app's live data: forecast, scenarios, monthly actuals (latest closed month, year to date), variance, model checks, evidence status, and pre-computed stress tests (no funding, funding a year late, revenue -20%, costs +10%, customers pay 30 days later, direct costs +5 points).
- Splits every reply into **facts** and, only when a decision is asked about, a separate amber **ADVICE** block labelled "for management consideration" with the footer "Advisory only. Not professional financial, legal or tax advice."
- Says plainly when data is missing (for example, no closed month yet) instead of guessing.

## Why the context is built in the app
The Exa API returns text for the text it is given: no tools, search or file access. The app therefore sends a compact data block (about 8 to 15 thousand characters) with each question, rebuilt fresh every time so edits are reflected immediately.

Never sent: API key, owners' names, evidence references, month notes, audit trail, file paths, user names.

## Key security
| Concern | Control |
|---|---|
| Where the key is stored | Encrypted with Windows DPAPI (Electron `safeStorage`) in the user's profile. If OS encryption is unavailable the app refuses to save it; there is no plain-text fallback. |
| Who can see the key | Nobody, after entry. The renderer (the UI) cannot read it; status shows only `exa_sk_••••` plus the last four characters. All API calls are made by the Electron main process. |
| Who can change it | Whoever holds the **admin passcode** set at first run (scrypt-hashed, 8+ characters, 5 wrong attempts lock for 60 s, session lapses after 10 minutes). |
| Network | Only `https://api.openwist.com/v1`. The renderer's content-security policy allows no outside connections at all. |
| Errors | Mapped to plain messages. Anything resembling a key is scrubbed from error text. |
| Cost control | The admin chooses one model (exa-swift, exa-sage or exa-apex); users cannot override it. Set per-key limits and a monthly cap in the Openwist console. |

## First-time setup (administrator)
1. Create a key in the Openwist console (https://platform.openwist.com/console/keys). Use one key for this app and set a monthly spend cap.
2. Click the round button, then **Set up**. Paste the key, choose the model, choose an admin passcode, **Save and enable**.
3. Later changes: gear icon, then admin sign-in.

## Testing
- `npm test` covers the vault (encryption, passcode, lockout), the streaming client (chunking, retry, error mapping, cancel), the context builder (figures, exclusions, size) and the advice splitter.
- `scripts/e2e/`: a mock of the documented Exa API plus a Playwright script that drives the real Electron app (setup, streaming, advice label, admin lock, rejected key, key never visible to the UI or on disk). Needs Linux with xvfb; not part of the Windows CI build.
