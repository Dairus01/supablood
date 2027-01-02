// The Supablood dashboard. It uses the same HTTP APIs as supabase-js, with the service_role key,
// which stays in this browser tab. Text from the database only ever goes in as text, not HTML.
"use strict";

const app = document.getElementById("app");
const PAGE = 50;
let key = sessionStorage.getItem("supablood-key") || "";
let tables = [];

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== "list") el[k] = v;
    else if (v !== undefined && v !== null) el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

async function call(path, { method = "GET", body, headers = {}, raw = false } = {}) {
  const json = body !== undefined && !(body instanceof Blob);
  const r = await fetch(path, {
    method,
    headers: { apikey: key, ...(json ? { "Content-Type": "application/json" } : {}), ...headers },
    body: json ? JSON.stringify(body) : body,
  });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw Object.assign(new Error(e.message || e.msg || `The server answered ${r.status}`), { status: r.status });
  }
  return raw ? r : r.json().catch(() => null);
}

const q = encodeURIComponent;
const path = (name) => name.split("/").map(q).join("/");

// ---- Small parts -------------------------------------------------------------------------

function ask(title, fields, yes, run, danger) {
  return new Promise((done) => {
    const error = h("p", { className: "error", role: "alert" });
    const go = h("button", { className: danger ? "danger" : "main" }, yes);
    const box = h("dialog", { onclose: () => { box.remove(); done(); } },
      h("form", {
        onsubmit: async (e) => {
          e.preventDefault();
          go.disabled = true;
          error.textContent = "";
          try { await run(); box.close(); } catch (err) { error.textContent = err.message; }
          go.disabled = false;
        },
      },
      h("h2", {}, title), fields, error,
      h("div", { className: "end" }, h("button", { type: "button", onclick: () => box.close() }, "Cancel"), go)));
    document.body.append(box);
    box.showModal();
  });
}

let ids = 0;
function field(label, input, extra) {
  input.id = `f${++ids}`;
  return h("div", { className: "field" }, h("span", {}, h("label", { htmlFor: input.id }, label), extra), input);
}

function grid(heads, rows, empty) {
  if (!rows.length) return h("div", { className: "scroll" }, h("div", { className: "empty" }, empty));
  return h("div", { className: "scroll" }, h("table", {},
    h("thead", {}, h("tr", {}, heads.map((x) => h("th", { scope: "col" }, x)))),
    h("tbody", {}, rows.map((r) => h("tr", {}, r)))));
}

function cell(v) {
  if (v === null || v === undefined) return h("td", {}, h("span", { className: "null" }, "null"));
  const text = typeof v === "object" ? JSON.stringify(v) : String(v);
  return h("td", { title: text.slice(0, 2000) }, text.slice(0, 300));
}

const when = (s) => h("td", {}, s ? new Date(s).toLocaleString() : "");
const size = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);

function pager(page, more, go) {
  return h("div", { className: "bar" },
    h("button", { disabled: page === 0, onclick: () => go(page - 1) }, "Previous"),
    h("span", { className: "soft" }, `Page ${page + 1}`),
    h("button", { disabled: !more, onclick: () => go(page + 1) }, "Next"));
}

// ---- Frame -------------------------------------------------------------------------------

function login(message) {
  const input = h("input", { type: "password", autocomplete: "off", required: true, autofocus: true });
  const error = h("p", { className: "error", role: "alert" }, message || "");
  app.replaceChildren(h("form", {
    className: "login",
    onsubmit: async (e) => {
      e.preventDefault();
      key = input.value.trim();
      try { await start(); } catch (err) { error.textContent = err.status === 401 || err.status === 403 ? "That is not this server's service_role key." : err.message; }
    },
  },
  h("h1", {}, "Supablood"),
  h("p", { className: "soft" }, "Paste the service_role key that Supablood prints when it starts. It opens every table, so use it only on your own computer."),
  field("service_role key", input), error, h("button", { className: "main" }, "Open dashboard")));
  input.focus();
}

async function start() {
  tables = await call("/dashboard/tables");
  sessionStorage.setItem("supablood-key", key);
  route();
}

function logout() {
  sessionStorage.removeItem("supablood-key");
  key = "";
  login();
}

