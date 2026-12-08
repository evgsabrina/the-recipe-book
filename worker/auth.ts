const encoder = new TextEncoder();
const cookieName = "recipe_admin";
const maxAge = 604800;

function base64Url(bytes: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function keyFor(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function createSession(secret: string) {
  const expiry = String(Date.now() + maxAge * 1000);
  const signature = await crypto.subtle.sign("HMAC", await keyFor(secret), encoder.encode(expiry));
  return `${expiry}.${base64Url(signature)}`;
}

export async function isAdmin(request: Request, secret?: string) {
  const token = request.headers
    .get("Cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1);
  if (!token || !secret) return false;
  const [expiry, signature, extra] = token.split(".");
  if (
    extra !== undefined ||
    !/^\d{13}$/.test(expiry) ||
    Number(expiry) <= Date.now() ||
    !signature ||
    !/^[\w-]{43}$/.test(signature)
  )
    return false;
  const bytes = Uint8Array.from(atob(signature.replace(/-/g, "+").replace(/_/g, "/") + "="), (c) =>
    c.charCodeAt(0),
  );
  return crypto.subtle.verify("HMAC", await keyFor(secret), bytes, encoder.encode(expiry));
}

export function sessionCookie(value = "") {
  return `${cookieName}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${value ? maxAge : 0}`;
}

export async function matchesPassword(input: string, password: string, secret: string) {
  const key = await keyFor(secret);
  const expected = await crypto.subtle.sign("HMAC", key, encoder.encode(password));
  return crypto.subtle.verify("HMAC", key, expected, encoder.encode(input));
}
