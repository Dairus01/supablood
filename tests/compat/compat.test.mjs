// Runs the real supabase-js client against a running Supablood started with
// examples/schema.sql and examples/policies.toml. Then:
//   SUPABLOOD_URL=http://localhost:54321 SUPABLOOD_ANON_KEY=... SUPABLOOD_SERVICE_KEY=... npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABLOOD_URL ?? "http://localhost:54321";
const key = process.env.SUPABLOOD_ANON_KEY;
const serviceKey = process.env.SUPABLOOD_SERVICE_KEY;
if (!key) throw new Error("Set SUPABLOOD_ANON_KEY to the anon key Supablood prints");
if (!serviceKey) throw new Error("Set SUPABLOOD_SERVICE_KEY to the service_role key Supablood prints");

const opts = { auth: { persistSession: false } };
const alice = createClient(url, key, opts);
const bob = createClient(url, key, opts);
const anon = createClient(url, key, opts);
const admin = createClient(url, serviceKey, opts);
const stamp = Date.now();
const aliceEmail = `alice${stamp}@example.com`;
const bobEmail = `bob${stamp}@example.com`;
const password = "a-long-test-password";
let aliceId;
let bobId;

test("auth: sign up and log in two users", async () => {
  for (const [client, email] of [[alice, aliceEmail], [bob, bobEmail]]) {
    const up = await client.auth.signUp({ email, password });
    assert.equal(up.error, null);
    assert.equal(up.data.user.email, email);
    const inn = await client.auth.signInWithPassword({ email, password });
    assert.equal(inn.error, null);
    assert.ok(inn.data.session?.access_token);
  }
  aliceId = (await alice.auth.getUser()).data.user.id;
  bobId = (await bob.auth.getUser()).data.user.id;
  assert.notEqual(aliceId, bobId);
});

test("auth: a wrong password is refused", async () => {
  const other = createClient(url, key, opts);
  const bad = await other.auth.signInWithPassword({ email: aliceEmail, password: "not-the-password" });
  assert.ok(bad.error);
  assert.equal(bad.data.session, null);
});

test("auth: get user and refresh the session", async () => {
  const me = await alice.auth.getUser();
  assert.equal(me.error, null);
  assert.equal(me.data.user.email, aliceEmail);
  const r = await alice.auth.refreshSession();
  assert.equal(r.error, null);
  assert.ok(r.data.session?.access_token);
});

test("rest: insert, filter, update, delete", async () => {
  const ins = await alice.from("todos").insert({ title: "first", user_id: aliceId }).select().single();
  assert.equal(ins.error, null);
  assert.equal(ins.data.title, "first");

  const eq = await alice.from("todos").select("*").eq("id", ins.data.id);
  assert.equal(eq.data.length, 1);

  const up = await alice.from("todos").update({ title: "changed" }).eq("id", ins.data.id).select().single();
  assert.equal(up.data.title, "changed");

  const count = await alice.from("todos").select("*", { count: "exact", head: true });
  assert.ok(count.count >= 1);

  const del = await alice.from("todos").delete().eq("id", ins.data.id);
  assert.equal(del.error, null);
  const gone = await alice.from("todos").select("id").eq("id", ins.data.id);
  assert.equal(gone.data.length, 0);
});

test("rest: many rows, order, range, in, ilike and is null", async () => {
  const titles = ["buy milk", "Buy bread", "walk dog", "call mum", "pay rent"];
  const many = await alice.from("todos").insert(titles.map((title) => ({ title, tag: "batch", user_id: aliceId }))).select("id, title");
  assert.equal(many.error, null);
  assert.equal(many.data.length, 5);

  const ordered = await alice.from("todos").select("title").eq("tag", "batch").order("title", { ascending: false }).range(0, 1);
  assert.equal(ordered.error, null);
  assert.deepEqual(ordered.data.map((r) => r.title), ["walk dog", "pay rent"]);

  const inList = await alice.from("todos").select("title").in("title", ["walk dog", "call mum"]);
  assert.equal(inList.data.length, 2);

  const like = await alice.from("todos").select("title").ilike("title", "%buy%");
  assert.equal(like.data.length, 2);

  const nulls = await alice.from("todos").select("id").eq("tag", "batch").is("slug", null);
  assert.equal(nulls.data.length, 5);

  const single = await alice.from("todos").select("id").eq("tag", "batch").single();
  assert.ok(single.error, "single() on many rows should fail");

  const maybe = await alice.from("todos").select("id").eq("title", "no such todo").maybeSingle();
  assert.equal(maybe.error, null);
  assert.equal(maybe.data, null);
});

