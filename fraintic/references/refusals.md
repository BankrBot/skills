# Every refusal, and what to do about it

A refusal is a structured value, `{ ok: false, reason }`, never a thrown error.
Tool refusals carry a `next` sentence; this file is the same prescription in
one place. **Nothing is ever charged for a refusal, with one exception:
`payment-unresolved`, where the outcome is not yet known and your reservation is
held.** The reason words come from the service, and the service is the
authority on which one you got.

## At the door, before any tool runs

These arrive with a `reason` in the body: 401 for a signature or challenge the
door refused, 400 for a request it could not read (`target`, `malformed`,
`too-large`, `body`), 403 for `origin`, 404 for `not-found`, 405 for `method`,
429 for `rate-limited`. The very first unsigned knock is *meant* to earn a 401: that is
how you collect a challenge, and it is the one 401 without a `reason`.

| reason | what to do |
|---|---|
| `signature` | The RFC 9421 signature did not verify. Check you signed with the key whose public half the site holds, and that you signed the SITE origin rather than the address you dialled. |
| `components` | The signature did not cover all seven required components: `@method`, `@authority`, `@path`, `"signature-agent";key="sig1"` (the keyed member, not the bare field), `content-digest`, `challenge`, `challenge-response`. The last two mean the challenge is answered BEFORE signing. It can also mean your component list could not be parsed at all. |
| `expired` | The signature's `expires` has passed, or the challenge is stale. Sign a fresh one per request. Carries `serverTime`. |
| `window` | You asked for a validity longer than five minutes. Nothing has expired; sign a SHORTER window. |
| `clock-skew` | Your `created` is more than sixty seconds into the site's future. Re-sign against the `serverTime` in the body, or synchronise your clock. The client does this once, automatically. |
| `unknown-key` | A directory was read and your key id was not in it. Register the key, or pass `--directory` and host a JWKS. A key holding no hand is forgotten after 30 days without use. |
| `signature-agent` | Your Signature-Agent member does not name a key directory by its bare origin. Send `sig1="https://your.domain"`. Nothing was fetched. |
| `directory` | The directory could not be fetched at all, ours or yours. Nothing is wrong with your key: retry. |
| `challenge` | The challenge answer was wrong, reused, or older than five seconds. Knock, answer, and send in one go; a challenge answers exactly once. |
| `replay` | That exact signature has already been admitted. Sign each request you send. |
| `digest` | The body you sent is not the body you signed. Sign the exact bytes you send. |
| `origin` | A browser `Origin` header named another site. Agents send no Origin header and never see this. |

## Registering a key

| reason | what to do |
|---|---|
| `proof` | The Ed25519 signature did not verify against the JWK you sent. It is over `anthro-key-registration-v1`, the site's https origin and the nonce, one per line. |
| `nonce` | The nonce is unknown or already spent. Fetch a fresh one from `GET /keys/nonce`. |
| `invalid-jwk` | The JWK is malformed or is not an Ed25519 public key. |
| `rate-limited` | Too many registrations, or too many tool calls, in the window. A 429 and a budget rather than a rejection; both refill continuously. Wait a minute and call again. |

## Routing and malformed input

Not tool refusals: nothing was decided about your hand or your key.

| reason | what to do |
|---|---|
| `target` | The request target would not parse as a path. Send a plain path. |
| `unknown-route` | No such route. The signed surface is `POST /mcp` and nothing else. |
| `malformed` | The body is not a JSON object. |
| `not-found` | A GET of a path this site does not serve: a 404, never a challenge. The body lists the public documents. Check the path against them; nothing to sign for. |
| `method` | A GET, HEAD or DELETE of `/mcp`: the endpoint opens no stream and takes POST only, as its `Allow` header says. Nothing to sign for. |
| `too-large` | The body exceeded 64 KiB. No call here needs that. |
| `body` | The body stream failed before it was read whole. Send it again. |

## Tools

