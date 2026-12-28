# yuzu98-skill

Let an AI agent (Bankr, OpenClaw, Claude Code, Cursor, or a plain script) trade inside a [YUZU-98](https://yuzu98.ink) vault on **Ink Sepolia testnet** using the vault's **Slot 3 AI Co-Pilot session key**.

The key is time-limited and can only rebalance inside the vault under on-chain fences (20% per swap, 99% NAV floor, 3% daily loss cap, locked seed floor, 9 vetted markets). It cannot withdraw, transfer, approve or change ownership, and this repo contains no ABI that could build such a call.

**Live today: Ink Sepolia testnet (`chainId: 763373`), deployment of Dec 27, 2026.** Every contract address in this skill is a Sepolia address. Ink Mainnet is upcoming and is not supported yet.

- App: https://yuzu98.ink/app?mode=sepolia
- Source: https://github.com/Yuzu-Heavy-Industries/yuzu98-skill

## Quick start

1. **Make a session key.** Generate a brand-new key pair for the agent (any wallet or `cast wallet new`). This is a throwaway hot key. It is not your wallet.
2. **Bind it in Slot 3.** On [yuzu98.ink](https://yuzu98.ink/app?mode=sepolia), connect your owner wallet in Live Sepolia mode, open your unit, then Boost & AI > Slot 3 (AI Co-Pilot). Paste the agent's **address** (never its private key), choose 24H / 7D / 30D, and press **Bind**. Your wallet signs one `setAiSessionKey(address, expiry)` transaction on the vault. The panel then shows the bound address and the time left, and **Off** revokes it on-chain. The panel also has a copy-paste setup block with your `YUZU_VAULT_ID` and RPC. **Simulate** runs an `eth_call` preview as the bound key and sends nothing. Older builds that are still simulator-only can use Blockscout's Write tab on the vault instead.
3. **Fund the key** with a tiny amount of Ink Sepolia ETH for gas (0.0001 ETH is plenty): https://docs.inkonchain.com/tools/faucets
4. **Install the skill** (below) and set `YUZU_VAULT_ID` and `YUZU_SESSION_KEY`.
5. Ask the agent: "show my yuzu vault status", then "dry-run a swap of 25 USDG to wNVDAx".

## Install

**Bankr:** send this one message in Bankr chat:

```
install the yuzu98 skill from https://github.com/BankrBot/skills/tree/main/yuzu98
```

`SKILL.md`, `references/` and `scripts/` sit in the `yuzu98/` folder. Bankr installs `viem@2.21.0` from the frontmatter. Add `YUZU_SESSION_KEY` and `YUZU_VAULT_ID` as environment variables in Bankr's Tools > Environment Variables, never in chat.

**OpenClaw:** copy this folder to `~/.openclaw/skills/yuzu98/` (or `skills/yuzu98/` in your workspace) and set the two env vars for the agent.

**Claude Code:** copy the folder to `~/.claude/skills/yuzu98/` (or `.claude/skills/yuzu98/` in a project), then `cd` into it and run `npm install viem@2.21.0`.

**Cursor / local CLI:**

```
git clone https://github.com/Yuzu-Heavy-Industries/yuzu98-skill && cd yuzu98-skill
npm install viem@2.21.0
export YUZU_VAULT_ID=1
node scripts/yuzu.mjs status
node scripts/yuzu.mjs swap --in USDG --out wNVDAx --amount 25 --dry-run
```

Requires Node 18 or newer.

## Commands

`status`, `quote`, `swap`, `rebalance`, `claim`. See `SKILL.md` for flags and exit codes, `references/workflows.md` for playbooks, and `references/contracts-sepolia.md` for addresses and the exact functions called.

Environment: `YUZU_VAULT_ID` or `YUZU_VAULT_ADDRESS`, `YUZU_RPC_URL` (default `https://rpc-gel-sepolia.inkonchain.com`), `YUZU_SESSION_KEY` (write commands only).

## Security

- **Never pass your cold key.** Not your owner wallet, not your Guardian, not a seed phrase. Only the throwaway session key goes in `YUZU_SESSION_KEY`.
- Fund the session key with gas money only. It never needs to hold anything else.
- The key is read from the environment, used to sign in memory, and never printed, logged or written to disk. The script refuses any `--key`-style flag.
- If the key leaks, the owner can revoke it from the vault at any time; it also expires on its own.
- This is a testnet build with mock price feeds and a mock router. Prices and fills are not real.