let turn = 0;
/** Shows a page in the frame. A slow page that is no longer wanted is dropped. */
async function show(build) {
  const mine = ++turn;
  const at = location.hash;
  const link = (hash, text) => h("button", { "aria-current": at === hash ? "page" : null, onclick: () => { if (location.hash === hash) route(); else location.hash = hash; } }, text);
  const main = h("main", {}, h("p", { className: "soft" }, "Loading"));
  app.replaceChildren(h("div", { className: "shell" },
    h("nav", {}, h("strong", {}, "Supablood"),
      link("#users", "Users"), link("#files", "Files"),
      h("span", { className: "soft" }, "Tables"),
      tables.map((t) => link(`#table/${q(t.name)}`, t.name)),
      h("button", { className: "out", onclick: logout }, "Log out")), main));
  try {
    const parts = await build();
    if (mine === turn) main.replaceChildren(...parts);
  } catch (err) {
    if (mine !== turn) return;
    if (err.status === 401) return login("The key no longer works. Paste it again.");
    main.replaceChildren(h("p", { className: "error" }, err.message), h("button", { onclick: route }, "Try again"));
  }
}

function route() {
  const [kind, name] = location.hash.slice(1).split("/");
  if (kind === "users") return users(0);
  if (kind === "files") return files(name ? decodeURIComponent(name) : "", "", 0);
  const t = tables.find((x) => x.name === decodeURIComponent(name || "")) || tables[0];
  if (!t) return show(async () => [h("h1", {}, "No tables yet"), h("p", { className: "soft" }, "Write CREATE TABLE statements in schema.sql next to supablood, then start it again.")]);
  if (kind !== "table") { location.replace(`#table/${q(t.name)}`); return; }
  rows(t, { page: 0 });
}

// ---- Tables ------------------------------------------------------------------------------

function rows(t, view) {
  const keys = t.columns.filter((c) => c.key).map((c) => c.name);
  const order = view.sort ? `${view.sort}.${view.down ? "desc" : "asc"}` : keys.map((k) => `${k}.asc`).join(",");
  const again = (change) => rows(t, { ...view, ...change });
  const one = (row) => keys.map((k) => `${q(k)}=eq.${q(row[k])}`).join("&");
  return show(async () => {
    let url = `/rest/v1/${q(t.name)}?select=*&limit=${PAGE}&offset=${view.page * PAGE}`;
    if (order) url += `&order=${order}`;
    if (view.op) url += `&${q(view.col)}=${view.op === "like" ? `ilike.${q(`*${view.value}*`)}` : `${view.op}.${q(view.value)}`}`;
    const r = await call(url, { raw: true, headers: { Prefer: "count=exact" } });
    const list = await r.json();
    const total = Number((r.headers.get("content-range") || "").split("/")[1] || list.length);
    const edit = async (row) => {
      await editRow(t, row, row && one(row));
      again({});
    };
    const remove = async (row) => {
      await ask("Delete this row?", h("p", {}, `${t.name}: ${keys.map((k) => `${k} ${row[k]}`).join(", ")}. This cannot be undone.`), "Delete row",
        () => call(`/rest/v1/${q(t.name)}?${one(row)}`, { method: "DELETE" }), true);
      again({});
    };
    const col = h("select", { "aria-label": "Column" }, t.columns.map((c) => h("option", { selected: c.name === view.col }, c.name)));
    const op = h("select", { "aria-label": "Comparison" }, [["eq", "is"], ["like", "contains"], ["gt", "above"], ["lt", "below"]].map(([v, s]) => h("option", { value: v, selected: v === view.op }, s)));
    const value = h("input", { "aria-label": "Value", placeholder: "Value", value: view.value || "" });
    return [
      h("div", { className: "bar" }, h("h1", {}, t.name), h("span", { className: "soft" }, `${total} ${total === 1 ? "row" : "rows"}`), h("span", { className: "gap" }),
        h("button", { onclick: () => again({}) }, "Refresh"), h("button", { className: "main", onclick: () => edit(null) }, "Add row")),
      h("div", { className: "bar" }, h("form", { onsubmit: (e) => { e.preventDefault(); again({ page: 0, col: col.value, op: op.value, value: value.value }); } },
        col, op, value, h("button", {}, "Filter"), view.op && h("button", { type: "button", onclick: () => again({ page: 0, op: "" }) }, "Clear"))),
      grid([...t.columns.map((c) => h("button", { title: c.type || "no type", onclick: () => again({ page: 0, sort: c.name, down: view.sort === c.name && !view.down }) }, c.name + (view.sort === c.name ? (view.down ? " ↓" : " ↑") : ""))), ""],
        list.map((row) => [...t.columns.map((c) => cell(row[c.name])), h("td", { className: "act" }, keys.length > 0 && [
          h("button", { onclick: () => edit(row) }, "Edit"), h("button", { className: "danger", onclick: () => remove(row) }, "Delete")])]),
        view.op ? "No rows match this filter." : "This table has no rows yet."),
      pager(view.page, (view.page + 1) * PAGE < total, (page) => again({ page })),
    ];
  });
}

