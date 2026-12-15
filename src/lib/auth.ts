import { eq } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { adminUsers } from "@/db/schema";
import { getEnv } from "./env";

const COOKIE = "admin_session";
const ITER = 100_000; // Workers caps PBKDF2 at 100k iterations

const b64 = (buf: ArrayBuffer | Uint8Array) => Buffer.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf)).toString("base64");

async function derive(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, key, 256);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITER}$${b64(salt)}$${b64(await derive(password, salt, ITER))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, iter, saltB64, hashB64] = stored.split("$");
  if (alg !== "pbkdf2") return false;
  const actual = new Uint8Array(await derive(password, new Uint8Array(Buffer.from(saltB64, "base64")), Number(iter)));
  const expected = new Uint8Array(Buffer.from(hashB64, "base64"));
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

function secret() {
  const s = getEnv().AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be set (>= 32 chars)");
  return new TextEncoder().encode(s);
}

export async function createSession(userId: string) {
  const jwt = await new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(secret());
  (await cookies()).set(COOKIE, jwt, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

export async function getAdmin() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const [user] = await getDb().select().from(adminUsers).where(eq(adminUsers.id, String(payload.sub))).limit(1);
    return user && user.active ? user : null;
  } catch {
    return null;
  }
}

export async function requireSuperadmin() {
  const user = await requireAdmin();
  if (user.role !== "superadmin") redirect("/admin");
  return user;
}

/** Use in every admin page AND server action. */
export async function requireAdmin() {
  const user = await getAdmin();
  if (!user) redirect("/admin/login");
  return user;
}

// ---------- 2FA login step ----------

const PENDING_COOKIE = "admin_2fa_pending";
const PENDING_MINUTES = 5;

/** After a correct password for an account with 2FA: remember who is logging in for 5 minutes. */
export async function createPending2fa(userId: string) {
  const jwt = await new SignJWT({ sub: userId, purpose: "2fa" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${PENDING_MINUTES}m`)
    .sign(secret());
  (await cookies()).set(PENDING_COOKIE, jwt, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/admin",
    maxAge: 60 * PENDING_MINUTES,
  });
}

/** The user id waiting for its 2FA code, or null when there is none or it expired. */
export async function readPending2fa(): Promise<string | null> {
  const token = (await cookies()).get(PENDING_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload.purpose === "2fa" && payload.sub ? String(payload.sub) : null;
  } catch {
    return null;
  }
}

export async function clearPending2fa() {
  (await cookies()).delete({ name: PENDING_COOKIE, path: "/admin" });
}
