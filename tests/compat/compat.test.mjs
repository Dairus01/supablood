// Runs the real supabase-js client against a running Supablood. Its schema.sql is
// examples/schema.sql followed by tests/compat/schema.sql, and the same for policies.toml. Then:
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

test("rest: or, renamed columns, JSON paths and embedded tables", async () => {
  const n = Date.now() * 10;
  const put = async (table, rows) => assert.equal((await admin.from(table).insert(rows)).error, null, table);
  await put("authors", [{ id: n, name: "Ann" }, { id: n + 1, name: "Ben" }]);
  await put("posts", [
    { id: n, title: "first", author_id: n, meta: { lang: "en", stats: { views: 5 }, list: ["a", "b"] } },
    { id: n + 1, title: "second", author_id: n + 1, meta: { lang: "fr" } },
    { id: n + 2, title: "third, last", author_id: null },
  ]);
  await put("comments", [
    { id: n, post_id: n, body: "c1", hidden: false },
    { id: n + 1, post_id: n, body: "c2", hidden: false },
    { id: n + 2, post_id: n, body: "secret", hidden: true },
    { id: n + 3, post_id: n + 1, body: "hidden only", hidden: true },
  ]);
  await put("tags", [{ id: n, name: "red" }, { id: n + 1, name: "blue" }]);
  await put("post_tags", [{ post_id: n, tag_id: n }, { post_id: n, tag_id: n + 1 }, { post_id: n + 1, tag_id: n }]);
  await put("drafts", [{ id: n, post_id: n, body: "draft" }]);
  const q = (select, o) => anon.from("posts").select(select, o).gte("id", n).lte("id", n + 2).order("id");
  const ok = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
  const titles = async (query) => ok(await query).map((r) => r.title);

  assert.deepEqual(await titles(q("title").or("title.eq.first,author_id.is.null")), ["first", "third, last"]);
  assert.deepEqual(await titles(q("title").or(`title.eq."third, last",and(title.eq.second,author_id.eq.${n + 1})`)), ["second", "third, last"]);
  assert.deepEqual(await titles(q("title").or("not.or(title.eq.first,title.eq.second)").limit(5).or("id.gt.0,id.lt.0")), ["third, last"]);

  assert.deepEqual(ok(await q("name:title, lang:meta->>lang, meta->stats, views:meta->stats->views, text:id::text").limit(1)),
    [{ name: "first", lang: "en", stats: { views: 5 }, views: 5, text: String(n) }]);
  assert.deepEqual(ok(await q("meta").limit(1))[0].meta, { lang: "en", stats: { views: 5 }, list: ["a", "b"] });
  assert.deepEqual(await titles(q("title").eq("meta->>lang", "fr")), ["second"]);

  // To one, to many, many to many, and two levels deep. Hidden comments must never show.
  const full = ok(await q("title, authors(name), comments(body), tags(name)").order("id", { referencedTable: "comments", ascending: false }).order("name", { referencedTable: "tags" }));
  assert.deepEqual(full, [
    { title: "first", authors: { name: "Ann" }, comments: [{ body: "c2" }, { body: "c1" }], tags: [{ name: "blue" }, { name: "red" }] },
    { title: "second", authors: { name: "Ben" }, comments: [], tags: [{ name: "red" }] },
    { title: "third, last", authors: null, comments: [], tags: [] },
  ]);
  const deep = ok(await anon.from("authors").select("name, posts(title, comments(body))").eq("id", n).single());
  assert.deepEqual(deep.posts[0].comments.map((c) => c.body).sort(), ["c1", "c2"]);
  assert.deepEqual(ok(await q("title, writer:author_id(name)").limit(1)), [{ title: "first", writer: { name: "Ann" } }]);
  assert.deepEqual(ok(await q("comments(count)").limit(2)), [{ comments: [{ count: 2 }] }, { comments: [{ count: 0 }] }]);
  assert.deepEqual(ok(await q("id, comments(body)").order("id", { referencedTable: "comments" }).limit(1, { referencedTable: "comments" }))[0].comments, [{ body: "c1" }]);

  // !inner keeps only parents that have a visible match, and counts agree.
  const inner = await q("title, comments!inner(body)", { count: "exact" });
  assert.deepEqual(ok(inner).map((r) => r.title), ["first"]);
  assert.equal(inner.count, 1);
  assert.deepEqual(await titles(q("title, comments!inner(body)").eq("comments.body", "secret")), []);
  assert.deepEqual(await titles(q("title, tags!inner(name)").eq("tags.name", "blue")), ["first"]);
  assert.deepEqual(await titles(q("title, authors!inner(name)").eq("authors.name", "Ben")), ["second"]);

  // A table with no rule stays closed inside an embed, and Supablood's own tables do not exist.
  assert.deepEqual(ok(await q("title, drafts(body)"))[0].drafts, []);
  assert.deepEqual(await titles(q("title, drafts!inner(body)")), []);
  assert.equal(ok(await admin.from("posts").select("drafts(body)").eq("id", n).single()).drafts.length, 1);
  for (const bad of ["_auth_users(*)", "todos(*)", "nope(*)", "comments(nope)", "comments(", "title::evil", "meta->'x"]) {
    assert.ok((await q(bad)).error, bad);
  }

  const made = ok(await alice.from("posts").insert({ id: n + 5, title: "new", author_id: n }).select("title, authors(name)").single());
  assert.deepEqual(made, { title: "new", authors: { name: "Ann" } });
  const page = await anon.from("posts").select("id", { count: "exact" }).gte("id", n).order("id").range(1, 2);
  assert.equal(ok(page).length, 2);
});