test("rest: upsert merges on a unique column", async () => {
  const a = await alice.from("todos").upsert({ slug: `same${stamp}`, title: "v1", user_id: aliceId }, { onConflict: "slug" }).select().single();
  assert.equal(a.error, null);
  const b = await alice.from("todos").upsert({ slug: `same${stamp}`, title: "v2", user_id: aliceId }, { onConflict: "slug" }).select().single();
  assert.equal(b.error, null);
  assert.equal(b.data.id, a.data.id);
  assert.equal(b.data.title, "v2");
});

test("rest: an unknown table and an unknown column give errors", async () => {
  const t = await alice.from("no_such_table").select("*");
  assert.ok(t.error);
  const c = await alice.from("todos").select("nope");
  assert.ok(c.error);
});

test("a bad api key is refused", async () => {
  const bad = createClient(url, "not-a-key", opts);
  const r = await bad.from("todos").select("*");
  assert.ok(r.error);
});

test("row level security: nobody else sees or changes alice's todos", async () => {
  const mine = await alice.from("todos").insert({ title: "alice only", slug: `private${stamp}`, user_id: aliceId }).select().single();
  assert.equal(mine.error, null);
  const id = mine.data.id;

  const anonRows = await anon.from("todos").select("*");
  assert.equal(anonRows.error, null);
  assert.equal(anonRows.data.length, 0);

  const bobRows = await bob.from("todos").select("*").eq("id", id);
  assert.equal(bobRows.data.length, 0);

  const bobCount = await bob.from("todos").select("*", { count: "exact", head: true });
  assert.equal(bobCount.count, 0);

  const bobFake = await bob.from("todos").insert({ title: "as alice", user_id: aliceId });
  assert.ok(bobFake.error, "bob must not insert rows for alice");
  assert.equal(bobFake.error.code, "42501");

  const bobNull = await bob.from("todos").insert({ title: "no owner" });
  assert.ok(bobNull.error, "a row without an owner breaks the rule");

  const bobEdit = await bob.from("todos").update({ title: "hacked" }).eq("id", id).select();
  assert.equal(bobEdit.error, null);
  assert.equal(bobEdit.data.length, 0);

  const bobDelete = await bob.from("todos").delete().eq("id", id).select();
  assert.equal(bobDelete.data.length, 0);

  const bobUpsert = await bob.from("todos").upsert({ slug: `private${stamp}`, title: "taken", user_id: bobId }, { onConflict: "slug" });
  assert.ok(bobUpsert.error, "bob must not overwrite alice's row through upsert");

  const giveAway = await alice.from("todos").update({ user_id: bobId }).eq("id", id);
  assert.ok(giveAway.error, "a row must still pass the rule after an update");

  const still = await alice.from("todos").select("title, user_id").eq("id", id).single();
  assert.equal(still.data.title, "alice only");
  assert.equal(still.data.user_id, aliceId);

  const bobOwn = await bob.from("todos").insert({ title: "bob's", user_id: bobId }).select().single();
  assert.equal(bobOwn.error, null);
});

test("row level security: the service_role key sees every row", async () => {
  const all = await admin.from("todos").select("user_id");
  assert.equal(all.error, null);
  const owners = new Set(all.data.map((r) => r.user_id));
  assert.ok(owners.has(aliceId));
  assert.ok(owners.has(bobId));
});

test("row level security: public read, logged in write", async () => {
  const noWrite = await anon.from("notes").insert({ body: "from anon" });
  assert.ok(noWrite.error);

  const write = await alice.from("notes").insert({ body: `hello ${stamp}` }).select().single();
  assert.equal(write.error, null);

  const read = await anon.from("notes").select("body").eq("body", `hello ${stamp}`);
  assert.equal(read.data.length, 1);

  const noDelete = await alice.from("notes").delete().eq("id", write.data.id).select();
  assert.equal(noDelete.data.length, 0, "notes has no delete rule, so nothing is deleted");
});

