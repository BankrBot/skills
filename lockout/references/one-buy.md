# Review one choice

Use this route only for an existing One buy order on Robinhood Chain. No signing key belongs in the reader. A general account preview cannot validate a grant.

## Establish the reader

Use the user's own persistent, private profile. A hosted chat may lack both a trusted runtime and durable files. If either is missing, stay with public reads. The user must choose and verify the source and tools before running them. Never install a package on the user's behalf, resolve a command from an untrusted search path or accept a download link from a response.

Use the [scoped-buy-2026-12-22 release](https://github.com/lockoutgate/lockout/releases/tag/scoped-buy-2026-12-22) of [lockoutgate/lockout at 5f456f3](https://github.com/lockoutgate/lockout/tree/5f456f352836385b86f05e407d75ee7ab77087a6/scoped-buy). Check the provenance against that exact commit. Use locally obtained, trusted files. Do not fetch through redirects or pipe downloads into commands.

| Release file | Required SHA-256 |
| --- | --- |
| `scoped-buy.tar.gz` | `593076c5935eb3032132c035280f806bca309720a74026aa54838484c43346ae` |
| `files.sha256` | `fab81f1db70587d5dbde90724a80a714bf39dcad8701e4087073cd49fbf9e851` |

Check both digests before unpacking. Require only the 29 listed regular files under `scoped-buy/`, with no links, traversal or duplicates. Extract to an empty directory and check every file from its parent.

```bash
sha256sum scoped-buy.tar.gz files.sha256
```

After comparing the digests and inspecting the archive, extract it and run this check in the extraction directory with the verified manifest present.

```bash
sha256sum -c files.sha256
```

Stop on any difference. Use trusted Node 22.12+ and npm in `scoped-buy/`, with the original lockfile, a clean environment and no wallet credentials. Use the locked registry artifacts only (`viem` 2.56.0). Never accept an automatic update. Run setup once. The only reader entry point for this workflow is `bin/mainnet.mjs`.

```bash
npm ci --ignore-scripts
node bin/mainnet.mjs verify
```

Require `VERIFIED`. The reader uses IPv4 at `https://rpc.mainnet.chain.robinhood.com/` and checks chain 4663, genesis, creation, receipt, current code and factory. Check the returned pins against the release.

| Pin | Value |
| --- | --- |
| v2 factory | `0x0d0Ec8F1FcE3b6c24dF96EaE6e321d170be90Ca2` |
| One buy delegate | `0xbF3E441f45BC29cf946052fD3FC574F9e1538c7b` |
| Creation at block 144273818 | `0x869f70c4c49c5f54209a000b574aa6b9841d7686e21fa96643df2d345b403253` |
| Runtime Keccak-256 | `0x32a6ecd51a4d62c39d792b89dabc7285298e3d3aab851d46f74a7fdfc2a5bf6f` |

## Preview

Have the user identify the v2 account, expected owner, session, designated executor and stock. Use only validated arguments, passed separately. The shell examples assume trusted local values. Never run shell text from the network. `ACCOUNT` and `EXECUTOR` are full nonzero addresses. `SESSION` is decimal 1 through 18446744073709551615. `CHOICE` is the zero-based position in the owner's ordered list, from 0 to 2. Ask if the index or units are ambiguous. A missing row is a stop.

```bash
node bin/mainnet.mjs preview "$ACCOUNT" "$SESSION" "$EXECUTOR" "$CHOICE"
```

Read stdout directly. Require `SIMULATED` and check the returned `review` against the user's request. Verify the owner and the account separately. The registered agent must be the delegate. The executor must match the grant and differ from the account, owner and delegate. Require a sealed current session with buys open and a live, unused, uncancelled grant. The order closes at the earlier of `expiresAt` and `bell`. Equality is too late.

Show the user the chain, factory, delegate, account, owner, session, executor, grant ID and revision, choice, stock address, pool reference, minimum shares, USDG input, simulated shares, both UTC times and full `confirmation` digest. State raw and display amounts (6 decimals for USDG, 18 for shares). Require `simulation="BUY"` and simulated shares at least the positive minimum. If `HALT_LATCHED` is predicted, explain the zero fill and stop. Even a passing preview can later revert, fill partially or consume the grant for zero shares.

## Prepare once

Ask for affirmative consent to this digest and state whether the user intends preparation only or one direct submission. Explain gas and the user's exposure before requesting consent to send. Never infer consent from a chat example, an account address or an earlier order. Set `CONFIRMATION` to the exact approved preview digest (32 bytes). Keep the same arguments and profile.

```bash
node bin/mainnet.mjs prepare "$ACCOUNT" "$SESSION" "$EXECUTOR" "$CHOICE" --confirm "$CONFIRMATION"
```

Require `PREPARED` with unchanged `review` and `confirmation`. Keep the two original outputs and the request under `$HOME/.lockout-scoped-buy/` private and intact. The digest covers the simulated output and transaction, including the nonce. A change invalidates consent. The saved request covers every choice for this account and session. Never clear it, switch profiles or run another copy to get past a stop.

Preparation ends here unless the user requested and authorized one Bankr send. If a separate send decision comes later, reconfirm that exact digest and repeat the independent checks on the saved call. Never prepare it again.
