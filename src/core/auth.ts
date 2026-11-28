import crypto from "node:crypto";
import { cookies } from "next/headers";
import { prisma, ensureSqliteWal } from "./db";
import { verifyPinHash } from "./crypto";
import { USER_ROLES, type UserRole } from "./constants";

export const SESSION_COOKIE_NAME = "grosirflow_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export interface SessionUser {
  id: number;
  name: string;
  role: UserRole;
}

interface SessionPayload {
  uid: number;
  role: UserRole;
  name: string;
  exp: number;
}

function getSecret(): string {
  return (
    process.env.APP_SESSION_SECRET ||
    "grosirflow-portfolio-demo-session-secret-2026"
  );
}

export function createSessionToken(user: SessionUser): string {
  const payload: SessionPayload = {
    uid: user.id,
    role: user.role,
    name: user.name,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function parseSessionToken(token: string): SessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  await ensureSqliteWal();
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const payload = parseSessionToken(token);
  if (!payload) return null;

  const user = await prisma.user.findUnique({
    where: { id: payload.uid },
    select: { id: true, name: true, role: true, isActive: true },
  });

  if (!user || !user.isActive) return null;

  return {
    id: user.id,
    name: user.name,
    role: user.role === USER_ROLES.OWNER ? USER_ROLES.OWNER : USER_ROLES.CASHIER,
  };
}

export async function verifyUserLogin(
  userId: number,
  pin: string
): Promise<SessionUser | null> {
  await ensureSqliteWal();
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.isActive) return null;
  if (!verifyPinHash(pin, user.pinHash)) return null;

  return {
    id: user.id,
    name: user.name,
    role: user.role === USER_ROLES.OWNER ? USER_ROLES.OWNER : USER_ROLES.CASHIER,
  };
}

export async function verifyOwnerOverridePin(
  pin: string
): Promise<SessionUser | null> {
  await ensureSqliteWal();
  const owners = await prisma.user.findMany({
    where: { role: USER_ROLES.OWNER, isActive: true },
  });

  for (const owner of owners) {
    if (verifyPinHash(pin, owner.pinHash)) {
      return {
        id: owner.id,
        name: owner.name,
        role: USER_ROLES.OWNER,
      };
    }
  }
  return null;
}
