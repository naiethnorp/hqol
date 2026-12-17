import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.location = new URL("https://example.com/");
const { Queue, RequestError } = await import("../src/core/request.js");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("runs higher priority first", async () => {
  const q = new Queue({ concurrency: 1, delay: 0 });
  const order = [];
  const gate = q.add(async () => { await sleep(20); order.push("first"); });
  q.add(async () => order.push("low"), { priority: 1 });
  q.add(async () => order.push("high"), { priority: 9 });
  await gate;
  await sleep(30);
  assert.deepEqual(order, ["first", "high", "low"]);
});

test("same key is merged", async () => {
  const q = new Queue({ concurrency: 1, delay: 0 });
  let runs = 0;
  const a = q.add(async () => ++runs, { key: "k" });
  const b = q.add(async () => ++runs, { key: "k" });
  assert.equal(a, b);
  assert.equal(await a, 1);
  assert.equal(runs, 1);
});

test("429 pauses only its bucket", async () => {
  const q = new Queue({ concurrency: 1, delay: 0, backoff: 10 });
  const fav = q.add(async () => {
    throw new RequestError("HTTP 429", { status: 429, retryAfter: 5000 });
  }, { bucket: "favorites", retries: 0 });
  await assert.rejects(fav, (e) => e.status === 429);
  const t0 = Date.now();
  assert.equal(await q.add(async () => "ok"), "ok");
  assert.ok(Date.now() - t0 < 500, "default bucket not paused");
  assert.ok(q._pauseOf("favorites") > Date.now(), "favorites bucket paused");
});

test("retries network errors, then gives up", async () => {
  const q = new Queue({ concurrency: 1, delay: 0, retries: 2, backoff: 5 });
  let n = 0;
  await assert.rejects(q.add(async () => { n++; throw new RequestError("net", { kind: "network" }); }));
  assert.equal(n, 3);
});

test("clear rejects pending tasks", async () => {
  const q = new Queue({ concurrency: 1, delay: 0 });
  q.add(() => sleep(30));
  const p = q.add(async () => "never");
  q.clear();
  await assert.rejects(p, (e) => e.kind === "aborted");
});

test("challenge: solved once, then tasks retried", async () => {
  const q = new Queue({ concurrency: 2, delay: 0 });
  let solves = 0;
  let passed = false;
  q.onChallenge = async () => {
    solves++;
    await sleep(20);
    passed = true;
    return true;
  };
  const task = () => async () => {
    if (!passed) throw new RequestError("bot", { kind: "challenge", url: "/x" });
    return "ok";
  };
  const results = await Promise.all([q.add(task()), q.add(task()), q.add(task())]);
  assert.deepEqual(results, ["ok", "ok", "ok"]);
  assert.equal(solves, 1);
});

test("a retry due after clear() is cancelled, not run", async () => {
  const q = new Queue({ concurrency: 1, delay: 0, backoff: 30 });
  let runs = 0;
  const p = q.add(async () => {
    runs++;
    throw new RequestError("down", { kind: "network" });
  });
  await sleep(5); // first attempt failed, retry waits 30 ms
  q.clear(); // the page changed
  await assert.rejects(p, (e) => e.kind === "aborted");
  await sleep(60);
  assert.equal(runs, 1, "no request after the page is gone");
});

test("clear() keeps `keep` tasks (background favorites) and their retries", async () => {
  const q = new Queue({ concurrency: 1, delay: 0, backoff: 20 });
  const gate = q.add(() => sleep(20));
  const page = q.add(async () => "page");
  let tries = 0;
  const fav = q.add(
    async () => {
      if (++tries === 1) throw new RequestError("down", { kind: "network" });
      return "fav";
    },
    { keep: true, retries: 1 }
  );
  q.clear(); // the page changed while both were waiting
  await assert.rejects(page, (e) => e.kind === "aborted");
  await gate;
  await sleep(5); // first fav attempt failed, retry due in 20 ms
  q.clear(); // another page change, during the retry wait
  assert.equal(await fav, "fav");
  assert.equal(tries, 2);
});