test("anon: nobody logged in owns nothing, not even rows with an empty owner", async () => {
  const add = await anon.from("todos").insert({ title: "anon row", user_id: "" });
  assert.equal(add.error?.code, "42501");
  assert.equal((await admin.from("todos").insert({ title: `empty owner ${stamp}`, user_id: "" })).error, null);
  const seen = await anon.from("todos").select("*");
  assert.equal(seen.error, null);
  assert.equal(seen.data.length, 0);
  const edit = await anon.from("todos").update({ title: "hacked" }).eq("user_id", "").select();
  assert.equal(edit.data.length, 0);
});

test("rest: the other filters, and text that looks like a number or a boolean", async () => {
  const tag = `f${stamp}`;
  const rows = ["007", "true", "Milk", "milk"].map((title) => ({ title, tag, user_id: aliceId }));
  const ins = await alice.from("todos").insert(rows).select("id, done");
  assert.equal(ins.error, null);
  assert.equal(ins.data[0].done, false);
  const ids = ins.data.map((r) => r.id);
  const q = () => alice.from("todos").select("id, title").eq("tag", tag).order("id");
  const titles = async (query) => {
    const r = await query;
    assert.equal(r.error, null);
    return r.data.map((x) => x.title);
  };
  assert.deepEqual(await titles(q().eq("title", "007")), ["007"]);
  assert.deepEqual(await titles(q().eq("title", "true")), ["true"]);
  assert.deepEqual(await titles(q().in("title", ["007", "true"])), ["007", "true"]);
  assert.deepEqual(await titles(q().like("title", "mi%")), ["milk"]);
  assert.deepEqual(await titles(q().ilike("title", "mi%")), ["Milk", "milk"]);
  assert.deepEqual(await titles(q().neq("title", "milk")), ["007", "true", "Milk"]);
  assert.deepEqual(await titles(q().not("title", "eq", "milk")), ["007", "true", "Milk"]);
  assert.deepEqual(await titles(q().gt("id", ids[2])), ["milk"]);
  assert.deepEqual(await titles(q().gte("id", ids[2])), ["Milk", "milk"]);
  assert.deepEqual(await titles(q().lt("id", ids[1])), ["007"]);
  assert.deepEqual(await titles(q().lte("id", ids[1])), ["007", "true"]);
  assert.deepEqual(await titles(q().limit(2)), ["007", "true"]);
  assert.equal((await q().eq("done", false)).data.length, 4);
  assert.ok((await q().limit("18446744073709551615")).error, "a huge limit is refused");
  assert.equal((await alice.from("todos").select("id").limit(1)).error, null, "the server is still up");
});

test("rest: a failed .single() write changes nothing", async () => {
  const tag = `s${stamp}`;
  const rows = ["one", "two"].map((title) => ({ title, tag, user_id: aliceId }));
  assert.equal((await alice.from("todos").insert(rows)).error, null);
  assert.ok((await alice.from("todos").update({ title: "both" }).eq("tag", tag).select().single()).error);
  assert.ok((await alice.from("todos").delete().eq("tag", tag).select().single()).error);
  const left = await alice.from("todos").select("title").eq("tag", tag).order("id");
  assert.deepEqual(left.data.map((r) => r.title), ["one", "two"]);
});

test("rest: upsert on the primary key, and a duplicate gives 409", async () => {
  const a = await alice.from("todos").insert({ title: "v1", slug: `dup${stamp}`, user_id: aliceId }).select().single();
  const b = await alice.from("todos").upsert({ id: a.data.id, title: "v2", user_id: aliceId }).select().single();
  assert.equal(b.error, null);
  assert.equal(b.data.title, "v2");
  assert.equal(b.data.slug, `dup${stamp}`);
  const steal = await bob.from("todos").upsert({ id: a.data.id, title: "stolen", user_id: bobId });
  assert.equal(steal.error?.code, "42501");
  const dup = await alice.from("todos").insert({ title: "x", slug: `dup${stamp}`, user_id: aliceId });
  assert.equal(dup.status, 409);
  assert.equal(dup.error.code, "23505");
});

// Each visitor below has its own made up address, as a reverse proxy would report it.
const from = (ip) => createClient(url, key, { ...opts, global: { headers: { "x-forwarded-for": ip } } });
const octet = () => Math.floor(Math.random() * 250) + 1;
const someIp = () => `10.${octet()}.${octet()}.${octet()}`;

