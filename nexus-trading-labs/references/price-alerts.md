# Price Alerts Reference

"Tell me when BTC hits 60k." Nexus watches the price and tells the user once. Base URL: `https://og.nexustradinglabs.com`.

**An alert is only a message.** It places no order, closes nothing and protects nothing. Never offer one in place of a stop, and
never let one trigger a trade.

---

## Calls

Every call is a POST, and every call is signed, reading the list included.

```
POST /alerts/price/<walletAddress>            { labAuth }                          → { alerts, max }
POST /alerts/price/<walletAddress>/add        { coin, level, channels?, labAuth }  → { alert, alerts }
POST /alerts/price/<walletAddress>/remove     { id, labAuth }                      → { alerts }
POST /alerts/price/<walletAddress>/channels   { id, channels, labAuth }            → { alerts }
```

| Field | Meaning |
|---|---|
| `coin` | the bare coin: `BTC` |
| `level` | the price, as a number: `60000` |
| `channels` | `{ "phone": true, "telegram": true }`. Both are on unless set to `false` |
| `id` | from the list |

In the replies, each alert has `id`, `coin`, `level`, `dir` (`above` / `below`), `setAt`, `setMark` (the price when it was set) and
`channels`. Once it has gone off it also has `firedAt` and `firedPx`.

- **`dir` is worked out by the server** from the price now. If it isn't what the user meant ("tell me when it drops to 60k" but
  it came back `above`), say so and offer to remove it.
- A level can be 0.1% to 50% from the price now. Up to 20 can wait at once.
- Coins listed only under a venue name can't have alerts.
- An alert goes off **once**. To be told again, set a new one.
- Prices are checked every 5 minutes against each 1-minute high and low, so a quick touch still counts, but the message can
  arrive a few minutes late. Say so if the user needs it to the second.

**`labAuth`** is the wallet's Lab signature, not the trading session. Sign this exact text with `sign_message`, and send
`"labAuth": { "ts": <ts>, "sig": "0x…" }` in the body:

```
Nexus Lab: sign in with this wallet
Lets Nexus save and open your calls, notes and profile, post your comments, reactions and takes, and update your follows, notifications, phone alerts, Telegram link and desk membership.
Address: <the wallet address, all lowercase>
Timestamp: <ts>
No funds move. No trades. Valid 24 hours.
```

`ts` = now, in milliseconds: the same number in the text and in `labAuth`. Five lines joined by `\n`, nothing after the last one.
Reuse it for up to 23 hours. Treat it like the session: never log it, show it or put it in a URL.

---

## Where the message arrives

Every alert that goes off is also in the bell in the Nexus app. **Phone and Telegram only work once the user has set them up**, and
`channels` doesn't tell you whether they have. So check before you promise one:

- **Telegram:** `GET /agent/<walletAddress>` → `tgLinked`. `false` → offer to link it:
  `POST /tg/link { wallet, labAuth }` → `{ url, expiresInSec }`. The user opens `url` and presses Start. It works once and lasts 10
  minutes. **Whoever opens it receives this wallet's alerts:** send it to the user privately, never in a public reply or a group. If
  you can't reply privately, tell them to link Telegram in the app. Linking also sends their agent's messages and other Nexus
  notifications to that chat: tell them.
- **Phone:** switched on in the Nexus app, on that phone. You can't read whether it is on: say "if phone alerts are on".

**Keep alerts private.** A level can show where someone's position or stop is. Don't post a wallet's alerts in a public reply unless
the user asked for them there.

---

## Answering

**"Tell me when BTC hits 60k"** → `/add`. Then confirm from the reply, not from what they typed:

```
Alert set: BTC below $60,000. It was $60,850 when you set it.
You'll get one message, in the app and on Telegram. It doesn't place any order.
```

**"What alerts do I have?"** → the list. No `firedAt` = still waiting. With `firedAt` = already went off: give the time and `firedPx`.

**"Cancel my ETH alert"** → read the list, find its `id`, then `/remove`. More than one ETH alert → ask which.

**"Alert me if funding or news changes"** → these alerts watch price only. Say so. Don't set a price alert instead.

**"Move it to 62k"** → set the new one, then remove the old one, so one of the two is always waiting.

| Refused | Do |
|---|---|
| `too_close`, `too_far`, `bad_level`, `bad_coin` 400 | print `hint`, ask for another level or coin |
| `no_mark` 400 | the price couldn't be read: try once more, then say this coin can't have an alert right now |
| `too_many` 409 | 20 are waiting: ask which one to remove |
| `busy` 409, `lock_unavailable` 503 | nothing changed: try once more |
| `not_found` 404 | that `id` is gone: read the list again |
| `sign_to_save` 401 | check the text and `ts`, sign once more, retry once |

If it still fails, say no alert is set. Never say one is waiting unless the reply shows it.
