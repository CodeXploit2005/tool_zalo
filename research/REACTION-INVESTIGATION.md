# Zalo Web reaction cache investigation

Verified locally on 2026-12-12 for the requested QT Store 7 group.

## Result

- Read the existing, signed-in Zalo Web page through its normal Chrome interface.
- The reaction popup displayed historical reactors while the tool's replay stream returned none for this group.
- Exported the native `0_react` local-storage value using DevTools **Application → Local storage → chat.zalo.me**, filter `react`, select the value, then **Copy object** on the JSON preview root. Editing/copying the grid cell yielded a truncated value; the JSON preview export was complete.
- The export contained 79 snapshots across multiple conversations. The importer restricted the operation to the requested group: 12 message/image snapshots and **47 distinct reactor UIDs**.
- Imported these into the local tool, preserving its existing rows: **49 saved people, 47 with reaction evidence**. This is not the full list of 998 community members.
- No new phone synchronization was requested for this extraction.

## Why replay did not suffice

The installed SDK exposes `reaction` and `old_reactions`, which contain individual events. The native Web cache also contains complete per-message maps in this form:

```json
{
  "idTo": "g123",
  "msgType": "chat.reaction",
  "rMsgId": "999",
  "lastUpdate": 1234567890,
  "reactions": { "456": { "5": 3 }, "789": { "3": 1 } }
}
```

The map keys are actor UIDs. `rMsgId` is the message identifier; the inner keys are reaction types and values are counts. One actor can contribute several reactions. Image albums can also have separate snapshots per image, so summing snapshot counts is not a reliable count of distinct actions or people.

`web-reaction-import.mjs` validates these records, excludes personal conversations, filters the selected group, retains the latest repeated message snapshot, excludes removed/invalid counts, preserves long IDs as strings, and deduplicates people.

## Product behavior (account-scoped bridge)

- `browser-extension/` is a packaged MV3 localhost bridge; setup is in its README. Browser installation and live extension execution remain to be verified.
- Every envelope contains its source account UID. The extension resolves that UID's local-storage prefix through `sh_user_ids`, checks the UID again after async reads, and never aggregates all account prefixes.
- Backend pairing is workspace-scoped; unregistered source accounts are rejected. Imports are stored under `sessions/<workspace>/activity/<accountUid>/web.json`, separate from each account's realtime and profile caches.
- Replayed snapshots deduplicate by group/message and lastUpdate. People are counted by distinct UID, independently of reaction counts. New snapshots can remove withdrawn actors.
- Imported groups and members remain readable when the Zalo API session is unavailable. Profile loading is an explicit separate read through the selected account API, preserving UID evidence when profiles are withheld.
- IndexedDB name matching is conservative and only known account partition layouts are attempted; full historical completeness has not been established.
- Two-account isolation is covered by synthetic tests. Only the previously documented current account export has live evidence; other real accounts and installed-extension execution have not been verified.
- Phone layout stacks group/source metadata. The extension requires desktop Chrome; phone access to this local server is a separate networking concern, not accomplished by responsive CSS.

## Public code inspected

- Zalo Web entry: https://chat.zalo.me/
- Public Web application bundle: https://zalo-chat-static.zadn.vn/v1/lazy/2.030d80d21a1ed05cf657.js
- Public startup bundle: https://zalo-chat-static.zadn.vn/v1/lazy/web-startup.1805213baa988fbdbc99.js
- `ofhN` contains the reaction cache and the `reactions` actor map. The displayed per-message list is obtained from that local cache/database.
- HTTP Cloud bootstrap/jump methods were identified from the public client. A separate HTTP-only probe could not authenticate from the saved cookie; those methods were not verified as a way to retrieve reactor lists and were not advertised as such.

Raw exports remain under ignored `sessions/`; downloaded public bundles remain under ignored `research/zalo-web/`. Credentials and message contents were not included in generated UID/CSV outputs.
