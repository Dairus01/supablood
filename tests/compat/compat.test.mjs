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
  const inn = await supabase.auth.signInWithPassword({ email, password });
  assert.equal(inn.error, null);
  assert.ok(inn.data.session?.access_token);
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
});

test("auth: log out", async () => {
  const out = await supabase.auth.signOut();
  assert.equal(out.error, null);
});
