#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  inspectOpen,
  inspectTask,
  loadAllowlist,
  loadNanoAllowlist,
  loadNanoPin,
  loadPin,
  requireAllowedCall,
  requireExactNanoApproval,
  requireNanoAllowedCall,
  requireNanoX402Challenge,
  snapshotIdentities,
  snapshotNanoIdentities,
  verifyNanoPinFromBase,
  verifyPinFromBase,
} from "./v2-lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const command = process.argv[2] || "";

function print(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function usage() {
  console.error("usage: v2-inspect.mjs verify <standard|micro|nano> | open <standard|micro> [limit] | task <v2:standard:N|v2:micro:N> | scope <v2:standard:N|v2:micro:N> | manifest <standard|micro|nano> | allow <target> <calldata> | allow-nano <target> <calldata> | nano-approve <spender> <amountUsd6> <calldata> | x402 <endpoint> <payment-required> | snapshot | snapshot-nano");
  process.exit(2);
}

try {
  if (command === "verify") {
    const market = process.argv[3];
    if (market === "nano") {
      const { pin } = await verifyNanoPinFromBase();
      print({
        ok: true,
        market: pin.market,
        chainId: pin.chainId,
        version: pin.version,
        deploymentBlock: pin.deploymentBlock,
      });
    } else {
      if (market !== "standard" && market !== "micro") usage();
      const { pin } = await verifyPinFromBase(market);
      print({
        ok: true,
        market: pin.market,
        chainId: pin.chainId,
        deploymentBlock: pin.deploymentBlock,
        bundleHash: pin.bundleHash,
        finalizedTx: pin.finalizedTx,
      });
    }
  } else if (command === "open") {
    const market = process.argv[3];
    if (market !== "standard" && market !== "micro") usage();
    print(await inspectOpen(market, process.argv[4] ?? 25));
  } else if (command === "task") {
    if (!process.argv[3]) usage();
    print(await inspectTask(process.argv[3]));
  } else if (command === "scope") {
    if (!process.argv[3]) usage();
    const task = await inspectTask(process.argv[3]);
    print({
      id: task.id,
      market: task.market,
      chainId: task.chainId,
      registryAddress: task.registryAddress,
      escrowAddress: task.escrowAddress,
      scopeRegistryAddress: task.scopeRegistryAddress,
      discovery: task.discovery,
      scope: task.scope,
      source: task.source,
      api: task.api,
    });
  } else if (command === "manifest") {
    const market = process.argv[3] || "standard";
    if (market === "nano") print(loadNanoPin());
    else {
      if (market !== "standard" && market !== "micro") usage();
      print(loadPin(market));
    }
  } else if (command === "allow") {
    const target = process.argv[3];
    const data = process.argv[4];
    if (!target || !data) usage();
    const signature = requireAllowedCall(loadAllowlist(), target, data);
    print({ ok: true, target, selector: data.slice(0, 10).toLowerCase(), signature });
  } else if (command === "allow-nano") {
    const target = process.argv[3];
    const data = process.argv[4];
    if (!target || !data) usage();
    await verifyNanoPinFromBase();
    const signature = requireNanoAllowedCall(loadNanoAllowlist(), target, data);
    print({ ok: true, market: "nano", target, selector: data.slice(0, 10).toLowerCase(), signature });
  } else if (command === "nano-approve") {
    const spender = process.argv[3];
    const amountUsd6 = process.argv[4];
    const data = process.argv[5];
    if (!spender || !amountUsd6 || !data) usage();
    const { pin } = await verifyNanoPinFromBase();
    const decoded = requireExactNanoApproval(pin, data, spender, amountUsd6);
    print({
      ok: true,
      market: "nano",
      spender: decoded.spender,
      amountUsd6: decoded.amount.toString(),
    });
  } else if (command === "x402") {
    const endpoint = process.argv[3];
    const challenge = process.argv[4];
    if (!endpoint || !challenge) usage();
    await verifyNanoPinFromBase();
    print(requireNanoX402Challenge(endpoint, challenge));
  } else if (command === "snapshot") {
    const allowlist = loadAllowlist();
    for (const market of ["standard", "micro"]) {
      const pin = loadPin(market);
      const identities = await snapshotIdentities(pin, allowlist);
      const path = join(ROOT, "references", `base-8453-${market}-v2-identities.json`);
      writeFileSync(path, `${JSON.stringify(identities, null, 2)}\n`);
      console.error(`wrote ${path}`);
    }
  } else if (command === "snapshot-nano") {
    const identities = await snapshotNanoIdentities();
    const path = join(ROOT, "references", "base-8453-nano-identities.json");
    writeFileSync(path, `${JSON.stringify(identities, null, 2)}\n`);
    console.error(`wrote ${path}`);
  } else {
    usage();
  }
} catch (error) {
  console.error(error.message || error);
  process.exit(1);
}
