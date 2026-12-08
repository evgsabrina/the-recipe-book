import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { after, before, test } from "node:test";
import { createTestHarness } from "wrangler";

const password = randomBytes(24).toString("hex");
const secret = randomBytes(32).toString("hex");
let worker;
let jpeg;

before(async () => {
  const deployFile = ".wrangler/deploy/config.json";
  const { configPath } = JSON.parse(await readFile(deployFile, "utf8"));
  worker = createTestHarness({
    workers: [
      {
        configPath: resolve(dirname(deployFile), configPath),
        secrets: { ADMIN_PASSWORD: password, AUTH_SECRET: secret },
      },
    ],
  });
  await worker.listen();
  await worker.getWorker().applyD1Migrations("DB");
  jpeg = `data:image/jpeg;base64,${(await readFile("public/hero-pasta.jpg")).toString("base64")}`;
});

after(async () => worker?.close());

function request(path, { method = "GET", body, cookie, headers = {} } = {}) {
  return worker.fetch(`https://recipe.test${path}`, {
    method,
    headers: {
      ...headers,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test("rotas públicas, navegação direta e assets da PWA", async () => {
  const recipes = await request("/api/recipes");
  assert.equal(recipes.status, 200);
  assert.equal(recipes.headers.get("cache-control"), "no-store");
  assert.deepEqual(await recipes.json(), []);
  assert.deepEqual(await (await request("/api/settings")).json(), {
    covers: {},
    configured: false,
  });
  assert.equal((await request("/api/desconhecida")).status, 404);
  assert.equal((await request("/api")).status, 404);
  assert.equal((await request("/api/login")).headers.get("allow"), "POST");

  for (const path of [
    "/",
    "/receitas",
    "/receitas/espaguete-alho-oleo",
    "/categorias",
    "/favoritos",
    "/admin",
  ]) {
    const page = await request(path, {
      headers: { "Sec-Fetch-Mode": "navigate", Accept: "text/html" },
    });
    assert.equal(page.status, 200, path);
    assert.match(await page.text(), /The Recipe Book/);
  }
  const manifest = await (await request("/manifest.webmanifest")).json();
  assert.equal(manifest.name, "The Recipe Book");
  assert.equal(manifest.display, "standalone");
  for (const { src, sizes } of [
    ...manifest.icons,
    { src: "/icons/apple-touch-icon.png", sizes: "180x180" },
  ]) {
    const response = await request(src);
    assert.equal(response.status, 200);
    const png = Buffer.from(await response.arrayBuffer());
    assert.equal(png.toString("ascii", 1, 4), "PNG");
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes);
  }
  assert.equal((await request("/sw.js")).status, 200);
  assert.match(await (await request("/offline.html")).text(), /sem conexão/);
  const index = await (await request("/")).text();
  const clientScript = index.match(/<script[^>]+src="(\/assets\/[^"]+)"/)?.[1];
  assert.ok(clientScript);
  assert.ok(
    (await (await request(clientScript)).text()).includes("/sw.js"),
    "o bundle registra o service worker",
  );
});

test("sessão existente, permissões e escrita em D1", async () => {
  assert.deepEqual(await (await request("/api/session")).json(), { admin: false });
  for (const [method, path] of [
    ["POST", "/api/recipes"],
    ["DELETE", "/api/recipes/espaguete-alho-oleo"],
    ["PUT", "/api/settings"],
  ]) {
    assert.equal((await request(path, { method, body: {} })).status, 401);
  }
  assert.equal(
    (await request("/api/login", { method: "POST", body: { password: "incorreta" } })).status,
    401,
  );
  const login = await request("/api/login", { method: "POST", body: { password } });
  assert.equal(login.status, 200);
  const session = login.headers.get("set-cookie");
  assert.match(session, /^recipe_admin=\d+\.[\w-]+;/);
  assert.match(session, /HttpOnly; Secure; SameSite=Strict/);
  assert.equal(login.headers.get("cache-control"), "no-store");
  const cookie = session.split(";")[0];
  assert.deepEqual(await (await request("/api/session", { cookie })).json(), { admin: true });
  const expiry = String(Date.now() + 60_000);
  const oldSignature = createHmac("sha256", secret).update(expiry).digest("base64url");
  assert.deepEqual(
    await (
      await request("/api/session", {
        cookie: `recipe_admin=${expiry}.${oldSignature}`,
      })
    ).json(),
    { admin: true },
  );
  assert.deepEqual(await (await request("/api/session", { cookie: `${cookie}a` })).json(), {
    admin: false,
  });

  const [original] = JSON.parse(await readFile("shared/original-recipes.json", "utf8"));
  const record = {
    ...original,
    id: randomBytes(8).toString("hex"),
    image: jpeg,
    inspiration: { url: "https://example.org/receita" },
  };
  assert.equal(
    (
      await request("/api/recipes", {
        method: "POST",
        body: record,
        cookie,
        headers: { Origin: "https://outro.test" },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request("/api/recipes", {
        method: "POST",
        body: { ...record, image: "data:image/png;base64,AAAA" },
        cookie,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request("/api/recipes", {
        method: "POST",
        body: { ...record, media: { gal1: "https://example.org/sem-compressao.jpg" } },
        cookie,
      })
    ).status,
    400,
  );
  const saved = await request("/api/recipes", { method: "POST", body: record, cookie });
  assert.equal(saved.status, 200, await saved.clone().text());
  const changed = { ...record, description: "Edição de teste" };
  assert.equal(
    (await request("/api/recipes", { method: "POST", body: changed, cookie })).status,
    200,
  );
  assert.deepEqual(await (await request("/api/recipes")).json(), [changed]);
  assert.equal(
    (
      await request("/api/settings", {
        method: "PUT",
        body: { covers: { hero: "data:image/jpeg;base64,AAAA" } },
        cookie,
      })
    ).status,
    400,
  );
  const covers = { hero: jpeg, cats: { Massas: jpeg } };
  assert.equal(
    (await request("/api/settings", { method: "PUT", body: { covers }, cookie })).status,
    200,
  );
  assert.deepEqual(await (await request("/api/settings")).json(), { covers, configured: true });
  assert.equal(
    (await request(`/api/recipes/${record.id}`, { method: "DELETE", cookie })).status,
    200,
  );
  assert.deepEqual(await (await request("/api/recipes")).json(), []);
  assert.equal(
    (await request(`/api/recipes/${original.id}`, { method: "DELETE", cookie })).status,
    200,
  );
  assert.deepEqual(await (await request("/api/recipes")).json(), [
    { id: original.id, __deleted: true },
  ]);

  const logout = await request("/api/logout", { method: "POST", cookie });
  assert.match(logout.headers.get("set-cookie"), /^recipe_admin=;.*Max-Age=0/);
});