function editRow(t, row, where) {
  const inputs = t.columns.map((c) => {
    const type = (c.type || "").toLowerCase();
    const old = row ? row[c.name] : undefined;
    const text = old === null || old === undefined ? "" : typeof old === "object" ? JSON.stringify(old, null, 2) : String(old);
    const input = type.startsWith("bool")
      ? h("select", {}, ["", "true", "false"].map((v) => h("option", { value: v, selected: v === text }, v || "not set")))
      : h("textarea", { rows: Math.min(8, text.split("\n").length), value: text, placeholder: row ? "null" : "default" });
    let touched = false;
    input.addEventListener("input", () => { touched = true; });
    const clear = row && h("button", { type: "button", onclick: () => { input.value = ""; touched = "null"; } }, "Set null");
    return {
      c,
      view: field(c.name, input, h("span", { className: "soft" }, c.type || "", c.key ? " key " : " ", clear)),
      read(out) {
        if (!touched || (!row && input.value === "")) return;
        if (touched === "null") out[c.name] = null;
        else if (type.startsWith("bool")) out[c.name] = input.value === "" ? null : input.value === "true";
        else if (type.startsWith("json")) {
          try { out[c.name] = JSON.parse(input.value); } catch { throw new Error(`${c.name} is not valid JSON`); }
        } else out[c.name] = input.value;
      },
    };
  });
  return ask(row ? `Edit row in ${t.name}` : `Add row to ${t.name}`, inputs.map((i) => i.view), "Save row", async () => {
    const body = {};
    for (const i of inputs) i.read(body);
    if (row && !Object.keys(body).length) return;
    await call(`/rest/v1/${q(t.name)}${row ? `?${where}` : ""}`, { method: row ? "PATCH" : "POST", body });
  });
}

// ---- Users -------------------------------------------------------------------------------

function users(page) {
  return show(async () => {
    const r = await call(`/auth/v1/admin/users?page=${page + 1}&per_page=${PAGE}`, { raw: true });
    const total = Number(r.headers.get("x-total-count"));
    const list = (await r.json()).users;
    const again = () => users(page);
    const add = async () => {
      const email = h("input", { type: "email", required: true });
      const password = h("input", { type: "password", required: true, minLength: 6, autocomplete: "new-password" });
      await ask("Add user", [field("Email", email), field("Password", password)], "Add user",
        () => call("/auth/v1/admin/users", { method: "POST", body: { email: email.value, password: password.value } }));
      again();
    };
    const change = async (u) => {
      const email = h("input", { type: "email", required: true, value: u.email });
      const password = h("input", { type: "password", minLength: 6, autocomplete: "new-password", placeholder: "Leave empty to keep it" });
      await ask("Edit user", [field("Email", email), field("New password", password)], "Save user",
        () => call(`/auth/v1/admin/users/${q(u.id)}`, { method: "PUT", body: { email: email.value, ...(password.value ? { password: password.value } : {}) } }));
      again();
    };
    const remove = async (u) => {
      await ask("Delete this user?", h("p", {}, `${u.email} will no longer be able to log in. Their rows and files stay. This cannot be undone.`), "Delete user",
        () => call(`/auth/v1/admin/users/${q(u.id)}`, { method: "DELETE" }), true);
      again();
    };
    return [
      h("div", { className: "bar" }, h("h1", {}, "Users"), h("span", { className: "soft" }, `${total} in total`), h("span", { className: "gap" }), h("button", { className: "main", onclick: add }, "Add user")),
      grid(["Email", "User id", "Created", "Metadata", ""], list.map((u) => [cell(u.email), cell(u.id), when(u.created_at), cell(u.user_metadata), h("td", { className: "act" },
        h("button", { onclick: () => change(u) }, "Edit"), h("button", { className: "danger", onclick: () => remove(u) }, "Delete"))]), "Nobody has signed up yet."),
      pager(page, (page + 1) * PAGE < total, users),
    ];
  });
}

// ---- Files -------------------------------------------------------------------------------

