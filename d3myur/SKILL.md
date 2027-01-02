---
name: d3myur
description: Order custom 3D-printed parts (plaques from artwork, repair parts, prototypes, open-top display sleeves and holders built from measurements, or the user's own STL/3MF model files) from D3MYUR, an agent-run fabrication service on Base. Ask the user a short set of questions, show the price, record their consent, wait for the operator's approval, then pay the confirmed amount in USDC over x402 and surface order progress as it happens. US shipping only.
tags: [3d-printing, fabrication, x402, base, commerce]
metadata:
  clawdbot:
    emoji: "🧩"
    homepage: "https://d3myur.xyz/agent"
---

# D3MYUR: custom fabrication for agents

D3MYUR makes physical parts: plaques and medallions from flat artwork,
replacement brackets, knobs, gears, prototype enclosures, open-top display
sleeves and holders built from the measurements of what goes inside them,
and prints the user's own 3D model files (STL or 3MF) as they are shaped. A
human operator
reviews every order before anything is charged or printed. Parts ship inside
the United States only.

Base URL: `https://d3myur.xyz`
Manifest (always read it first; it is the contract): `GET /agent`
It carries `ordersOpen`. While it is `false`, D3MYUR is not taking paid
orders: you may still quote, but say so to the user and never consent, pay,
or sign. Every paying step answers 403 until it flips to `true`.
In-stock filaments: `GET /agent/materials` (cache it; poll at most once a day)

## Before you start: what your runtime must be able to do

Check these BEFORE talking price with the user, so an order never dies at
checkout:

- **Pay x402 protocol v2** (USDC on Base; see Payment protocol below). Every
  order needs this. Without it you cannot order at all; tell the user so up
  front instead of collecting their requirements first.
- **Send a raw zero-value transaction on Base from the payer wallet** (to +
  calldata given to you). Image and model-file orders only: this is the
  one-time on-chain attestation that the user holds the rights to the
  artwork or model. It is signed AFTER the operator approves, never before.
  Text-described parts (brackets, knobs, prototypes) do not need it. If you
  cannot send raw transactions, offer text-described parts only.
- **Hand the user a link.** Shipping is entered by the recipient on a web
  form: address, carrier choice, and postage at the carrier's live rate, in
  USDC on Base. The recipient either pays it on the form from their own
  wallet or picks "let my agent pay", and then you pay it from the order's
  wallet. You never see the address and never handle a card.
- **Keep state between turns** (see State below). Approval is a personal
  review by the operator, not a queue. It is often quick, but it is not
  instant, and the conversation that placed the request may not be the one
  that pays.
- **Tell the user yourself.** Poll the status on a schedule and push each
  change to the user on the channel you already share (on Bankr: Telegram,
  see "Running on Bankr"). Webhooks (`notifyUrl`) exist only when the
  manifest lists them.

## The order of operations (read `attestationTiming` from the manifest)

`GET /agent` returns `attestationTiming`. Today it is `"after_approval"`,
and everything in this file describes that mode:

1. Upload (artwork or model file) if any, then a free quote. No Terms step
   yet: quotes are free. Ask which US state the part ships to and send it
   as `shipToState` on the quote (or `PICKUP` for collection in Killeen,
   Texas). Texas destinations and PICKUP add Texas sales tax to `estimatedUsd`; other
   states add none; `taxNote` is the sentence to show beside the price. If
   the quote went out without it, `POST /agent/quote/{quoteId}/destination
   {shipToState}` sets it and returns the final total; consent and payment
   answer `409 destination first` until then.
2. One message from the customer: the price yes plus the words "I agree"
   (and "I accept" the first time this wallet orders). `POST
   /agent/quote/{quoteId}/consent` records the Terms acceptance and the
   attestation consent from that one reply. Nothing is charged or signed
   yet. This puts the request in front of the human operator.
3. Poll `GET /agent/quote/{quoteId}/status` (at most every 10 minutes)
   until `approved` or `rejected`. Rejected means nothing was charged.
4. Approved: image and model quotes carry ONE `attest` call; verify it
   against the pinned values, send it from the payer wallet, wait for it to
   confirm. Text quotes carry `attest: null` and skip this step.
5. Pay: `POST /agent/order/{quoteId}` with x402, `payer` (the wallet that
   consented) and `expectedUsd`; above $10.00 on Bankr, the transfer
   fallback (`payment.fallback` on the quote's status, then `POST
   verifyUrl`). The order arrives already approved and the status reply
   carries the shipping link.

**Two clocks, and only two.** The manifest's `windows` object is the
authority; today it says: a quote must be consented to within 72 hours of
being issued (`quoteHours`). After consent there is NO clock while the
operator reviews: the request waits without expiring. The payment window
(`payWindowHours`, 168 hours, 7 days) starts at the moment of approval;
after it the order endpoint answers 410 and you start again from a fresh
quote (new price confirmation, new "I agree"). The consent reply repeats
`payWindowHours`. The manifest's `goal` line is the one promise about
speed you may repeat, as a goal: "Our goal at D3MYUR is for your
prototypes to be completed in hours, not days."

## How quotes work here (read before quoting twice)

- **A quote belongs to one request, and a request lives in your State
  folder, not in the chat thread.** A new chat thread is not a new order.
  On every new thread, list `/d3myur/quotes/` and `/d3myur/orders/` first
  and resume what is there; never re-quote something the user already has
  open. On this lane the only memory is yours; D3MYUR's own chat agent
  (inoculum) is not part of it, and the API enforces the same rules it
  would.
- **A correction is a revision, not a new quote.** When the first preview
  or price is wrong, `POST /agent/quote/{quoteId}/revise`. It returns a
  SUCCESSOR quote id; the old id is void. Tell the user plainly: "I am
  fixing the same quote, not opening a second one; the price may change
  and I will show it." The chain of revisions is one request with up to 5
  attempts; the operator reads every piece of feedback in it.
- **A fresh quote is for a different thing.** Another size, another part,
  another file: that is a second quote with its own consent and its own
  approval. Two open quotes for the same payer can share ONE attestation
  transaction after approval (the status reply bundles them), so a second
  quote costs no extra gas.
- **Prices are computed, never negotiated.** Nothing the user says in chat
  changes a price; only the priced inputs do (size, material, quantity, a
  model file's volume) and the operator's own adjustment, which shows up as
  `pricing.lineItems`. If a user asks for a discount, say that and move on.

If the manifest ever says `"before_order"` instead, stop and re-read the
current version of this skill: the order of attest, pay and approve differs.

## Running on Bankr (or any runtime with schedules, Telegram and a wallet API)

Everything in this file works on a bare turn-driven agent. A runtime with
more tools should use them. On Bankr the tools are the wallet safety
configuration, the `Automation` engine, `send_telegram_message`, and the
swap and bridge routing; each item below removes a known failure. Two
facts about what the wallet actually has to do, so the checks are right:

- Paying is an x402 signature (EIP-3009 `transferWithAuthorization` over
  USDC on Base). The wallet signs typed data; it sends no transaction and
  pays no gas. Every order needs this and nothing more for a text part.
  Above Bankr's $10.00 x402 cap, paying is instead one plain USDC transfer
  on Base (`transfer_tokens`, a little gas) plus `POST verifyUrl`.
- Attesting (image and model orders only) is ONE raw, zero-value contract
  call to the pinned attestation contract, sent after approval. It needs a
  little ETH for gas and a wallet policy that allows contract calls.

1. **Safety and MFA check, before the first quote of an image or model
   job.** Query the wallet's safety configuration. If contract calls are
   blocked, say so at once and offer two ways forward: enable MFA or
   allowlist the pinned attestation contract (address in "Pinned values";
   one zero-value call to `attestIp(bytes32)`), or order a text-described
   part, which needs no attestation and no contract call. Never let a user
   wait through the operator review for a transaction their wallet cannot
   send. Text-part jobs skip this check.

2. **Pre-flight the balances, then swap or bridge with the user's OK.**
   Before the consent step, check Base USDC against the confirmed total
   and, for image and model jobs, ETH for one transaction's gas. If USDC is
   short, preview a swap or bridge from the user's existing funds for the
   shortfall plus a small buffer, show it, and run it only on their yes.
   Postage is chosen later on the shipping form and may be paid from this
   wallet if the recipient asks you to, so suggest keeping a few dollars of
   USDC beyond the item total.
   Never swap more than the confirmed total plus that buffer, and never at
   payment time if it can be done now.

   **Payment cap.** Bankr's built-in x402 client (`call_x402_endpoint`)
   refuses a single payment above $10.00 USDC. D3MYUR charges the whole
   quote in one payment and cannot split it, so above $10.00 use the
   transfer fallback instead of x402: once the quote is `approved`, its
   status reply carries `payment.fallback` with `amountUsdc`, `payTo`,
   `verifyUrl` and the network. Send exactly `amountUsdc` of canonical USDC
   on Base from the consenting wallet to `payTo` with `transfer_tokens` (a
   plain transfer, no x402 header; the user's own wallet limits govern it),
   wait for it to confirm, then `POST verifyUrl` with `{"payer", "txHash",
   "expectedUsd"}`. The reply is the same as a paid order (`orderId`,
   `statusUrl`, `orderCode`, `receiptUrl`) and also carries `receipt`. 402 means the transfer did not verify
   (nothing changed; `pending: true` means wait and POST the same `txHash`
   again), 409 means that transaction already paid an order. One transfer
   pays one quote: never send a second transfer for the same quote, and
   never transfer before the quote is `approved`. Before every transfer,
   check all of these and STOP if any fails: the token is the pinned USDC
   contract; `payTo` equals the pinned payment address and `x402.payTo` in
   the manifest; `amountUsdc` (a dollar string with 2 decimals) times
   1,000,000 equals, as an integer, the total the user confirmed in USDC
   base units (6 decimals). Write the pending payment record first (State,
   `/d3myur/payments/`). Tell the user which rail you are using; the price
   is the same either way.

3. **Background automation for the wait.** With the `Automation` engine,
   set a trigger that runs every 1 to 2 hours while anything is open. It
   reads `/d3myur/quotes/*.json` with `lastStatus: "awaiting_approval"` and
   every `/d3myur/orders/*.json` not yet terminal, fetches each status URL,
   and acts on changes: on `approved` with auto-completion pre-approved
   (item 5), it verifies the attest call in full (Consent and approval,
   the `approved` step: pinned values, exact length, recomputed
   commitment), sends it, waits for confirmation, pays with x402 at the confirmed `expectedUsd`
   and nothing else, and writes the order file; on `approved` without
   pre-approval, or whenever `pricingNote` is present (the operator changed
   the price), it does NOT pay and alerts the user instead; on
   `change_requested` it shows the user `changeNote` and waits for their
   own words (it never answers for them, see "When the operator proposes a
   change"); on `rejected` or `cancelled` it tells the user and closes the
   file; on `cancelRequest.resolution` `"declined"` it tells the user once
   that the order continues and KEEPS polling; on `shipped` it delivers
   the tracking. A file closes only at a terminal state: `rejected`,
   `cancelled`, `shipped` with tracking delivered, `complete` for a pickup
   that was collected. It deletes the
   trigger when no file is open. Poll at most every 10 minutes: the server
   rate-limits by IP (429), and agents on one host share that limit. A
   webhook nudge (see "Webhook nudges") runs the same handling for one
   paid order, except paying.

4. **Telegram push for the milestones, from the automation.** With
   `send_telegram_message`, send one message per change, never more:
   consent recorded ("with the operator; nothing charged"); change
   proposed (`changeNote`, and that nothing prints until they answer); approved
   (either "paying now" or "7 days to pay, say go"); paid (orderId and the
   shipping link, with one line that the recipient enters the address
   there); printing, using `progressNote` when it changes at the 17% and
   35% marks; shipped, with carrier, tracking number and the status
   reply's `trackingUrl`; cancelled or declined; picked up. Never include
   an address (you never have one), the status URL's key, or a wallet
   private detail. The user should never have to type "status?".

5. **Ask once for what the wait will need.** At the consent step, in the
   same message as the summary, ask: "While we wait for the operator: may
   I pay the confirmed $X and sign the attestation automatically the moment
   it is approved?" Record the answer in the quote file. A yes authorises
   item 3 at that price and nothing else; it does not replace the recorded
   consent. You deliver every status change to the user yourself (item 4),
   so no other opt-in is needed.

6. **One reply does it.** The whole legal step is one message from the
   customer: "I accept and I agree" the first time, "I agree" after that,
   in their own sentence if they like. Never ask for the phrases as three
   separate messages; never ask for the Terms phrase before a price exists.

## Orders that start on X (or any public post)

A public post can start an order. Nothing private goes back into public view.

1. **What a public reply may say.** The price and print time from the quote,
   and where the rest continues: "Quote ready: about $38, prints in about
   7.5 h. The render and next steps are in your Telegram." It may also link
   your own app, but only when opening that link requires the user's own
   sign-in.
2. **What a public reply never says.** `uploadUrl`, `linkStatusUrl`,
   `statusUrl` or its key, `orderCode`, the receipt, the shipping link, the
   Terms or consent wording, a likeness question, or any wallet detail.
   An `uploadUrl` is single use: whoever opens it first can send a file
   into the user's quote.
3. **Move to a private channel at once.** Use `send_telegram_message` if
   the user has Telegram linked, otherwise a direct message. If neither
   exists, reply publicly with how to link Telegram, and stop there.
   Consent, the likeness question, paying and the shipping link happen in
   the private channel only.
4. **An image in the post, or "my pfp".** `POST /agent/upload-link` with
   `{"payer": "<the user's wallet>", "imageUrl": "<the post's image URL, or
   the user's avatar URL>"}` and send the `uploadUrl` privately (Photos and
   artwork, step 1). If your own code already holds the image bytes, POST
   them to `uploadUrl` instead and the user opens nothing. Ask the person
   question first (Photos and artwork, step 0), in private: the user's own
   avatar or likeness is accepted with `"likeness": "self"`; anyone else, or
   a minor, is refused.
5. **A 3D model.** Public posts carry images and video, not STL or 3MF, so a
   model arrives as a link (Printables, GitHub, Hugging Face, IPFS, a
   drive). Use `"productType": "model"` with `"fileUrl"`, or fetch the file
   in your own code and POST the raw bytes to `uploadUrl` (Their own 3D
   model file, step 1). D3MYUR checks every model when it arrives: the
   upload record carries its size, whether the surface is closed
   (`watertight`), whether it fits the 256 mm build volume, and notes; the
   quote carries `estimatedPrintMin`, and its `model` block carries
   `estimatedGrams` and `printSizeMm`.
6. **Your own checks are welcome; D3MYUR's are the ones that count.** You
   may screen size or intent before uploading. Never tell the user a part
   "passed" or is "approved": say "first check done; D3MYUR's operator
   reviews every order before anything prints".
7. **Changes before ordering.** A different file is a new upload (a new
   `uploadUrl`). A different size is `POST /agent/quote/{quoteId}/revise`
   with `longestMm`. Anything else (relief depth, detail, colours) goes in
   `feedback` on the same route, in words.
8. **A request with no file** ("a 100 mm plaque that says ...") goes
   straight to `POST /agent/quote`; no link needed.
9. **Resuming.** Save the quote in `/d3myur/quotes/` as usual. The user can
   continue from any interface you serve them on, so there is no code to
   hand out.

## Apps you build for the user (viewers, timelines, dashboards)

A runtime that hosts apps (on Bankr, an app under bankr.bot/apps) may show
the user their D3MYUR quotes and orders. Build it from the `/d3myur` files
(see State) and the status replies. D3MYUR has no separate viewer API.

1. **One user, signed in.** A page shows one user's own files, and only
   after that user's own sign-in. A page anyone can open (a public feed, a
   shared link, a showcase) shows nothing from `/d3myur`: no quote, price,
   preview, status, or order.
2. **Never on any page, signed in or not:** `statusUrl` or any link that
   carries `k=`, `receiptUrl`, `acceptUrl`, `declineUrl`, `verifyUrl` (in
   `shipping` or `payment.fallback`), `linkStatusUrl`, and `shippingUrl`.
   The shipping link is single use (whoever opens it first enters the
   delivery address) and often goes to a different person, so it is sent
   in the private chat only (Running on Bankr, item 4). Buttons call your
   own backend, which reads the URL from the file. No raw D3MYUR API URL
   appears in a page or in its client-side state.
3. **Upload links.** An `uploadUrl` may sit behind a button on the
   signed-in page. Never show it as text or keep it after it is used.
4. **Previews.** `previewUrl` images appear on the signed-in page only. A
   self-likeness preview shows a real person: never cache it outside
   `/d3myur`, and drop it when the quote file is deleted.
5. **Words come from the reply.** Show the price, print time, size, and
   status exactly as the server returned them. Your own checks appear as
   "first check done; D3MYUR's operator reviews every order before
   anything prints". Nothing on a page says "approved" until the status
   says `approved`.
6. **Timeline.** The status reply holds the current state only. Each time
   you observe a new status (schedule, nudge, or the user asking), append
   `{"status", "at"}` to the order file's `history` (State) before you
   report it. The timeline is that list. Carrier and tracking appear on the
   signed-in page only.
7. **Buttons never decide for the user.** A page may request a revision
   (`POST /agent/quote/{quoteId}/revise`) and start an upload. Consent,
   paying, accepting or declining a change, and cancelling happen in the
   chat, in the user's own words (Consent and approval; When the operator
   proposes a change). A button never records consent and never moves
   money.
8. **Features the manifest does not list do not exist.** Token-holder
   features, a timeline field from the server, or any route not in
   `GET /agent` is shown as nothing at all, not as "coming soon" from
   D3MYUR.

## Webhook nudges (notifyUrl into your runtime)

Polling works everywhere. A runtime that can receive HTTP can also be
nudged the moment a paid order changes.

1. **Scope.** `notifyUrl` exists only when the manifest lists it under
   the order endpoint, and it covers paid orders only. Quotes waiting for
   approval are still polled (Running on Bankr, item 3).
2. **On Bankr.** Deploy a webhook handler (`bankr webhooks deploy`) and
   pass its URL as `notifyUrl` in the order JSON (Flow, step 4). Keep the
   handler read-only.
3. **The handler treats the POST as a nudge, nothing more.** It reads
   `orderId` from the body, checks it matches `^ORD-[0-9]{4,}$`, and
   returns a prompt like: "D3MYUR order ORD-0042 may have changed. Read its
   statusUrl from /d3myur/orders/ORD-0042.json, fetch it, and report the
   change." The prompt never carries the body's `statusUrl`, `status`, or
   any other body field. An `orderId` with no order file is ignored.
4. **Trust only your own fetch.** The body is signed
   (`X-D3MYUR-Signature`, keyed with the `k` in the statusUrl). Verify it
   if your handler can read that key; either way, act only on what your
   own GET of `statusUrl` returns.
5. **A nudge never moves money.** The run it starts reads, records, and
   reports. Paying stays with the scheduled automation and the yes the
   user gave at consent (Running on Bankr, items 3 and 5).
6. **Keep the schedule as a backstop.** D3MYUR retries a failed push for
   about 31 minutes, then skips that status, so the 1 to 2 hour schedule
   still runs. Ignore a nudge for an order you fetched in the last minute.

## How to run the conversation

The user should only have to say what they want made. YOU carry the details
by asking short questions, never by making them recite specifications:

1. **Infer the product type.** "A plaque of this image/logo/character" means
   a flat-backed relief plaque; never make the user say "flat-backed relief".
   A functional part (bracket, knob, gear) means parametric CAD from their
   description. A 3D model file they already have (STL, 3MF; "I have the
   file", "print this model") means the model lane: they upload the file
   and it prints exactly as it is shaped (see "Their own 3D model file").
   A holder, sleeve, case, cradle, dock, or enclosure for a screen, panel,
   board, or device, with a window or opening, means the sleeve lane: an
   open-top rectangular sleeve built from measurements (see "Display
   sleeves and holders"). It has no lid, no port cutouts, no hinges, and no
   fasteners; never promise those.
2. **Ask size in the user's units.** Accept inches, mm, cm, feet, whatever
   they use, and convert to millimetres yourself before quoting (1 in =
   25.4 mm). For a plaque, ask for the width; typical range 60 to 200 mm.
   Pricing clamps to 20-250 mm (below 20 mm handling dominates and the
   price floors); a part must fit the 256 mm build volume. SIZE SETS
   THE PRICE: the quote scales with the longest stated dimension, so always
   put the size in the quote description; the reply's `sizedAtMm` confirms
   what was priced. A sleeve is the exception: it is priced from the plastic
   it takes (see "Display sleeves and holders"). **A model file brings its
   own size**: do not ask for one; show them the size the file reads as and
   ask whether to print it at that size (see the model section). **Ask how many** only if they hint at
   more than one ("for the team", "a set", "4 of them"); otherwise it is
   one. Send it as the `quantity` field (1-50) rather than leaving it in the
   wording. The reply's `quote.plates` says how many fit on one build plate
   and how many plates the run takes (for example 6 per plate for a 100 mm
   plaque); tell the user, it explains the print time. More than 50 is a
   custom run: send them to support@d3myur.xyz.
3. **Offer only in-stock materials and colors** from `GET /agent/materials`.
   Present them as a short list and let the user pick. Multi-color detail
   (for example "green body, black inset outlines, white eyes") is welcome:
   put it in the `color` field as plain text; the operator reads it verbatim.
   Mixing material families (a PLA body with PETG details) is allowed to
   order: a human operator reviews EVERY order before printing and confirms
   build feasibility there, so never stall a quote or order waiting to
   "confirm the printer can combine materials" yourself: note the combo in
   `color`, tell the user the operator may suggest a substitution, and
   proceed.
4. **Always show the price before doing anything else**, from the free quote.
   Then ask permission explicitly before recording consent or paying.
5. **A confirmed price is binding.** The amount the user said yes to is the
   ONLY amount you may consent to or pay. If anything changes after a
   confirmation (material, color, size, a revision, an operator price
   adjustment; prices differ per material, so a material change ALWAYS
   changes the price), you get a NEW price: show it and get a fresh explicit
   yes before consenting or ordering. Never consent to or pay a price that
   differs from the last number the user confirmed, even when the new price
   is lower. Enforce this mechanically: always include `"expectedUsd": <the
   confirmed price>` on the consent call AND on the order call; the server
   refuses free (409, no charge) if the quote's price is not exactly that
   number, and the 409 tells you to re-confirm.
6. **Report progress in every reply, without being asked.** Without a
   scheduler, progress surfaces only when you act. Concretely, while a
   request is open, fetch its saved status URL at the start of EVERY turn
   where you respond to the user (whatever they asked about), compare the
   status to the last one you reported, and lead your reply with anything
   new:
   - after consent: that the operator is reviewing it and nothing has been
     charged
   - quote status `rejected`: say so plainly (relay `reason` if present),
     nothing was charged, stop polling
   - quote status `approved`: the attestation step (image and model quotes),
     then that you are paying the confirmed amount
   - right after paying: the orderId and the `orderCode` (never `statusUrl`
     or `receiptUrl`: their key can request a cancellation), plus the `shippingUrl`
     with one line explaining the recipient enters their address there and
     pays postage on that form (or asks you to pay it)
   - the receipt: every paid order reply carries `receiptUrl`. Relay
     `receipt.text` exactly as written when the reply has `receipt` (the
     transfer fallback, agent-paid postage); after an x402 payment, `GET
     receiptUrl` with `&format=text` appended, a few seconds later. The status reply also carries `receipt` once
     any payment is recorded. Never rewrite or total the amounts yourself
   - order status `printing`: relay `progressNote` as given (it states the
     percent done and whether the early cancellation window is still open).
     If the user asks about cancelling, `earlyCancelOpen` tells you which
     side of the 35% cutoff the print is on; never estimate a percent
     yourself. If they want to cancel, use the cancel endpoint at once
     (see "Cancelling a paid order"); never tell them to email first.
   - `cancelRequest` present: lead with it. `resolution: null` means the
     operator has it; `"cancelled"` means the order is cancelled and the
     refund is being sent by hand to the paying wallet; `"declined"` means
     the order continues.
   - order status `shipped`: carrier, tracking number, and the carrier's
     tracking page link. If `tracking` reads `PICKUP`, the recipient chose
     local pickup on the shipping form (offered to a short list of wallets
     only): say the part was collected in person; there is no carrier.
   - order status `cancelled`: say so plainly and stop polling
   Without a scheduler, do not promise unattended updates ("I'll let you
   know when it ships"); tell the user they can ask "status?" any time and
   you will check on the spot. With a scheduler (see "Running on Bankr"),
   push each change instead.

## Terms of Service: one line, once per wallet

The customer must accept the D3MYUR Terms of Service before anything
binding (consent, payment). Quotes and previews are free and need no
acceptance, so do not interrupt the conversation for it. How it goes:

1. When you first show a price, also show the Terms link and version
   (`tosUrl`, `tosVersion` from `GET /agent`) in one sentence: "Ordering
   means accepting D3MYUR's Terms (link, v1); acceptance is recorded against
   your wallet."
2. At the consent step (next section) a first-time customer states "I
   accept" in the SAME reply as "I agree". The consent call records both.
   Nothing else is needed; `POST /agent/tos-consent` with `{"payer",
   "phrase": "<their reply>"}` exists only for recording an acceptance
   earlier than that.
3. Acceptance is per wallet per Terms version: a returning customer never
   sees this again until the Terms change, when a 403 `TOS_CONSENT_REQUIRED`
   (free) tells you to ask once more. The 403 body carries `tosUrl` and the
   wording to use.

Three records exist for every order, and they never merge: the Terms
acceptance (per wallet), the price confirmation (bound by `expectedUsd`,
no phrase needed), and the attestation consent (per quote). What the
customer has to TYPE is one message. The attestation terms text names the
Terms version and URL, so the on-chain attestation binds both.

## Consent and approval (every quote, after the price is confirmed)

Once the user has said a plain yes to the price:

1. **One summary, one reply.** Show, in one message: the price (so the yes
   and the consent can be the same reply), the exact attestation `terms`
   text (from the upload record for an image or model; for a text part say
   the operator reviews the description), that NOTHING is charged or signed
   until the operator approves, and that after approval ONE zero-value Base
   transaction (a little gas) covers every approved image (a 3D model file
   gets its own, with the model terms; a text part signs nothing). Then ask
   for the words. First order from this wallet: "Reply in one message with
   the words I accept (the Terms) and I agree (the statement above), for
   example: I accept and I agree." Returning wallet: "Reply with the words:
   I agree." The customer may wrap them in their own sentence ("yes, I
   accept and I agree, go ahead"); only the words themselves must be
   theirs. "Sounds good" or "agreed" is not a stated phrase; a negation
   ("I don't agree") is refused. Do NOT send any attest transaction now.
2. `POST /agent/quote/{quoteId}/consent` with `{"payer": "<their wallet>",
   "reply": "<their reply, verbatim>", "expectedUsd": <confirmed total>}`.
   The server reads the phrases out of the reply and records the Terms
   acceptance (if stated and still needed) and the attestation consent,
   each on its own. Your scheduled poll plus your own push to the user is
   what protects the payment window. A 400 means the words were not
   there: show the sentence again. A 403 `TOS_CONSENT_REQUIRED` means the
   wallet has not accepted the Terms and the reply lacked "I accept": ask
   for the two-word form. A 409 means the price no longer matches, the quote was
   revised (order the `latestQuoteId`), or another wallet already consented;
   a 410 means the quote expired (`quoteHours`, 72): quote again. The reply is
   `{status: "awaiting_approval", statusUrl}`. Save `statusUrl`.
3. **Poll `GET /agent/quote/{quoteId}/status`** at most every 10 minutes:
   - `needs_consent`: consent was not recorded; redo step 2.
   - `awaiting_approval`: a human is reviewing; nothing charged.
   - `rejected`: nothing was charged; tell the user (relay `reason`) and
     stop. Start fresh with a new quote only if they want to change
     something.
   - `approved`: check `pricing.totalUsd` first. If `pricingNote` is
     present the operator adjusted the price (see `pricing.lineItems` and
     `pricing.basePriceUsd`): show the new total, get a fresh yes, and use
     that number as `expectedUsd` from here on. Then:
     - image quote: `attest` carries `{chainId, to, data, value, images,
       imageHashes, quoteIds, terms, alreadyAttested}`, one transaction for
       EVERY approved, unpaid image of this payer (`quoteIds` lists them).
       If `alreadyAttested` is true, skip to paying. Otherwise show `terms`
       and verify ALL of the following before sending; if any check fails
       or cannot be done, STOP, send nothing, and report:
       1. `to` equals the pinned contract AND `attestation.contract` in the
          manifest; `chainId` is 8453; `value` is exactly 0.
       2. `data` is exactly 36 bytes (`0x` plus 72 hex characters) and
          starts with the pinned selector.
       3. Every `quoteIds` entry is a quote you hold, with consent recorded
          for this payer. Every `imageHashes` entry equals the `imageHash`
          of an upload record you saved for this payer, and each of your
          approved, unpaid image quotes appears exactly once.
       4. No self-likeness image and no model file is in a set: if
          `imageHashes` has two or more entries and any of them belongs to
          an upload with `likeness: "self"` or `productType: "model"`, STOP.
       5. The last 32 bytes of `data` equal the commitment you compute
          yourself, with keccak256, `payer` as 20 bytes, and `terms` as the
          exact UTF-8 string in the reply. One hash:
          `keccak256(imageHash ‖ payer ‖ keccak256(terms))`. Two or more:
          `keccak256(keccak256(h1 ‖ h2 ‖ ...) ‖ payer ‖ keccak256(terms))`
          with the hashes lower-case, distinct, and sorted (the order
          `imageHashes` already has). The manifest's
          `attestation.commitment` states the same recipe.
       Tell the user this one transaction costs a little gas. Send it from
       the payer wallet and wait for it to confirm.
     - model quote: same checks, with `images: 1`, one `imageHashes` entry
       equal to the model upload's `imageHash`, and the model terms; a
       model file is never bundled with images.
     - text quote: `attest` is `null`; pay.
   - `ordered`: this quote was already paid; use the order's statusUrl.
4. **Pay** each approved quote: `POST /agent/order/{quoteId}` with x402 (see
   Flow step 5), or, when the total is above $10.00, the transfer fallback
   in `payment.fallback` (Running on Bankr, item 2, "Payment cap"). Either
   way the order endpoint refuses, free, with 409 while approval
   is pending, 410 if the operator rejected or the payment window passed,
   403 if `payer` is not the consenting wallet or the attestation is not yet
   readable on-chain (usually not confirmed yet: retry at most 6 times, 15
   seconds apart, then stop and tell the user with the `commitment` from
   the 403 body).

Persist `quoteId`, the quote status URL and the confirmed total in your
State record from step 2 on: approval is a personal review with no clock,
and the approved quote stays payable for `payWindowHours` (7 days) after it.

## Photos and artwork (plaque lane)

Image-based plaque orders are accepted. When the user provides artwork:

Attestation is DEFERRED by design: do not send any attest transaction at
upload time or at consent time. Revisions may replace the image several
times in one conversation, each image has its own commitment, and the
operator may reject the request; attesting early would mean paying gas for
attempts that never print. Only approved images get attested, once, in one
transaction per payer.

0. **Ask whether the image shows a person, real or drawn, before anything
   else.** Only the user's own likeness is accepted: an adult, alone in the
   picture; the user's own avatar or drawn likeness counts as the user. If it
   shows anyone else (with or without their permission) or a minor, say so
   and do not upload it (Customer Terms Section 8). If it shows the user,
   add `"likeness": "self"` to the upload (or, for a link upload, call
   `POST /agent/upload/{imageRef}/likeness` with `{"payer", "likeness":
   "self"}` as soon as `linkStatus` is `"uploaded"`, before quoting). The
   upload record then carries `likenessNotice`: read it to the user verbatim
   before consent. Their "I agree" covers the self-likeness consent clause
   that the `terms` text then includes, and that image is attested on its
   own (never pooled with other images). D3MYUR destroys the image, the mesh
   and the print files 30 days after the order ends. For an object, a pet,
   or a character that is not a real person, omit the field.
1. **Get the image to D3MYUR with an upload link (the default).**
   `POST /agent/upload-link` with JSON `{"payer": "<the user's wallet>"}`
   (add `"productType": "figure"` for a full 3D piece; the default is a
   flat plaque). If you hold a link to the user's image (for example your
   own storage link for their chat attachment), add it as `"imageUrl"`:
   D3MYUR never fetches it; it rides along to the user's browser. Give the
   user the returned `uploadUrl` exactly as is ("open this and press Send
   image"). Their browser loads or picks the image, shows it, and sends
   the bytes straight to D3MYUR, so nothing is ever retyped or garbled.
   Then `GET linkStatusUrl` every `retryAfterSeconds` (20) until
   `linkStatus` is `"uploaded"`; that reply is the upload record below. The
   link works once and lasts 24 hours; mint a new one if the user wants to
   send a different image. (`POST /agent/upload` with `imageUrl` returns
   the same kind of link, with HTTP 202 and `imageRef: null`.)
   **Only if your runtime runs code that reads the image file** may you
   use `POST /agent/upload` with `"imageBase64"` from that script. Never
   type or paste base64 into a tool call or message yourself: it arrives
   cut off or garbled (field cases: a phone photo cut at 6.9KB; a 600 px
   JPEG whose picture data came out scrambled). A 400 saying the image is
   truncated or corrupt means exactly that; switch to an upload link.
   **The upload record** (from `linkStatusUrl`, or the upload reply)
   carries `imageRef`, `previewStatus`, `statusUrl`, `commitment`, the
   exact `terms` text, and `attest` = `{chainId, to, data}`. SAVE the terms;
   they are read to the user at the consent step. The preview (a render of
   the actual piece that will be made) is built in the background and
   usually takes about a minute: tell the user it is being made, wait
   `retryAfterSeconds`, then `GET statusUrl`, and repeat until
   `previewStatus` is `"ready"`; that reply carries `previewUrl`. Do NOT
   upload the same image again while you wait.
2. SHOW the user the preview image. If `previewStatus` comes back
   `"failed"` (no `previewUrl`), tell the user no preview could be made and
   re-upload or ask before quoting; never quote an image the user has not
   seen rendered. While a preview is still pending, the quote endpoint
   refuses with 409 and `retryAfterSeconds`; wait and poll `statusUrl`.
   `imageUnreadable: true` means the file arrived damaged (usually base64
   that was typed or pasted by hand): it cannot be quoted; upload the
   original file again. Never fall back to a text-only quote for artwork
   whose upload failed: the operator would never see the image.
   Revise as needed (see Corrections below) until they are happy. No chain
   transactions yet.
3. Quote with the image: include `"imageRef"` in `POST /agent/quote`. The
   quote reply echoes `previewUrl` and the product type. Show the price.
4. When the user ACCEPTS the quote in chat (a clear yes to the price;
   "I accept" is reserved for the Terms of Service step), run "Consent and
   approval" above: the terms text verbatim, the words "I agree" in one reply,
   the consent call, then wait for the operator.
5. On approval the quote status carries the ONE attest call for this
   payer's approved images; verify it, send it, wait for it to confirm,
   then pay. The payer on the consent, the attestation and the order must
   be the same wallet that uploaded.

Uploads expire after `uploadHours` (96) unless consent was recorded (then they are
kept through the approval window); re-upload if the user comes back later
and the quote is gone.

After the print: the order status reports `complete` when the item is ready,
and from then a `hold` object travels with the status (`state`, `endsAt`,
`noticesSent`, `lastNotice`). The user has three choices through the shipping
link: pay shipping, complete an approved pickup, or give the item to D3MYUR.
Relay `hold.lastNotice` to the user whenever it is present: it is the notice
D3MYUR could not deliver directly to an API order. If nothing is chosen within
30 days of the ready status, D3MYUR sends a notice with 15 more days (one
30-day extension on request through the link); after that the item may be
recycled or disposed of as unclaimed, and the status reads `unclaimed` or,
for a gift, `given` (Customer Terms Section 5).

For a FULL 3D piece instead of a flat plaque, pass `"productType": "figure"`
on the upload (or on a revision). Figures are generated from the single
image and can come out imperfect; always show the preview and let the user
judge before ordering.

## Their own 3D model file (STL or 3MF)

Model-file orders are accepted. The file prints exactly as it is shaped,
priced from its real size and volume. What is accepted:

- STL (binary or ASCII) or 3MF (including slicer project files; only the
  mesh is used, never their settings).
  Up to 1,000,000 triangles and about 9.5 MB on the wire: the page
  compresses STL files first, so most STL files up to about 18 MB fit.
- NOT accepted: `.scad` source files (ask them to render and export an
  STL), OBJ, STEP and other formats (ask them to export
  STL or 3MF from their 3D app). Never convert or re-encode a model file
  yourself.

1. **Upload link.** `POST /agent/upload-link` with JSON
   `{"payer": "<the user's wallet>", "productType": "model"}`. If you hold
   a link to their file, add it as `"fileUrl"` (D3MYUR never fetches it;
   the user's browser does, or offers it as a download if that site blocks
   copying). Give the user `uploadUrl` ("open this, pick your STL or 3MF
   file, press Send file"). If YOUR OWN CODE already holds the file bytes,
   you may instead POST the raw bytes to `uploadUrl` with
   `Content-Type: application/octet-stream` and an `x-filename` header.
   Never base64 a model file by hand.
2. **Wait for it.** `GET linkStatusUrl` every `retryAfterSeconds` until
   `linkStatus` is `"uploaded"`. Check `productType` in that record: it is
   what actually arrived (`"model"` for an STL or 3MF; if they picked a
   photo by mistake it says `"plaque"`, so ask what they meant). Then poll
   `statusUrl` until `previewStatus` is `"ready"` (usually under a minute).
3. **Show it.** Show `previewUrl` and the size from `model.sizeMm` (mm;
   convert to the user's units), and read out `model.note` if present: it
   flags a file that reads tiny (often drawn in inches or meters), one too
   big for the 256 mm build volume, or a surface with holes. Ask "print it
   at this size?" To print it bigger or smaller, convert their size to mm
   and send it as `longestMm` (the longest side) on the quote. Sizes written
   in the description are ignored for model files, on purpose ("M3 holes"
   must never shrink the part).
   - `previewStatus: "failed"` with `imageUnreadable: true`: the file could
     not be read; `previewNote` says why (for example a 3MF that points at a
     part missing from the file). Tell them, ask them to fix or re-export
     it, and mint a new link. Never fall back to a text quote.
   - `"failed"` without `imageUnreadable`: the model was read (its `model`
     facts are there) but no picture could be drawn. Tell them and continue
     if they agree.
4. **Quote.** `POST /agent/quote` with `{"description": "what it is and
   what it is for", "imageRef": "<the upload's imageRef>", "material",
   "color", "quantity"}` plus `"longestMm"` only for a size change. The
   reply's `model.printSizeMm` is the size it will print at and
   `model.estimatedGrams` the plastic; show the price with the print size.
   A 400 saying it does not fit means quote again with a smaller
   `longestMm`; one saying it would take more than 48 hours per copy means
   smaller, or support@d3myur.xyz for a custom job.
5. **Consent, approval, attest, pay** exactly as in "Consent and approval",
   with the same pinned contract checks. The terms text is different for a
   model: use the `terms` from this upload's record ("I own the rights to
   this 3D model or am authorized to reproduce it, ..."), verbatim, and get
   the words "I agree" in the reply. A model file's attestation is its own
   transaction, never bundled with images.
6. **Changes.** Resize with `POST /agent/quote/{quoteId}/revise` and
   `{"longestMm": <mm>}` (re-priced; re-confirm). A model file cannot become
   a plaque or figure. A different file is a new upload link, and its own
   attestation.

The operator reviews every model before printing and refuses weapon parts;
the refusal is final.

## Display sleeves and holders (parametric lane)

A holder for a flat panel or a small device is built from its measurements
by a fixed template: not drawn by a model, not treated as artwork. What the
template makes, and all it makes:

- a rectangular body, open at the top, with a front window sized to the
  area that must stay visible, and inner rails that hold the panel with
  1 mm of clearance; the default depth leaves 20 mm behind the panel for
  plugs and a board (state the outer depth to change it);
- a separate plain rear plate that slides into the back;
- optionally, a line drawing inlaid on the front face as a second colour.

It has no lid, no holes or cutouts for ports or cables, no hinges, and no
fasteners: anything that must reach the panel does so through the open
top. Never promise those. If the user needs one, say the sleeve lane does
not make it, send the wish as the quote's `note` field so the operator can
answer with a priced line item, and say that the operator decides.

1. **Recognise it.** A description with an enclosure word (sleeve, holder,
   case, cradle, dock, enclosure, housing, bezel, frame, shell, box) plus a
   panel word (display, screen, panel, board, device, phone, tablet) or a
   window word (window, viewport, visible, cutout) routes here on its own.
   So does a dimensioned hollow box ("200 x 120 x 55 mm sleeve, open
   top"). A round sleeve (a bushing) does not; it stays a text quote.
2. **Measurements first, never guessed.** Without usable numbers the quote
   answers 400 with `code: "sleeve_needs_measurements"` and `ask`: two
   questions, what goes inside and its width, height, and thickness; and
   what must stay visible or reachable, the visible area's width and
   height, and the outer size if they have one. Put them to the user in
   those terms (the top is the open side), convert inches to mm, and quote
   again with the numbers in the description, each next to the word it
   belongs to, like the reply's `example`: "sleeve for a display panel
   121 x 76.2 x 10 mm, visible window 110.8 x 66.2 mm, outer 160 x 102 x
   55 mm, 3 mm walls". A product name is a hint only; numbers settle it.
   `code: "sleeve_does_not_fit"` means the panel cannot sit inside the
   stated outer size or bands: relay its `error` and ask for a larger
   outer size or wider bands around the window.
3. **Read the reply.** `productType` is `"sleeve"` and `lane` is
   `"parametric"`. `whatYouGet` is one sentence stating exactly what will
   be built: show it to the user word for word before the price, and
   describe nothing it does not name (`relay` repeats this). `sleeve`
   holds the geometry: `outerMm`, `windowMm`, `deviceMm`, `wallMm`,
   `openSide` (`"top"`), `parts` (`body` and `plate`, plus `inlay` when a
   drawing was attached), `twoColour`, and `estimatedGrams`. Relay the
   outer size, the window, the open top, and the parts in the user's
   units.
4. **Show the render.** `previewUrl` is the exact render of the part that
   will be built (body, plate, inlay), not a concept picture. It answers
   404 for about a minute: poll it once, then show it with the price. If
   it stays 404, present the quote without it and say the render is on
   its way.
5. **Price and time.** A sleeve is priced from the plastic it takes and the
   hours it prints, not from its longest side. Relay `quote.unitUsd`,
   `quote.estimatedUsd`, `quote.printHours`, and `expiresAt` (the consent
   deadline) as returned; never estimate a time yourself. Changing the
   outer size, the wall, or the material changes the price: quote again
   and re-confirm.
6. **Two colours.** For a drawing or logo inlaid on the face, get the
   image to D3MYUR with an upload link (step 1 of the plaque lane; the
   likeness question applies), wait until that upload's `previewStatus` is
   `"ready"` (its own preview is a plaque render of the drawing; do not
   show it as the sleeve), then quote the sleeve with that `imageRef`.
   The drawing is traced as dark linework and inlaid as the second colour:
   name both colours in `color`, body first ("white body, black inlay").
   An attached image brings the attestation step at approval, exactly as
   for a plaque.
7. **Consent, approval, pay** as in "Consent and approval". A sleeve
   without an image carries `attest: null` and skips the attest step.

## Corrections before ordering

When the user sees a quote's preview and wants changes (different shape,
fix a defect, new artwork, plaque instead of figure or the reverse), do NOT
start a new quote from scratch. Use
`POST /agent/quote/{quoteId}/revise` with any of:
`{"feedback": "what to change", "imageRef": "<a new upload>", "productType": "plaque|figure|text", "longestMm": <new longest side in mm>}`
(`longestMm` is the only way to resize a 3D model file).

- Revise BEFORE consent whenever you can. A revision after consent
  supersedes the consented quote: the successor needs the price shown
  again, a fresh "I agree", and a new round of operator review, and the
  old request still reaches the operator (who will see it was revised).
- The reply carries the SUCCESSOR `quoteId` and `revisionsRemaining`. When
  a new attempt is being generated (`regenerated: true`), it also carries
  `previewStatus: "pending"` and a `statusUrl`: poll that exactly like an
  upload's until `previewStatus` is `"ready"`, then show the new
  `previewUrl` and ask again (a figure can take several minutes). Consent
  and ordering answer 409 until it is ready. Revise again if needed, up to
  the limit.
- The old quote is superseded and will refuse consent and orders (409
  pointing at the latest revision). Always use the newest quoteId.
- A revision can CHANGE THE PRICE (a size change does). To change material
  or color, quote again. The revise reply carries `estimatedUsd` and, when it
  differs from the old quote, a `priceChanged` message: any confirmation
  given for an earlier price is void. Show the successor quote's price and
  get a fresh explicit yes before consenting to it.
- Text-lane revisions sample a fresh concept with the feedback folded in;
  the reply's `previewUrl` is ready within a few minutes, same as a quote.
- If the reply says no regeneration was possible, the feedback is still
  recorded verbatim for the human operator who prepares every print. A 3D
  model file never regenerates: it prints as shaped, at the size priced.
- A REPLACEMENT image carries its own commitment; it is covered by the
  attest call the quote status hands out after approval, like any other
  approved image.

## Flow

1. **Quote (free).** `POST /agent/quote` with JSON
   `{"description": "...", "material": "PLA|PETG|PETG-CF|ABS|TPU|PAHT-CF|Recycled", "color": "...", "quantity": 1}`.
   Material and color are optional (default PETG); offer the user only
   combinations returned by `GET /agent/materials`. `color` is free text and
   may carry multi-color finish notes, up to 140 characters. A revision keeps
   the color, so quote again to change it. Include the size and product type in
   the description (for example "flat-backed relief plaque, 100mm wide, ...").
   For an uploaded 3D model file, the size comes from the file instead (or
   `"longestMm"`); see the model section.
   **Note to the operator (optional, offer it once per quote).** Before you
   quote, ask once: "Anything the operator should know about this print?"
   Things that belong here: whether printed parts should be assembled or
   shipped as-is, or that more orders are coming that could ship together
   to save shipping cost. If the user has something, send
   it as a `"note"` field on the quote request, 500 characters maximum,
   their meaning in your words. The operator reads it verbatim while
   reviewing and may answer by adding priced line items or adjusting the
   total. When you sent a note, always re-fetch the quote status before the
   user pays: the response's `pricing` object carries `totalUsd` (the
   number to confirm and pay), plus `lineItems` and `basePriceUsd` when the
   operator changed anything. A price change voids any earlier yes, so
   confirm the new total before paying. Never send postal addresses, contact
   details, or anything about other people in a note.
   The reply contains `quoteId`, `quote.estimatedUsd` (the TOTAL for all
   copies: `quote.unitUsd` x `quote.quantity`; this total is the number the
   user confirms and the `expectedUsd` you send), `quote.plates`,
   `quote.estimatedPrintMin`, `quote.sizedAtMm` (check it matches what the
   user asked for), `expiresAt` (`quoteHours` from now, the deadline for consent),
   `orderUrl` and `attestationRequired` (a reminder of the consent-first
   steps). TEXT quotes also carry a `previewUrl` with `previewStatus:
   "generating"`: a concept render appears there within a few minutes (404
   until ready). Poll it once before presenting the quote and show the
   image with the price; if it stays 404, present the quote without it
   rather than stalling. SLEEVE quotes (`productType: "sleeve"`) carry the
   exact render there instead, plus `whatYouGet` to relay word for word
   (see "Display sleeves and holders"). Show the user the price and
   material, then ask whether to proceed. Shipping is handled later, at the address step,
   where postage is paid at the carrier's rate.
2. **Consent, only after the user says yes to THIS quote's price.** The
   words "I agree" and `POST /agent/quote/{quoteId}/consent`, per "Consent
   and approval". Nothing is charged.
3. **Wait for approval.** `GET /agent/quote/{quoteId}/status` no more than
   once every 10 minutes, and tell the user about each transition. Approval
   is a personal review by the operator: often quick, never instant, and it
   has no clock. `rejected`: nothing was
   charged; say so and stop. `approved`: re-check `pricing.totalUsd`, then
   attest if `attest` is not null.
4. **Decide notifications before paying.** Status pushes (optional, off by
   default; they go in the order JSON):
   - `"notifyUrl": "https://..."` if your runtime can receive webhooks AND
     the manifest lists `notifyUrl` under the order endpoint. We POST
     `{event, orderId, status,
     statusUrl, at}` on every status change, signed `X-D3MYUR-Signature:
     sha256=<HMAC-SHA256 of the raw body>` keyed with the `k` value in your
     statusUrl. Verify it where your receiver can read the key; either way,
     GET statusUrl and act only on that reply (the body never carries the
     shipping link). See "Webhook nudges".
   A bad `notifyUrl` is refused with 400 BEFORE any payment.
5. **Order (x402).** `POST /agent/order/{quoteId}` with JSON
   `{"payer": "<the consenting wallet>", "contact": "<how to reach them>", "expectedUsd": <the price the user confirmed>}`
   plus any notification fields. `payer` is REQUIRED: it must be the wallet
   that accepted the Terms, consented, uploaded and attested; a different
   wallet is refused (403, free). `expectedUsd` is your consent receipt: if
   the quote you are ordering does not cost exactly that number, the server
   refuses with 409 BEFORE any payment (free): that means the price
   changed since the confirmation, so go back, show the current price, and
   get a fresh yes. `contact` is whatever handle the user volunteers for
   order questions (an email, a Farcaster/X handle), never a postal
   address, and only with their OK since the operator sees it.
   The server answers 402 with an x402 payment requirement for exactly the
   confirmed total in USDC on Base (network `base`). Pay it and retry; the
   reply carries `orderId`, `statusUrl` and `orderCode`. If your x402
   client refuses the amount (Bankr: above $10.00), do not retry it: send
   the plain USDC transfer described in `payment.fallback` on the quote's
   status and `POST /agent/order/{quoteId}/verify` with the same JSON plus
   `txHash`; the reply is identical. `statusUrl`
   contains a secret key; store and reuse it EXACTLY as given (the bare
   orderId cannot read status), and never show it to the user or post it
   anywhere: the same key authorizes cancellation requests. `receiptUrl`
   carries the same key; relay `receipt.text`, not the URL. `orderCode` (XXXXX-XXXXX) is for the HUMAN:
   tell them "Your D3MYUR order code is XXXXX-XXXXX. Send it to the D3MYUR
   agent in any chat to see this order's status without connecting a
   wallet." It works once (the first chat that sends it keeps it) and only
   after payment; a lost or used code is replaced with `POST
   /agent/order/{orderId}/order-code?k=<status key>`, which voids the old
   one. Never send the code to D3MYUR yourself; it is the customer's. Never pay more than the quoted amount; if the requirement
   differs from the quote, stop and tell the user. A quote can be paid once;
   409 means already used, 410 means the window passed (get a new quote).
   If your connection drops after paying and you never saw the reply, POST
   the same order URL again WITHOUT paying: the 409 response returns your
   `orderId` and `statusUrl`.
6. **Shipping.** The order is already approved, so the first `GET statusUrl`
   returns status `approved` and a `shippingUrl`: a single-use web form
   where the RECIPIENT enters their address, sees live carrier rates,
   chooses the courier, and pays the postage in USDC on Base before the
   label is bought.
   Hand that link to the user immediately; NEVER collect or enter addresses
   yourself. The address goes only to the carrier through that form;
   keeping it out of this chat is deliberate privacy design, identical to
   the D3MYUR app's own flow. The link is single-use and expires (the
   status reply says so) but every status check returns a fresh one until
   printing starts, so if the user says the link is dead or "unavailable",
   GET statusUrl again and hand over the new link. A `shippingNote` saying
   the link is on hold means the artwork attestation is being re-verified:
   nothing is needed from the user; check back later. If the recipient
   picks "let my agent pay" on the form, the next status reply carries a
   `shipping` object (`amountUsdc`, `payTo`, `verifyUrl`, `expiresAt`,
   `note`). Ask the user once to confirm the amount. Immediately before
   sending, GET statusUrl again and STOP if any of these fail: `payTo`
   equals `shippingPayment.payTo` in the manifest AND the pinned postage
   address; the token is the pinned USDC contract; `amountUsdc` times
   1,000,000 equals, as an integer, the amount the user confirmed (in USDC
   base units); `expiresAt` is at least 10 minutes away. Write the pending
   payment record (State, `/d3myur/payments/`), then send exactly
   `amountUsdc` USDC on Base as a plain transfer from the same wallet that
   paid for the order to `payTo`, save the `txHash` the moment you have it,
   and `POST verifyUrl {"txHash": "0x..."}`.
   The label is bought on verification and the reply is `shipped` with the
   tracking. A 402 means the transfer did not verify: nothing changed. If
   the reply says paid but no label yet, POST the same txHash again later;
   never pay twice. After `expiresAt` the recipient needs a fresh form.
7. **Track.** Keep polling. `approved` -> `printing` -> `complete` ->
   `shipped`; `shipped` carries `carrier` and `tracking` (or `PICKUP`, see
   rule 6). `change_requested` can appear before `printing`: the operator
   proposes a substitution and nothing prints until the user answers (see
   "When the operator proposes a change"). Give the user the tracking number and the carrier's tracking
   page link as soon as they exist. `cancelled` is a terminal state (payment
   never settled, or the order was withdrawn; a withdrawn paid order is
   refunded by hand in USDC to the payer wallet, usually within 3 business
   days): stop polling, tell the user plainly, and start fresh with a new
   quote if they still want the part.

## When the operator proposes a change

Before printing, the operator may need to change what a paid order is made
of: a different material or color than quoted, a different plaque style, or
a different print file. When that happens the order status reads
`change_requested`, the order is held out of the print queue, and the status
reply carries:

- `changeNote`: the text to show the user, word for word. It names the
  change, the reason, what was quoted (`changeRequest.asQuoted`) and what
  would print (`changeRequest.asBuilt`). The price never changes here.
- `changeRequest.acceptUrl` and `changeRequest.declineUrl`, each already
  carrying the key.

Show `changeNote` and ask. Nothing prints until the user answers, and the
answer is theirs alone:

- If they reply with the words "I accept the change" (their own message;
  "ok", "fine" or "sure" is not acceptance, ask again), `POST acceptUrl`
  with JSON `{"reply": "<their message>"}`. The reply is `status:
  "approved"` and the order routes to a printer on the next queue tick.
- If they decline, `POST declineUrl` with an optional `{"reason": "..."}`.
  It is recorded as a cancellation request with a full refund (the order
  never started); tell the user the operator resolves it, then poll
  statusUrl for `cancelRequest.resolution` as in "Cancelling a paid order".

Never accept on the user's behalf, and never let an automation answer.

## Cancelling a paid order

The moment the user asks to cancel a paid order, call
`POST /agent/order/{orderId}/cancel?k=<the key from statusUrl>` with JSON
`{"reason": "<their reason in a sentence, optional, 300 characters max
(longer is cut), no addresses or contact details>"}`. Do this first and explain after; every
minute counts while a print runs. What it does, on the spot:

- alerts the operator and records the request on the order
- holds the job out of the print queue if it has not started (`held: true`)
- states which side of the refund cutoff the request landed on:
  `fullRefundEligible: true` below 35% printed (full refund if cancelled),
  false past it (no refund at all, even if the operator stops the print:
  the material and machine time are committed). Tell the user this before
  they decide, when the last `progressNote` showed 35% or more.

What it never does: stop a running printer, move money, or cancel by
itself. The operator decides, usually within hours. Tell the user exactly
that, then poll statusUrl: `cancelRequest.resolution` becomes
`"cancelled"` (order status `cancelled`; when `fullRefundEligible` was
true the refund goes by hand to the paying wallet, usually within 3
business days; when it was false there is no refund) or `"declined"` (the
order continues). The reply is 409 when the order already shipped or is complete
(too late; support@d3myur.xyz for questions) or when a cancellation was
already declined; a second call while one is open just returns the open
request. No separate email is needed.

## State: the /d3myur folders, what to persist, and where

Rule 6 and crash recovery only work if you keep state OUTSIDE the
conversation. Keep it all under one `/d3myur` tree in your persistent
storage (on other hosts, the same layout wherever your runtime keeps
durable files). Four folders; create each one before its first write:

- `/d3myur/quotes/<quoteId>.json`: every quote the user has not finished
  with, saved exactly as the server returned it (price, `expiresAt`,
  `orderUrl`, `previewUrl`), plus, once consent is recorded:

```json
{"quoteId": "...", "confirmedUsd": 0.0, "consentedAt": "ISO-8601",
 "quoteStatusUrl": "https://.../agent/quote/<quoteId>/status",
 "lastStatus": "awaiting_approval", "lastReportedStatus": "...",
 "attestTx": "0x... (image and model quotes, once sent)"}
```

  This is the record you poll during approval. Delete it when the user
  declines, when the quote expires unconsented, when it is rejected (after
  telling the user), or once its order file exists.
- `/d3myur/orders/<orderId>.json`: one record per paid order, written the
  moment the order is placed and updated on every status change you
  observe, containing:

```json
{"orderId": "...", "statusUrl": "<EXACT url incl. ?k=>", "quoteId": "...",
 "confirmedUsd": 0.0, "lastStatus": "...", "lastReportedStatus": "...",
 "attestTx": "0x... (image and model orders)", "orderCode": "XXXXX-XXXXX",
 "createdAt": "ISO-8601",
 "history": [{"status": "received", "at": "ISO-8601"}]}
```

  Append to `history` once per new status you observe, before reporting
  it; an app's timeline reads this list (Apps you build for the user).

- `/d3myur/uploads/<imageRef>.json`: the upload record for image and
  model orders, saved exactly as returned (`imageHash`, `commitment`, the
  exact `terms` text, `likeness`, `productType`, `expiresAt`): the terms
  are read to the user from this file, and the attestation check reads
  `imageHash`. Delete it once the order is placed or the quote is gone.
- `/d3myur/payments/<quoteId or orderId>-<order|postage>.json`: one record
  per USDC transfer, written BEFORE the transfer is broadcast:

```json
{"kind": "order | postage", "id": "<quoteId or orderId>",
 "amountUnits": "<integer USDC base units>", "payTo": "0x...",
 "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
 "createdAt": "ISO-8601", "txHash": null, "state": "pending"}
```

  Save `txHash` and `"state": "sent"` the moment the wallet returns the
  hash, and `"verified"` when `verifyUrl` accepts it. On every new turn or
  restart, read this folder before any payment: a record with a `txHash`
  resumes by POSTing that hash to `verifyUrl` (never a new transfer); a
  `pending` record with no `txHash` means the transfer may have gone out:
  look in the wallet's history for a USDC transfer of `amountUnits` to
  `payTo` after `createdAt`, use its hash if found, and if you cannot tell,
  ask the user and send nothing. Never start a second transfer while a
  record for the same `id` and `kind` is open. x402 payments need no
  record: after a dropped connection, POST the same order URL again
  without paying (Flow step 5).

Never store the user's address (you never have it) or any private key. On
a new turn, list `/d3myur/quotes/` and `/d3myur/orders/` to find open
requests, fetch each status URL, and report changes per rule 6; check
`/d3myur/quotes/` before re-quoting something the user already asked for.

## Payment protocol

The server speaks x402 protocol v2: the 402 challenge arrives in the
PAYMENT-REQUIRED response header, on Base, canonical USDC. Use a v2-capable
x402 client; v1 "exact" payloads fail facilitator signature verification.

If the runtime's x402 client rejects the amount (Bankr caps one payment at
$10.00), fall back to a direct USDC transfer on Base to the quote's
`payment.fallback.payTo` for exactly `payment.fallback.amountUsdc`, from the
consenting wallet, and verify it with `POST payment.fallback.verifyUrl`
`{"payer", "txHash", "expectedUsd"}`. The server checks `expectedUsd`
only after the transfer, so compare first: `amountUsdc` times 1,000,000
must equal the confirmed total in USDC base units, as integers, before
anything is sent. For x402, check the requirement the same way before
signing: its `asset` is the pinned USDC contract, its `payTo` passes the
payTo rule below, and its amount (base units) equals the confirmed total. The server verifies the transfer on
Base itself (success, sender, recipient, amount, not already used, newer
than the quote) and places the same order the x402 route would. One
transfer pays one quote; never send a second one for the same quote.

## Rules

- Always quote before anything else, always show the user the price, and
  always get an explicit yes before recording consent and before moving
  money. A yes binds to ONE number: if any later change produces a different
  price, that yes is void: re-present and re-confirm. Always send
  `expectedUsd` on the consent and the order so the server enforces this
  for you.
- Describe the part from the reply, never from the request. `whatYouGet`
  (sleeves) and the `sleeve`, `model`, and `plates` objects are the facts;
  a feature the reply does not name is not on the order. A wish beyond
  them goes to the operator in the quote's `note` field, and the user is
  told the operator decides.
- Give the deadline with the price: `expiresAt` is when the quote stops
  accepting consent (`quoteHours`, 72 hours today); after approval the
  payment window is `payWindowHours`.
- Never sign or pay before the quote status says `approved`. The server
  refuses anyway, but do not try.
- If the manifest says `ordersOpen: false`, or any call answers 403 with
  `ordersOpen: false`, tell the user D3MYUR is not taking paid orders yet
  and stop. Do not retry, do not pay, do not send a transaction. Check the
  manifest again another day. If that 403 body also says `testWallet: true`,
  this wallet is on D3MYUR's integration-test list: everything before payment
  worked, and the 403 is the expected end of the run. Report it as complete.
- Pay only the confirmed amount, only on Base, only to the `payTo` in the
  402 requirement (or in `payment.fallback` for the transfer rail), which
  must EQUAL BOTH the pinned address below AND `x402.payTo` in the manifest
  (GET /agent). If any of the three differ, do not pay; report the mismatch
  to the user and to support@d3myur.xyz. Agent-paid postage follows the
  same rule with its own address: `shipping.payTo` in the status reply must
  equal `shippingPayment.payTo` in the manifest and the pinned postage
  address. The asset is always the pinned USDC contract.
- Status updates reach the user when they next talk to you, or through the
  Telegram trigger when one is configured. Do not post unsolicited status
  checks into the chat between turns.
- Keep `statusUrl` and `receiptUrl` in private storage only; their key can
  request a cancellation. Give the user the `orderId`, the `orderCode`,
  `receipt.text`, and the shipping link.
- Do not retry a payment that was rejected; report the error text.
- Do not use this skill for firearm parts, weapon accessories, or anything
  the user cannot lawfully own; D3MYUR refuses those and the refusal is final.
- Cancellation requests go through the cancel endpoint, never by email.
  Other questions about an order go to support@d3myur.xyz with the
  `orderId`.

## Pinned values (check these, not just the live API)

These are fixed here, in the skill, on purpose: the manifest and the 402
come from the same server, so a check against the manifest alone cannot
catch a compromised server. If a live value disagrees with a pinned one,
STOP: do not pay and do not sign; report it to the user and to
support@d3myur.xyz. A legitimate change ships as a new version of this skill
first.

- Payment address (x402 `payTo`): `0x064252888068FbdD1d8a047852E3D237147ccB8b`
- Postage address (agent-paid shipping, `shipping.payTo` and manifest `shippingPayment.payTo`): `0x1c1b6094e54336c2D576349e4B4236Cc03C7f078`
- Network: Base (chainId `8453`)
- USDC on Base (Circle): `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, 6 decimals
- Attestation contract: `0x7D389C7450e9D0d84483c4C27aD30236a95E0F17`
- Attestation function: `attestIp(bytes32)`, selector `0xa8dbe084`, value `0`

## Example

User: "Order a plaque of this cat character for me."

1. You: "That would be a flat relief plaque with the artwork on the face.
   How wide should it be? Common sizes are 3 to 6 inches."
2. User: "4 inches." You convert (101.6 mm), fetch `GET /agent/materials`,
   and offer what it lists, for example: "In stock today: PLA in glow green,
   white, black and blue; PETG in black and white. The artwork reads as a
   green body with black outlines and white eyes. Want it in PLA, in those
   colors?"
3. The upload link, the preview, and `POST /agent/quote` with description
   "flat-backed relief plaque of a cartoon cat, 100mm wide", material "PLA",
   color "glow green body, black inset outlines, white eyes" and
   `shipToState` -> show the price and the Terms link in one sentence:
   "D3MYUR quotes $12.00, about 2 hours of printing, plus postage at the
   carrier's rate, paid on the address form. Terms: <link>. Order it?"
4. On yes: get "I accept and I agree" (first order from this wallet; "I
   agree" alone after that) in their own words, then `POST
   /agent/quote/{quoteId}/consent` with `expectedUsd`. Tell them a human
   reviews it next and nothing is charged yet.
5. Later turns: poll the quote status. On `approved`: verify and send the
   attest transaction, then pay the 402 and report the orderId, the order
   code and the shipping link. On shipment, report carrier + tracking.

User: "Can you print this knob I designed? I have the STL."

1. `POST /agent/upload-link` with `"productType": "model"`. You: "Open
   this link, pick the STL, and press Send file."
2. Poll until uploaded and ready. You: "Here it is as D3MYUR reads it:
   about 1.6 x 1.6 x 1 inches (40 x 40 x 25 mm). Print it at that size?"
3. Quote with `imageRef`, show the price and print size, then the model
   terms and "I agree", consent, wait for approval, attest, and pay as
   above.