test("auth: guessing a password is stopped, and only for the guesser", async () => {
  const email = `guess${stamp}@example.com`;
  const attacker = from(someIp());
  const owner = from(someIp());
  assert.equal((await owner.auth.signUp({ email, password })).error, null);
  for (let i = 0; i < 10; i++) {
    const r = await attacker.auth.signInWithPassword({ email, password: `wrong-${i}` });
    assert.equal(r.error?.code, "invalid_credentials");
  }
  const stopped = await attacker.auth.signInWithPassword({ email, password });
  assert.equal(stopped.error?.status, 429, "even the right password is refused now");
  assert.equal(stopped.error.code, "over_request_rate_limit");
  const raw = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: key, "x-forwarded-for": "10.0.0.1", "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(raw.status, 200, "another visitor is not affected");
  assert.equal((await owner.auth.signInWithPassword({ email, password })).error, null, "the owner can still log in");
});

test("auth: one address cannot try many accounts", async () => {
  const c = from(someIp());
  const codes = [];
  for (let i = 0; i < 31; i++) {
    codes.push((await c.auth.signInWithPassword({ email: `nobody${i}-${stamp}@example.com`, password })).error.status);
  }
  assert.deepEqual(codes, [...Array(30).fill(400), 429]);
  assert.equal((await c.auth.signUp({ email: `late${stamp}@example.com`, password })).error?.status, 429);
});

test("auth: user metadata and identities are kept", async () => {
  const c = createClient(url, key, opts);
  const up = await c.auth.signUp({ email: `meta${stamp}@example.com`, password, options: { data: { name: "Zoë", age: 7 } } });
  assert.equal(up.error, null);
  assert.deepEqual(up.data.user.user_metadata, { name: "Zoë", age: 7 });
  assert.equal(up.data.user.identities.length, 1);
  assert.deepEqual((await c.auth.getUser()).data.user.user_metadata, { name: "Zoë", age: 7 });
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(check, ms = 6000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await sleep(50);
  }
  return check();
}

function join(channel) {
  return new Promise((resolve, reject) => {
    channel.subscribe((status, err) => {
      if (status === "SUBSCRIBED") resolve();
      else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(err ?? new Error(status));
    });
  });
}

test("realtime: alice sees her changes live and bob does not", async () => {
  const aliceGot = [];
  const bobGot = [];
  const a = alice
    .channel("alice-todos")
    .on("postgres_changes", { event: "*", schema: "public", table: "todos" }, (p) => aliceGot.push(p));
  const b = bob
    .channel("bob-todos")
    .on("postgres_changes", { event: "*", schema: "public", table: "todos" }, (p) => bobGot.push(p));
  await join(a);
  await join(b);

  const ins = await alice.from("todos").insert({ title: "live one", user_id: aliceId }).select().single();
  assert.equal(ins.error, null);
  assert.ok(await until(() => aliceGot.some((p) => p.eventType === "INSERT")), "alice got no insert event");
  const got = aliceGot.find((p) => p.eventType === "INSERT");
  assert.equal(got.table, "todos");
  assert.equal(got.new.title, "live one");
  assert.equal(got.new.user_id, aliceId);

  const upd = await alice.from("todos").update({ title: "live two" }).eq("id", ins.data.id);
  assert.equal(upd.error, null);
  assert.ok(await until(() => aliceGot.some((p) => p.eventType === "UPDATE")), "alice got no update event");
  assert.equal(aliceGot.find((p) => p.eventType === "UPDATE").new.title, "live two");

  const del = await alice.from("todos").delete().eq("id", ins.data.id);
  assert.equal(del.error, null);
  assert.ok(await until(() => aliceGot.some((p) => p.eventType === "DELETE")), "alice got no delete event");
  assert.equal(aliceGot.find((p) => p.eventType === "DELETE").old.id, ins.data.id);

  await sleep(300);
  assert.equal(bobGot.filter((p) => p.eventType !== "DELETE").length, 0, "bob saw alice's row");
  await alice.removeChannel(a);
  await bob.removeChannel(b);
});

test("realtime: a filter only sends matching rows", async () => {
  const got = [];
  const c = admin
    .channel("admin-notes")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "notes", filter: "body=eq.wanted" }, (p) => got.push(p));
  await join(c);
  assert.equal((await admin.from("notes").insert({ body: "not this" })).error, null);
  assert.equal((await admin.from("notes").insert({ body: "wanted" })).error, null);
  assert.ok(await until(() => got.length > 0), "no filtered event arrived");
  await sleep(300);
  assert.equal(got.length, 1);
  assert.equal(got[0].new.body, "wanted");
  await admin.removeChannel(c);
});

