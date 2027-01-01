// Runs the real supabase-js client against a running Supablood.
// Start Supablood first, then:
//   SUPABLOOD_URL=http://localhost:54321 SUPABLOOD_ANON_KEY=... npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABLOOD_URL ?? "http://localhost:54321";
const key = process.env.SUPABLOOD_ANON_KEY;
if (!key) throw new Error("Set SUPABLOOD_ANON_KEY to the anon key Supablood prints");

const supabase = createClient(url, key, { auth: { persistSession: false } });
const email = `test${Date.now()}@example.com`;
const password = "a-long-test-password";

test("auth: sign up and log in", async () => {
  const up = await supabase.auth.signUp({ email, password });
  assert.equal(up.error, null);
  assert.equal(up.data.user.email, email);
  const inn = await supabase.auth.signInWithPassword({ email, password });
  assert.equal(inn.error, null);
  assert.ok(inn.data.session?.access_token);
});

test("auth: a wrong password is refused", async () => {
  const other = createClient(url, key, { auth: { persistSession: false } });
  const bad = await other.auth.signInWithPassword({ email, password: "not-the-password" });
  assert.ok(bad.error);
  assert.equal(bad.data.session, null);
});

test("auth: get user and refresh the session", async () => {
  const me = await supabase.auth.getUser();
  assert.equal(me.error, null);
  assert.equal(me.data.user.email, email);
  const r = await supabase.auth.refreshSession();
  assert.equal(r.error, null);
  assert.ok(r.data.session?.access_token);
});

test("rest: insert, filter, update, delete", async () => {
  const { data: { user } } = await supabase.auth.getUser();
  const ins = await supabase.from("todos").insert({ title: "first", user_id: user.id }).select().single();
  assert.equal(ins.error, null);
  assert.equal(ins.data.title, "first");

  const eq = await supabase.from("todos").select("*").eq("id", ins.data.id);
  assert.equal(eq.data.length, 1);

  const up = await supabase.from("todos").update({ title: "changed" }).eq("id", ins.data.id).select().single();
  assert.equal(up.data.title, "changed");

  const count = await supabase.from("todos").select("*", { count: "exact", head: true });
  assert.ok(count.count >= 1);

  const del = await supabase.from("todos").delete().eq("id", ins.data.id);
  assert.equal(del.error, null);
  const gone = await supabase.from("todos").select("id").eq("id", ins.data.id);
  assert.equal(gone.data.length, 0);
});

test("rest: many rows, order, range, in, ilike and is null", async () => {
  const titles = ["buy milk", "Buy bread", "walk dog", "call mum", "pay rent"];
  const many = await supabase.from("todos").insert(titles.map((title) => ({ title, tag: "batch" }))).select("id, title");
  assert.equal(many.error, null);
  assert.equal(many.data.length, 5);

  const ordered = await supabase.from("todos").select("title").eq("tag", "batch").order("title", { ascending: false }).range(0, 1);
  assert.equal(ordered.error, null);
  assert.deepEqual(ordered.data.map((r) => r.title), ["walk dog", "pay rent"]);

  const inList = await supabase.from("todos").select("title").in("title", ["walk dog", "call mum"]);
  assert.equal(inList.data.length, 2);

  const like = await supabase.from("todos").select("title").ilike("title", "%buy%");
  assert.equal(like.data.length, 2);

  const nulls = await supabase.from("todos").select("id").eq("tag", "batch").is("user_id", null);
  assert.equal(nulls.data.length, 5);

  const single = await supabase.from("todos").select("id").eq("tag", "batch").single();
  assert.ok(single.error, "single() on many rows should fail");

  const maybe = await supabase.from("todos").select("id").eq("title", "no such todo").maybeSingle();
  assert.equal(maybe.error, null);
  assert.equal(maybe.data, null);

  const cleanup = await supabase.from("todos").delete().eq("tag", "batch");
  assert.equal(cleanup.error, null);
});

test("rest: upsert merges on a unique column", async () => {
  const a = await supabase.from("todos").upsert({ slug: "same", title: "v1" }, { onConflict: "slug" }).select().single();
  assert.equal(a.error, null);
  const b = await supabase.from("todos").upsert({ slug: "same", title: "v2" }, { onConflict: "slug" }).select().single();
  assert.equal(b.error, null);
  assert.equal(b.data.id, a.data.id);
  assert.equal(b.data.title, "v2");
});

test("rest: an unknown table and an unknown column give errors", async () => {
  const t = await supabase.from("no_such_table").select("*");
  assert.ok(t.error);
  const c = await supabase.from("todos").select("nope");
  assert.ok(c.error);
});

test("a bad api key is refused", async () => {
  const bad = createClient(url, "not-a-key", { auth: { persistSession: false } });
  const r = await bad.from("todos").select("*");
  assert.ok(r.error);
});

test("auth: log out", async () => {
  const out = await supabase.auth.signOut();
  assert.equal(out.error, null);
});