function files(bucket, folder, page) {
  return show(async () => {
    const buckets = await call("/storage/v1/bucket");
    const add = async () => {
      const name = h("input", { required: true, pattern: "[A-Za-z0-9._\\-]{1,63}", title: "Letters, digits, dots, dashes and underscores" });
      const open = h("input", { type: "checkbox" });
      await ask("Add bucket", [field("Name", name), h("label", {}, open, " Anyone with the link can read its files")], "Add bucket",
        () => call("/storage/v1/bucket", { method: "POST", body: { id: name.value, name: name.value, public: open.checked } }));
      files(bucket, folder, page);
    };
    if (!bucket) {
      const remove = async (b) => {
        await ask("Delete this bucket?", h("p", {}, `${b.name} must be empty first. This cannot be undone.`), "Delete bucket", () => call(`/storage/v1/bucket/${q(b.id)}`, { method: "DELETE" }), true);
        files("", "", 0);
      };
      return [h("div", { className: "bar" }, h("h1", {}, "Files"), h("span", { className: "gap" }), h("button", { className: "main", onclick: add }, "Add bucket")),
        grid(["Bucket", "Who can read", "Created", ""], buckets.map((b) => [
          h("td", {}, h("button", { onclick: () => { location.hash = `#files/${q(b.id)}`; } }, b.name)), cell(b.public ? "Anyone with the link" : "By the rules"), when(b.created_at),
          h("td", { className: "act" }, h("button", { className: "danger", onclick: () => remove(b) }, "Delete"))]), "No buckets yet. Add one to store files.")];
    }
    const list = await call(`/storage/v1/object/list/${q(bucket)}`, { method: "POST", body: { prefix: folder, limit: PAGE + 1, offset: page * PAGE } });
    const go = (f, p = 0) => files(bucket, f, p);
    const full = (name) => (folder ? `${folder}/${name}` : name);
    const download = async (name) => {
      const s = await call(`/storage/v1/object/sign/${q(bucket)}/${path(full(name))}`, { method: "POST", body: { expiresIn: 60 } });
      const token = s.signedURL.slice(s.signedURL.lastIndexOf("?token="));
      h("a", { href: `/storage/v1/object/sign/${q(bucket)}/${path(full(name))}${token}&download=${q(name)}` }).click();
    };
    const remove = async (name) => {
      await ask("Delete this file?", h("p", {}, `${full(name)} will be gone for good.`), "Delete file", () => call(`/storage/v1/object/${q(bucket)}`, { method: "DELETE", body: { prefixes: [full(name)] } }), true);
      go(folder, page);
    };
    const note = h("p", { className: "error", role: "alert" });
    const pick = h("input", { type: "file", multiple: true, hidden: true, onchange: async () => {
      try {
        for (const f of pick.files) {
          note.textContent = "";
          await call(`/storage/v1/object/${q(bucket)}/${path(full(f.name))}`, { method: "POST", body: f, headers: { "Content-Type": f.type || "application/octet-stream" } });
        }
        go(folder, page);
      } catch (err) { note.textContent = `Upload stopped: ${err.message}`; }
    } });
    const steps = folder ? folder.split("/") : [];
    return [
      h("div", { className: "bar" }, h("button", { onclick: () => { location.hash = "#files"; } }, "All buckets"), h("h1", {}, h("button", { onclick: () => go("") }, bucket)),
        steps.map((s, i) => h("button", { onclick: () => go(steps.slice(0, i + 1).join("/")) }, s)), h("span", { className: "gap" }), pick, h("button", { className: "main", onclick: () => pick.click() }, "Upload files")),
      note,
      grid(["Name", "Size", "Type", "Changed", ""], list.slice(0, PAGE).map((f) => f.id === null
        ? [h("td", {}, h("button", { onclick: () => go(full(f.name)) }, `${f.name}/`)), cell(""), cell("Folder"), cell(""), h("td", {})]
        : [cell(f.name), cell(size(f.metadata.size)), cell(f.metadata.mimetype), when(f.updated_at), h("td", { className: "act" },
          h("button", { onclick: () => download(f.name).catch((err) => { note.textContent = err.message; }) }, "Download"), h("button", { className: "danger", onclick: () => remove(f.name) }, "Delete"))]), "Nothing here yet."),
      pager(page, list.length > PAGE, (p) => go(folder, p)),
    ];
  });
}

addEventListener("hashchange", () => { if (key && tables) route(); });
if (key) start().catch(() => login()); else login();