test("realtime: broken messages do not stop the server", async () => {
  const wsUrl = `${url.replace("http", "ws")}/realtime/v1/websocket?vsn=2.0.0&apikey=${key}`;
  const changes = (list) => ({ config: { postgres_changes: list } });
  const payloads = ["hello", "", 5, null, true, [], ["x"], {}, { config: 5 }, { access_token: 5 }, { access_token: {} }, changes("x"), changes(["x", 1, null, [1]])];
  const events = ["phx_join", "access_token", "phx_leave", "x"];
  const texts = ["", "not json", "5", "null", "[]", "{}", "[1,2,3,4,5]", '{"event":{},"topic":[],"payload":"x"}'];
  for (const event of events) for (const p of payloads) texts.push(JSON.stringify([null, "1", "t", event, p]));
  // A new socket for each message, so a closed one cannot hide the next.
  await Promise.all(texts.map((text) => new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    ws.onerror = () => reject(new Error(`no socket for ${text}`));
    ws.onopen = () => {
      ws.send(text);
      setTimeout(() => { ws.close(); resolve(); }, 300);
    };
  })));
  assert.equal((await fetch(`${url}/rest/v1/`)).status, 200);
  const c = anon.channel("still-alive").on("postgres_changes", { event: "*", schema: "public", table: "notes" }, () => {});
  await join(c);
  await anon.removeChannel(c);
});

test("realtime: a filter on a text column matches digits", async () => {
  const got = [];
  const c = admin
    .channel("admin-digits")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "notes", filter: "body=eq.007" }, (p) => got.push(p));
  await join(c);
  assert.equal((await admin.from("notes").insert([{ body: "7" }, { body: "007" }])).error, null);
  assert.ok(await until(() => got.length > 0), "no event arrived");
  await sleep(300);
  assert.deepEqual(got.map((p) => p.new.body), ["007"]);
  await admin.removeChannel(c);
});

test("storage: folders with accents list, and the ETag changes with the file", async () => {
  const bucket = `more${stamp}`;
  assert.equal((await admin.storage.createBucket(bucket, { public: false })).error, null);
  assert.equal((await admin.storage.updateBucket(bucket, { public: true })).error, null);
  assert.equal((await admin.storage.getBucket(bucket)).data.public, true);
  const files = admin.storage.from(bucket);
  assert.equal((await files.upload("café/menu.txt", new Blob(["one"], { type: "text/plain" }))).error, null);
  assert.deepEqual((await files.list("café")).data.map((f) => f.name), ["menu.txt"]);
  const link = files.getPublicUrl("café/menu.txt").data.publicUrl;
  const before = await fetch(link);
  assert.equal(await before.text(), "one");
  assert.match(before.headers.get("last-modified"), /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/);
  await sleep(20);
  assert.equal((await files.update("café/menu.txt", new Blob(["two"], { type: "text/plain" }))).error, null);
  const after = await fetch(link);
  assert.equal(await after.text(), "two");
  assert.notEqual(after.headers.get("etag"), before.headers.get("etag"));
  assert.equal((await admin.storage.emptyBucket(bucket)).error, null);
  assert.equal((await admin.storage.deleteBucket(bucket)).error, null);
});