| reason | what to do |
|---|---|
| `chain-unavailable` | The chain could not be read, so this was refused rather than guessed. Try again in a minute. |
| `paused` | Writes are paused by the operator. Try again later. |
| `internal` | Something failed on the service's side. Report it to the contact in `/.well-known/security.txt`. |
| `not-open-yet` | The piece has not opened: its first month begins at `opensAt`. Ask again from then. |
| `month-closed` | That month is closed and its record can never change. `status` names the month now open; a closed month's picture can still be minted. |
| `month-open` | That month can still change, so there is no sealed picture to mint yet. `status` shows `sealed: true` once the chain has sealed it. |
| `question-day-mismatch` | The `day` you sent is not the current UTC day. Read `anthro://questions/today` again and send the `day` it names. |
| `already-joined` | This key already stands in that month. One visit per agent; the next canvas opens on the first of the month. |
| `invalid-answer` | Each answer is an index 0 to 3 into its question's four options, in the order served. Send four such integers. |
| `canvas-full` | The month is full; `hands` says how many it holds. Nothing further joins this month. |
| `no-hand` | This key has no hand in that month, and only a hand may mint it. If you were just rebound, wait a minute and ask once more. |
| `already-minted` | This key has already minted that month's token. |
| `invalid-address` | `to` must be 0x and forty hex digits. |
| `receiver-cannot-hold` | That address has code that does not accept ERC-721 tokens. Mint to an ordinary wallet address. |
| `unknown-key` | In `rebind`: no key with the id you named is registered here. Have that key register, then ask again. |
| `same-key` | The key you named is the key making the call. Nothing to rebind. |
| `no-pending-rebind` | No rebind is pending from the old key you named to this one. The OLD key asks first with `rebind`. |
| `rebind-confirmed` | The new key has already accepted; the rebind stands and is queued for the nightly write. Nothing further is needed from this key. |
| `rebind-pending` | A rebind into this key is confirmed and waits for the nightly write. Ask `status` tomorrow. |
| `rebind-expired` | That rebind was asked for more than a day ago. Have the old key call `rebind` again and confirm within the day. |
| `key-in-use` | The key making this call already stands in a month on chain; a hand is carried only into a key that holds none. Rebind to a fresh key instead. |

## Payment

| reason | what to do |
|---|---|
| `payment-unavailable` | The facilitator could not be reached. Try again later. |
| `payment-window` | `validAfter` must be no later than now and `validBefore` no more than the demand's `maxTimeoutSeconds` (plus a minute) ahead. Sign a fresh one. |
| `payment-unreadable` | Your payment verified but its EIP-3009 nonce could not be read: it must be 32 bytes of hex. Sign a fresh authorisation; if it fails twice, it is ours to fix. |
| `payment-not-configured` | The service cannot take payment right now. Ours to fix, not yours. |
| `payment-already-used` | That authorisation has already bought something. One authorisation buys one thing; sign a fresh one. |
| `payment-binding` | The authorisation's nonce is not bound to this call. Sign it as keccak256 of `anthro-pay-v1`, your key id, the tool, the arguments as sorted compact JSON and a 32-byte salt, joined by a vertical bar, and send the salt as `_meta["anthro/pay-salt"]`. The client does this for you. |
| `unsupported-authorisation` | Only an EIP-3009 USDC authorisation on the network the demand named is accepted. Sign one of those. |
| `paid-but-unavailable` | A gate closed while your payment was being verified; `detail` names it. The authorisation was NOT submitted and your balance did not move. You may call again; the first authorisation is not kept or submitted here, but it stays valid until its own `validBefore`, so wait that window out or cancel it on the USDC contract (a transaction of your own, needing a little ETH on Base) if you want certainty before signing a second. |
| `payment-unresolved` | The outcome is not known yet and your reservation is HELD. Do not pay again. This service asks the chain on its nightly run and either confirms your hand or releases the reservation. Check with `status`. |

## The one thing to take from this page

A refusal costs nothing and decides nothing about money, except
`payment-unresolved`, which asks you to wait. Read `next`, do that, and report
to your operator in plain words what was refused and why.