test("rest: an upsert cannot take over a row however its key is written", async () => {
  const mine = (await alice.from("todos").insert({ title: "keep", user_id: aliceId }).select().single()).data;
  for (const id of [mine.id, `${mine.id}`, `0${mine.id}`, ` ${mine.id}`, `${mine.id}.0`, `+${mine.id}`]) {
    const r = await bob.from("todos").upsert({ id, title: "taken", user_id: bobId });
    assert.ok(r.error, `id written as "${id}"`);
    const many = await bob.from("todos").upsert([{ id: mine.id + 1_000_000, title: "x", user_id: bobId }, { id, title: "taken", user_id: bobId }]);
    assert.ok(many.error, `id written as "${id}" in a list`);
  }
  assert.equal((await alice.from("todos").select("title").eq("id", mine.id).single()).data.title, "keep");
});

test("rest: a value of the wrong type is the caller's mistake", async () => {
  const r = await admin.from("posts").insert({ id: "not a number", title: "x" });
  assert.equal(r.status, 400);
  assert.equal(r.error.code, "22P02");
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

test("auth: updateUser changes the email, password and metadata", async () => {
  const email = `update${stamp}@example.com`;
  const c = createClient(url, key, opts);
  const phone = createClient(url, key, opts);
  assert.equal((await c.auth.signUp({ email, password, options: { data: { name: "A", keep: { x: 1 }, gone: 1, on: true } } })).error, null);
  const other = await phone.auth.signInWithPassword({ email, password });
  assert.equal(other.error, null);

  const meta = await c.auth.updateUser({ data: { name: "B", gone: null, list: [1, "two"] } });
  assert.equal(meta.error, null);
  assert.deepEqual(meta.data.user.user_metadata, { keep: { x: 1 }, on: true, name: "B", list: [1, "two"] });
  assert.equal((await c.auth.updateUser({ password: "short" })).error?.code, "weak_password");
  assert.equal((await c.auth.updateUser({ password })).error?.code, "same_password");
  assert.equal((await c.auth.updateUser({ email: aliceEmail })).error?.code, "email_exists");
  assert.equal((await c.auth.updateUser({ email: `new-${email}`, password: "another-password" })).error, null);

  const login = (e, p) => createClient(url, key, opts).auth.signInWithPassword({ email: e, password: p });
  assert.ok((await login(email, password)).error);
  assert.ok((await login(`new-${email}`, password)).error);
  assert.equal((await login(`new-${email}`, "another-password")).error, null);
  assert.equal((await c.auth.refreshSession()).error, null, "this session goes on");
  assert.ok((await phone.auth.refreshSession()).error, "a new password logs out other devices");
  assert.ok((await anon.auth.updateUser({ data: {} })).error, "only for logged in users");
});

test("auth: sign out can end one session, the others or all", async () => {
  const email = `scopes${stamp}@example.com`;
  const make = () => createClient(url, key, opts);
  const [a, b, c] = [make(), make(), make()];
  assert.equal((await a.auth.signUp({ email, password })).error, null);
  for (const x of [b, c]) assert.equal((await x.auth.signInWithPassword({ email, password })).error, null);
  const token = async (x) => (await x.auth.getSession()).data.session.refresh_token;
  const works = async (t) => (await make().auth.refreshSession({ refresh_token: t })).error === null;
  const aToken = await token(a);
  assert.equal((await a.auth.signOut({ scope: "local" })).error, null);
  assert.equal(await works(aToken), false);
  assert.equal((await b.auth.refreshSession()).error, null, "b is still logged in");
  assert.equal((await b.auth.signOut({ scope: "others" })).error, null);
  assert.equal(await works(await token(c)), false);
  assert.equal((await b.auth.refreshSession()).error, null);
  const bToken = await token(b);
  assert.equal((await b.auth.signOut()).error, null);
  assert.equal(await works(bToken), false);
});

test("auth: admin calls work with the service key only", async () => {
  const email = `admin-made${stamp}@example.com`;
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { team: "x" } });
  assert.equal(made.error, null);
  const id = made.data.user.id;
  assert.deepEqual(made.data.user.user_metadata, { team: "x" });
  assert.equal((await admin.auth.admin.createUser({ email, password })).error?.code, "email_exists");
  const c = createClient(url, key, opts);
  assert.equal((await c.auth.signInWithPassword({ email, password })).error, null);
  assert.equal((await admin.auth.admin.getUserById(id)).data.user.email, email);
  const list = await admin.auth.admin.listUsers({ page: 1, perPage: 2 });
  assert.equal(list.error, null);
  assert.equal(list.data.users.length, 2);
  assert.ok(list.data.total > 2);
  assert.equal(list.data.nextPage, 2);
  assert.ok(list.data.lastPage >= 2);
  assert.ok(!JSON.stringify(list.data).includes("hash"), "password hashes stay private");
  assert.equal((await admin.auth.admin.updateUserById(id, { password: "set-by-admin" })).error, null);
  assert.equal((await c.auth.signInWithPassword({ email, password: "set-by-admin" })).error, null);
  for (const nobody of [alice, anon]) {
    assert.equal((await nobody.auth.admin.listUsers()).error?.status, 403);
    assert.equal((await nobody.auth.admin.deleteUser(id)).error?.status, 403);
  }
  assert.equal((await admin.auth.admin.deleteUser(id)).error, null);
  assert.ok((await c.auth.signInWithPassword({ email, password: "set-by-admin" })).error);
  assert.ok((await admin.auth.admin.getUserById(id)).error);
});