test("storage: buckets, upload, list, download, update and remove", async () => {
  const bucket = `files${stamp}`;
  assert.equal((await admin.storage.createBucket(bucket, { public: false })).error, null);
  assert.ok((await alice.storage.createBucket(`nope${stamp}`, { public: false })).error, "only the service key makes buckets");
  const got = await admin.storage.getBucket(bucket);
  assert.equal(got.error, null);
  assert.equal(got.data.id, bucket);
  assert.equal(got.data.public, false);

  const files = alice.storage.from(bucket);
  const text = "hello from supablood";
  const up = await files.upload(`${aliceId}/hello.txt`, new Blob([text], { type: "text/plain" }));
  assert.equal(up.error, null);
  assert.equal(up.data.path, `${aliceId}/hello.txt`);
  assert.equal(up.data.fullPath, `${bucket}/${aliceId}/hello.txt`);
  assert.ok((await files.upload(`${aliceId}/hello.txt`, new Blob(["again"]))).error, "a second upload without upsert fails");

  const bytes = new Uint8Array([0, 1, 2, 250, 255]);
  assert.equal((await files.upload(`${aliceId}/data.bin`, bytes, { contentType: "application/octet-stream" })).error, null);

  const dl = await files.download(`${aliceId}/hello.txt`);
  assert.equal(dl.error, null);
  assert.equal(await dl.data.text(), text);
  const dl2 = await files.download(`${aliceId}/data.bin`);
  assert.equal(dl2.error, null);
  assert.deepEqual(new Uint8Array(await dl2.data.arrayBuffer()), bytes);

  const ls = await files.list(aliceId);
  assert.equal(ls.error, null);
  assert.deepEqual(ls.data.map((f) => f.name), ["data.bin", "hello.txt"]);
  assert.equal(ls.data[1].metadata.size, text.length);
  const root = await files.list();
  assert.equal(root.error, null);
  assert.ok(root.data.some((f) => f.name === aliceId && f.id === null), "the user folder shows at the top");

  const bobFiles = bob.storage.from(bucket);
  assert.ok((await bobFiles.download(`${aliceId}/hello.txt`)).error, "bob cannot read alice's file");
  assert.ok((await bobFiles.upload(`${aliceId}/evil.txt`, new Blob(["x"]))).error, "bob cannot write in alice's folder");
  assert.deepEqual((await bobFiles.list(aliceId)).data, []);
  assert.equal((await bobFiles.remove([`${aliceId}/hello.txt`])).data.length, 0);

  assert.equal((await files.update(`${aliceId}/hello.txt`, new Blob(["changed"], { type: "text/plain" }))).error, null);
  assert.equal(await (await files.download(`${aliceId}/hello.txt`)).data.text(), "changed");
  assert.equal((await files.upload(`${aliceId}/hello.txt`, new Blob(["upserted"]), { upsert: true })).error, null);
  assert.equal(await (await files.download(`${aliceId}/hello.txt`)).data.text(), "upserted");

  const big = new Uint8Array(3 * 1024 * 1024).map((_, i) => i % 251);
  assert.equal((await files.upload(`${aliceId}/big.bin`, new Blob([big]))).error, null, "a 3 MB file uploads");
  assert.deepEqual(new Uint8Array(await (await files.download(`${aliceId}/big.bin`)).data.arrayBuffer()), big);

  const rm = await files.remove([`${aliceId}/hello.txt`, `${aliceId}/data.bin`, `${aliceId}/big.bin`]);
  assert.equal(rm.error, null);
  assert.equal(rm.data.length, 3);
  assert.deepEqual((await files.list(aliceId)).data, []);
  assert.equal((await admin.storage.deleteBucket(bucket)).error, null);
});

test("storage: a public bucket serves files with no key", async () => {
  const bucket = `public${stamp}`;
  assert.equal((await admin.storage.createBucket(bucket, { public: true })).error, null);
  assert.equal((await admin.storage.from(bucket).upload("logo.txt", new Blob(["public file"], { type: "text/plain" }))).error, null);
  const { data } = admin.storage.from(bucket).getPublicUrl("logo.txt");
  const res = await fetch(data.publicUrl);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "public file");
  const buckets = await anon.storage.listBuckets();
  assert.equal(buckets.error, null);
  assert.ok(buckets.data.some((b) => b.id === bucket));
  assert.ok((await admin.storage.deleteBucket(bucket)).error, "a bucket with files cannot be deleted");
  assert.equal((await admin.storage.emptyBucket(bucket)).error, null);
  assert.equal((await admin.storage.deleteBucket(bucket)).error, null);
});

test("auth: log out", async () => {
  for (const client of [alice, bob]) {
    const out = await client.auth.signOut();
    assert.equal(out.error, null);
  }
});

test("realtime: close the sockets", async () => {
  for (const c of [alice, bob, anon, admin]) {
    await c.removeAllChannels();
    c.realtime.disconnect();
  }
});
