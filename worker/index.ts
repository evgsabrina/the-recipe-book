import type { D1Database } from "@cloudflare/workers-types";
import { builtinIds, coverLimits, photoLimits, type ImageLimits } from "../shared/catalog";
import { createSession, isAdmin, matchesPassword, sessionCookie } from "./auth";
import { isManagedImage } from "./images";

interface Env {
  DB: D1Database;
  ADMIN_PASSWORD?: string;
  AUTH_SECRET?: string;
}

class RequestError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const json = (data: unknown, status = 200, headers?: HeadersInit) => {
  const result = new Headers(headers);
  result.set("Cache-Control", "no-store");
  result.set("X-Content-Type-Options", "nosniff");
  return Response.json(data, { status, headers: result });
};

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

async function readBody(request: Request, limit: number) {
  if (
    !request.headers
      .get("Content-Type")
      ?.split(";")[0]
      .trim()
      .match(/^application\/json$/i)
  ) {
    throw new RequestError(415, "Envie os dados em JSON.");
  }
  const tooLarge = () => new RequestError(413, "Os dados enviados excedem o limite permitido.");
  if (Number(request.headers.get("Content-Length")) > limit) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400, "Os dados enviados estão inválidos.");
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw tooLarge();
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    return object(JSON.parse(text + decoder.decode()));
  } catch {
    throw new RequestError(400, "Os dados enviados estão inválidos.");
  }
}

function validateImage(value: unknown, previous?: unknown, limits: ImageLimits = photoLimits) {
  if (value === previous || value === "" || value === undefined) return;
  if (!isManagedImage(value, limits))
    throw new RequestError(
      400,
      `A imagem deve ser JPEG, com até ${limits.side} px e ${limits.bytes / 1024} KB.`,
    );
}

async function requireAdmin(request: Request, env: Env) {
  if (!(await isAdmin(request, env.AUTH_SECRET))) {
    throw new RequestError(401, "Sessão administrativa inválida ou expirada. Entre novamente.");
  }
}

function parseStored<T>(value: string): T | undefined {
  try {
    return JSON.parse(value) as T;
  } catch {
    return undefined;
  }
}

async function readCovers(db: D1Database) {
  const value = await db
    .prepare("SELECT value FROM site_settings WHERE key = ?1")
    .bind("covers")
    .first<string>("value");
  return { covers: object(value ? parseStored(value) : undefined), configured: !!value };
}