test("storage: signed URLs, move, copy, info, exists and list v2", async () => {
  const bucket = `signed${stamp}`;
  assert.equal((await admin.storage.createBucket(bucket)).error, null);
  const mine = alice.storage.from(bucket);
  const dir = aliceId;
  const up = (name, text, o) => mine.upload(`${dir}/${name}`, new Blob([text], { type: "text/plain" }), o);
  assert.equal((await up("a file é.txt", "hello world")).error, null);

  // Signed downloads work with no key, for that file only, until they expire.
  const signed = await mine.createSignedUrl(`${dir}/a file é.txt`, 60, { download: "my name.txt" });
  assert.equal(signed.error, null);
  const got = await fetch(signed.data.signedUrl);
  assert.equal(got.status, 200);
  assert.match(got.headers.get("content-disposition"), /attachment; filename\*=UTF-8''my%20name\.txt/);
  assert.equal(await got.text(), "hello world");
  const token = new URL(signed.data.signedUrl).searchParams.get("token");
  assert.equal((await up("other.txt", "other")).error, null);
  const wrong = await fetch(`${url}/storage/v1/object/sign/${bucket}/${dir}/other.txt?token=${token}`);
  assert.equal(wrong.status, 400);
  const asLogin = await fetch(`${url}/rest/v1/todos`, { headers: { apikey: key, Authorization: `Bearer ${token}` } });
  assert.equal(asLogin.status, 401, "a file token is not a login");
  const loginAsFile = await fetch(`${url}/storage/v1/object/sign/${bucket}/${dir}/other.txt?token=${key}`);
  assert.equal(loginAsFile.status, 400);
  const brief = await mine.createSignedUrl(`${dir}/other.txt`, 1);
  await new Promise((r) => setTimeout(r, 2200));
  assert.equal((await fetch(brief.data.signedUrl)).status, 400, "expired");
  assert.ok((await bob.storage.from(bucket).createSignedUrl(`${dir}/other.txt`, 60)).error, "only for files you may read");
  const many = await mine.createSignedUrls([`${dir}/other.txt`, `${dir}/none.txt`], 60);
  assert.equal(many.error, null);
  assert.equal(await (await fetch(many.data[0].signedUrl)).text(), "other");
  assert.ok(many.data[1].error);

  // Signed uploads are checked when the URL is made, and keep the owner.
  const slot = await mine.createSignedUploadUrl(`${dir}/signed.txt`);
  assert.equal(slot.error, null);
  const file = () => new Blob(["by link"], { type: "text/plain" });
  assert.equal((await anon.storage.from(bucket).uploadToSignedUrl(slot.data.path, slot.data.token, file())).error, null);
  assert.ok((await anon.storage.from(bucket).uploadToSignedUrl(slot.data.path, slot.data.token, file())).error, "no overwrite");
  assert.ok((await anon.storage.from(bucket).uploadToSignedUrl(`${dir}/x.txt`, slot.data.token, file())).error);
  assert.ok((await bob.storage.from(bucket).createSignedUploadUrl(`${dir}/evil.txt`)).error);
  assert.equal(await (await mine.download(`${dir}/signed.txt`)).data.text(), "by link");

  assert.equal((await mine.move(`${dir}/signed.txt`, `${dir}/sub/moved.txt`)).error, null);
  assert.equal((await mine.exists(`${dir}/signed.txt`)).data, false);
  assert.equal((await mine.exists(`${dir}/sub/moved.txt`)).data, true);
  const copied = await mine.copy(`${dir}/sub/moved.txt`, `${dir}/sub/copy.txt`);
  assert.equal(copied.error, null);
  assert.equal(copied.data.path, `${bucket}/${dir}/sub/copy.txt`);
  assert.ok((await mine.copy(`${dir}/other.txt`, `${dir}/sub/copy.txt`)).error, "no overwrite");
  assert.ok((await bob.storage.from(bucket).move(`${dir}/other.txt`, `${bobId}/stolen.txt`)).error);
  assert.ok((await bob.storage.from(bucket).copy(`${dir}/other.txt`, `${bobId}/stolen.txt`)).error);
  assert.ok((await mine.copy(`${dir}/other.txt`, `${bobId}/planted.txt`)).error);

  const info = await mine.info(`${dir}/other.txt`);
  assert.equal(info.error, null);
  assert.equal(info.data.size, 5);
  assert.equal(info.data.contentType, "text/plain");
  assert.ok((await bob.storage.from(bucket).info(`${dir}/other.txt`)).error);

  const flat = await mine.listV2({ prefix: `${dir}/`, limit: 2 });
  assert.equal(flat.error, null);
  assert.equal(flat.data.objects.length, 2);
  assert.equal(flat.data.hasNext, true);
  const rest = await mine.listV2({ prefix: `${dir}/`, limit: 10, cursor: flat.data.nextCursor });
  assert.equal(rest.data.hasNext, false);
  assert.equal(new Set([...flat.data.objects, ...rest.data.objects].map((o) => o.name)).size, 4);
  const tree = await mine.listV2({ prefix: `${dir}/`, with_delimiter: true });
  assert.deepEqual(tree.data.folders.map((f) => f.name), [`${dir}/sub/`]);
  assert.equal(tree.data.objects.length, 2);
  assert.equal((await bob.storage.from(bucket).listV2({ prefix: "" })).data.objects.length, 0);

  const odd = await fetch(`${url}/storage/v1/object/${bucket}`, { method: "DELETE", headers: { apikey: serviceKey }, body: "not json" });
  assert.equal(odd.status, 400);

  // Parts of a file, cached files, and pages that must not run scripts as this site.
  const head = { apikey: key, Authorization: `Bearer ${(await alice.auth.getSession()).data.session.access_token}` };
  const at = `${url}/storage/v1/object/${bucket}/${dir}/other.txt`;
  const part = await fetch(at, { headers: { ...head, Range: "bytes=1-3" } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 1-3/5");
  assert.equal(await part.text(), "the");
  assert.equal((await fetch(at, { headers: { ...head, Range: "bytes=99-" } })).status, 416);
  const etag = (await fetch(at, { headers: head })).headers.get("etag");
  assert.equal((await fetch(at, { headers: { ...head, "If-None-Match": etag } })).status, 304);
  assert.equal((await mine.upload(`${dir}/p.html`, new Blob(["<script>1</script>"], { type: "text/html" }))).error, null);
  const page = await fetch((await mine.createSignedUrl(`${dir}/p.html`, 60)).data.signedUrl);
  assert.match(page.headers.get("content-security-policy"), /sandbox/);
});

const soon = async (check, what, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.fail(`waited too long for: ${what}`);
};
const joined = (channel) => new Promise((done) => channel.subscribe((status, err) => {
  if (status !== "CLOSED") done(err ? `${status}: ${err.message}` : status);
}));

test("realtime: broadcast reaches everyone else in the channel", async () => {
  const room = `room${stamp}`;
  const got = { a: [], b: [], other: [] };
  const listen = (client, name, topic, config = {}) =>
    client.channel(topic, { config }).on("broadcast", { event: "*" }, (m) => got[name].push([m.event, m.payload]));
  const a = listen(alice, "a", room, { broadcast: { ack: true } });
  const b = listen(bob, "b", room, { broadcast: { self: true } });
  const other = listen(anon, "other", `${room}-other`);
  assert.deepEqual(await Promise.all([a, b, other].map(joined)), ["SUBSCRIBED", "SUBSCRIBED", "SUBSCRIBED"]);

  assert.equal(await a.send({ type: "broadcast", event: "hi é", payload: { n: 1, s: "ü\n" } }), "ok");
  await soon(() => got.b.length === 1, "a to b");
  assert.deepEqual(got.b[0], ["hi é", { n: 1, s: "ü\n" }]);
  await b.send({ type: "broadcast", event: "back", payload: {} });
  await soon(() => got.a.length === 1 && got.b.length === 2, "b to a and itself");

  // Raw bytes, a message bigger than one socket buffer, and plain HTTP.
  await a.send({ type: "broadcast", event: "bytes", payload: new Uint8Array([0, 255, 7]).buffer });
  await soon(() => got.b.length === 3, "bytes");
  assert.deepEqual([...new Uint8Array(got.b[2][1])], [0, 255, 7]);
  const big = "x".repeat(700_000);
  await a.send({ type: "broadcast", event: "big", payload: { big } });
  await soon(() => got.b.length === 4, "big");
  assert.equal(got.b[3][1].big.length, big.length);
  const sender = anon.channel(room);
  assert.deepEqual(await sender.httpSend("http", { x: 1 }), { success: true });
  await soon(() => got.a.length === 2 && got.b.length === 5, "http");
  assert.deepEqual(got.a[1], ["http", { x: 1 }]);
  assert.equal(got.other.length, 0, "other channels hear nothing");
  await Promise.all([alice.removeChannel(a), bob.removeChannel(b), anon.removeChannel(other), anon.removeChannel(sender)]);
});

test("realtime: presence shows who is online", async () => {
  const room = `online${stamp}`;
  const make = (client, key) => client.channel(room, { config: { presence: { key } } });
  const log = [];
  const a = make(alice, "alice")
    .on("presence", { event: "sync" }, () => {})
    .on("presence", { event: "join" }, ({ key: k }) => log.push(`+${k}`))
    .on("presence", { event: "leave" }, ({ key: k }) => log.push(`-${k}`));
  assert.equal(await joined(a), "SUBSCRIBED");
  assert.equal(await a.track({ mood: "fine" }), "ok");
  await soon(() => a.presenceState().alice, "alice sees herself");
  const b = make(bob, "bob").on("presence", { event: "sync" }, () => {});
  assert.equal(await joined(b), "SUBSCRIBED");
  await soon(() => b.presenceState().alice, "bob sees who was there first");
  assert.equal(b.presenceState().alice[0].mood, "fine");
  await b.track({ mood: "new" });
  await soon(() => a.presenceState().bob, "alice sees bob");
  await b.track({ mood: "changed" });
  await soon(() => a.presenceState().bob?.[0].mood === "changed", "bob changes");
  assert.equal(a.presenceState().bob.length, 1);
  await b.untrack();
  await soon(() => !a.presenceState().bob, "bob stops");
  await b.track({ mood: "again" });
  await soon(() => a.presenceState().bob, "bob is back");
  await bob.realtime.disconnect();
  await soon(() => !a.presenceState().bob, "bob's socket closes");
  assert.equal(log[0], "+alice");
  assert.equal(log.at(-1), "-bob");
  await alice.removeChannel(a);
  await bob.removeAllChannels();
});

test("realtime: private channels follow the realtime_messages rules", async () => {
  const room = `team-${stamp}`;
  const conf = { config: { private: true, broadcast: { ack: true } } };
  for (const c of [alice, bob]) await c.realtime.setAuth();
  const nobody = anon.channel(room, conf);
  assert.match(await joined(nobody), /CHANNEL_ERROR.*Unauthorized/);
  await anon.removeChannel(nobody);
  const got = [];
  const a = alice.channel(room, conf).on("broadcast", { event: "*" }, (m) => got.push(m.event));
  const b = bob.channel(room, conf);
  const open = anon.channel(room);
  assert.deepEqual(await Promise.all([a, b, open].map(joined)), ["SUBSCRIBED", "SUBSCRIBED", "SUBSCRIBED"]);
  await open.send({ type: "broadcast", event: "from-public", payload: {} });
  await anon.channel(room, conf).httpSend("from-anon", {}).catch(() => {});
  assert.equal(await b.send({ type: "broadcast", event: "from-bob", payload: {} }), "ok");
  await soon(() => got.length > 0, "bob's message");
  await new Promise((r) => setTimeout(r, 150));
  assert.deepEqual(got, ["from-bob"], "the public channel with this name is another channel");
  const closed = alice.channel(`read-only-${stamp}`, conf);
  assert.equal(await joined(closed), "SUBSCRIBED");
  assert.equal(await closed.send({ type: "broadcast", event: "x", payload: {} }), "error");
  await Promise.all([alice.removeAllChannels(), bob.removeAllChannels(), anon.removeAllChannels()]);
});

test("dashboard: the page is open, its data needs the service key", async () => {
  const page = await fetch(`${url}/dashboard`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.ok(!(await page.text()).includes("eyJ"), "no keys in the page");
  for (const f of ["app.js", "style.css"]) assert.equal((await fetch(`${url}/dashboard/${f}`)).status, 200);
  const tables = (k) => fetch(`${url}/dashboard/tables`, { headers: k ? { apikey: k } : {} });
  assert.equal((await tables()).status, 401);
  assert.equal((await tables(key)).status, 403);
  const list = await (await tables(serviceKey)).json();
  assert.ok(list.some((t) => t.name === "todos" && t.columns.some((c) => c.name === "id" && c.key)));
  assert.ok(list.every((t) => !t.name.startsWith("_")));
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
