import { test } from "node:test";
import assert from "node:assert/strict";
import { allocate, gate, plan, planSale } from "./engine.mjs";

const fresh = { price: 100, age: 600 }, weekend = { price: 100, age: 2 * 86_400 }, dead = { price: 100, age: 5 * 86_400 };
const half = { NVDA: 0.5, ANT: 0.5 };

test("the price gate follows the router's bands", () => {
  assert.deepEqual([gate(102, fresh).buy, gate(104, fresh).buy, gate(104, fresh).sell], [true, false, true]);
  assert.equal(gate(106, weekend).buy, true); // 8% on a weekend feed
  assert.deepEqual([gate(100, dead).buy, gate(100, dead).sell], [false, false]);
});

test("new money goes to the underweight member and nothing is sold", () => {
  const p = plan({ values: { NVDA: 80, ANT: 20 }, cash: 60, targets: half, mode: "invest" });
  assert.deepEqual(p.sells, []);
  assert.deepEqual(allocate(p.wants, 60), [{ ticker: "ANT", usd: 60 }]);
});

test("a rebalance sells the overweight member back to target and buys the other", () => {
  const p = plan({ values: { NVDA: 80, ANT: 20 }, targets: half, mode: "rebalance", trigger: 500 });
  assert.deepEqual(p.sells, [{ ticker: "NVDA", usd: 30 }]);
  assert.deepEqual(allocate(p.wants, 29.85), [{ ticker: "ANT", usd: 29.85 }]);
});

test("inside the drift band it holds, and a shut gate is not traded", () => {
  assert.equal(plan({ values: { NVDA: 52, ANT: 48 }, targets: half, mode: "rebalance", trigger: 500 }).hold, true);
  const shut = plan({ values: { NVDA: 80, ANT: 20 }, targets: half, mode: "rebalance", gates: { NVDA: { buy: true, sell: false, why: "below" }, ANT: { buy: true, sell: true } } });
  assert.deepEqual([shut.sells, shut.blocked.map((b) => b.ticker)], [[], ["NVDA"]]);
});

test("a budget too small for a buy keeps it as USDC", () => {
  assert.deepEqual(allocate([{ ticker: "NVDA", usd: 10 }, { ticker: "ANT", usd: 10 }], 1.5, 1), [{ ticker: "NVDA", usd: 1.5 }]);
});

test("edge cases: the 3% boundary is allowed, a zero or future oracle shuts the gate", () => {
  assert.equal(gate(97, fresh).sell, true);
  assert.deepEqual([gate(103.000049, fresh).buy, gate(96.999951, fresh).sell], [false, false]);
  assert.deepEqual([gate(100, { price: 0, age: 600 }).sell, gate(100, { price: 100, age: -60 }).buy], [false, false]);
});

test("a rebalance never just moves stock to cash when nothing can be bought", () => {
  const shut = { buy: false, sell: true, why: "above" };
  const p = plan({ values: { NVDA: 400 }, targets: { NVDA: 0.25, ANT: 0.25, MSFT: 0.25, GOOGL: 0.25 }, mode: "rebalance", gates: { NVDA: { buy: true, sell: true }, ANT: shut, MSFT: shut, GOOGL: shut } });
  assert.deepEqual(p.sells, []);
});

test("one member wanting more than a small budget gets the whole budget, and allocation ends", () => {
  assert.deepEqual(allocate([{ ticker: "GOOGL", usd: 49 }], 1, 1), [{ ticker: "GOOGL", usd: 1 }]);
  assert.deepEqual(allocate([{ ticker: "GOOGL", usd: 0.5 }], 1, 1), []);
});

test("planSale sells 90% of the most-over stock it may sell, capped by its limit, toward the stocks under target", () => {
  const targets = { A: 1 / 3, B: 1 / 3, C: 1 / 3 }, values = { A: 80, B: 10, C: 10 };
  const s = planSale({ values, targets, room: { A: 100 } });
  assert.equal(s.ticker, "A");
  assert.ok(Math.abs(s.usd - 0.9 * (80 - 100 / 3)) < 1e-9);
  assert.deepEqual(s.wants.map((w) => w.ticker), ["B", "C"]);
  assert.equal(planSale({ values, targets, room: { A: 5 } }).usd, 5); // the week's limit
  assert.equal(planSale({ values, targets, room: { B: 100 } }), null); // B is under target: never sold
  assert.equal(planSale({ values: { A: 34, B: 33, C: 33 }, targets, room: { A: 100 } }), null); // within the 5% band
});