const unsupported = (allow: string) =>
  json({ error: "Método não permitido." }, 405, { Allow: allow });

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const { method } = request;
  const path = url.pathname;
  const origin = request.headers.get("Origin");
  if (
    !["GET", "HEAD", "OPTIONS"].includes(method) &&
    ((origin && origin !== url.origin) || request.headers.get("Sec-Fetch-Site") === "cross-site")
  ) {
    return json({ error: "Origem da solicitação não permitida." }, 403);
  }

  if (path === "/api/login") {
    if (method !== "POST") return unsupported("POST");
    if (!env.ADMIN_PASSWORD || !env.AUTH_SECRET)
      return json({ error: "A senha administrativa não está configurada no Cloudflare." }, 503);
    const { password } = await readBody(request, 4096);
    if (
      typeof password !== "string" ||
      !(await matchesPassword(password, env.ADMIN_PASSWORD, env.AUTH_SECRET))
    ) {
      return json({ error: "Senha incorreta." }, 401);
    }
    return json({ ok: true }, 200, {
      "Set-Cookie": sessionCookie(await createSession(env.AUTH_SECRET)),
    });
  }
  if (path === "/api/logout") {
    return method === "POST"
      ? json({ ok: true }, 200, { "Set-Cookie": sessionCookie() })
      : unsupported("POST");
  }
  if (path === "/api/session") {
    return method === "GET"
      ? json({ admin: await isAdmin(request, env.AUTH_SECRET) })
      : unsupported("GET");
  }
  if (path === "/api/recipes") {
    if (method === "GET") {
      const { results } = await env.DB.prepare(
        "SELECT payload FROM recipes ORDER BY created_at DESC",
      ).all<{ payload: string }>();
      return json(results.map(({ payload }) => parseStored(payload)).filter(Boolean));
    }
    if (method !== "POST") return unsupported("GET, POST");
    await requireAdmin(request, env);
    const recipe = await readBody(request, 1_500_000);
    if (typeof recipe.name !== "string" || !recipe.name.trim())
      throw new RequestError(400, "Informe o nome da receita.");
    const id = typeof recipe.id === "string" && recipe.id ? recipe.id : crypto.randomUUID();
    const priorPayload = await env.DB.prepare("SELECT payload FROM recipes WHERE id = ?1")
      .bind(id)
      .first<string>("payload");
    const previous = object(priorPayload ? parseStored(priorPayload) : undefined);
    validateImage(recipe.image, previous.image);
    for (const field of ["gal1", "gal2"])
      validateImage(object(recipe.media)[field], object(previous.media)[field]);
    recipe.id = id;
    recipe.name = recipe.name.trim();
    delete recipe.__deleted;
    await env.DB.prepare(
      "INSERT INTO recipes (id,name,payload,created_at) VALUES (?1,?2,?3,datetime('now')) ON CONFLICT(id) DO UPDATE SET name=excluded.name,payload=excluded.payload",
    )
      .bind(id, recipe.name, JSON.stringify(recipe))
      .run();
    return json(recipe);
  }
  const recipePath = /^\/api\/recipes\/([^/]+)$/.exec(path);
  if (recipePath) {
    if (method !== "DELETE") return unsupported("DELETE");
    await requireAdmin(request, env);
    let id: string;
    try {
      id = decodeURIComponent(recipePath[1]);
    } catch {
      throw new RequestError(400, "Receita não identificada.");
    }
    if (builtinIds.has(id)) {
      await env.DB.prepare(
        "INSERT INTO recipes (id,name,payload,created_at) VALUES (?1,'',?2,datetime('now')) ON CONFLICT(id) DO UPDATE SET name='',payload=excluded.payload",
      )
        .bind(id, JSON.stringify({ id, __deleted: true }))
        .run();
    } else {
      await env.DB.prepare("DELETE FROM recipes WHERE id=?1").bind(id).run();
    }
    return json({ ok: true });
  }
  if (path === "/api/settings") {
    if (method === "GET") return json(await readCovers(env.DB));
    if (method !== "PUT") return unsupported("GET, PUT");
    await requireAdmin(request, env);
    const { covers } = await readBody(request, 1_850_000);
    if (!covers || typeof covers !== "object" || Array.isArray(covers))
      throw new RequestError(400, "Os dados das capas estão inválidos.");
    const current = (await readCovers(env.DB)).covers;
    const next = object(covers);
    validateImage(next.hero, current.hero);
    for (const [name, image] of Object.entries(object(next.cats))) {
      if (typeof name !== "string" || name.length > 60)
        throw new RequestError(400, "O nome da categoria está inválido.");
      validateImage(image, object(current.cats)[name], coverLimits);
    }
    if (next.featured !== undefined && (typeof next.featured !== "string" || next.featured.length > 200))
      throw new RequestError(400, "A receita em destaque está inválida.");
    await env.DB.prepare(
      "INSERT INTO site_settings (key,value,updated_at) VALUES (?1,?2,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at",
    )
      .bind("covers", JSON.stringify(next))
      .run();
    return json({ success: true });
  }
  return json({ error: "Rota não encontrada." }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await route(request, env);
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message }, error.status);
      console.error("Falha na operação do Worker:", error instanceof Error ? error.name : "Erro");
      return json(
        {
          error:
            "Não foi possível concluir a operação. Confira a configuração do D1 e tente novamente.",
        },
        500,
      );
    }
  },
};
