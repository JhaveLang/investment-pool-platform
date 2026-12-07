import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

type Investor = { userId: string; passwordHash: string };

function serverKey(key: string) {
  if (!/^[a-f0-9]{64}$/i.test(key)) throw new Error("Invalid starter password encryption key");
  return Buffer.from(key, "hex");
}

function identity({ userId, passwordHash }: Investor) {
  return Buffer.from(JSON.stringify(["starter-v1", userId, passwordHash]));
}

export function sealStarter(investor: Investor, password: string, key: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", serverKey(key), iv);
  cipher.setAAD(identity(investor));
  const data = Buffer.concat([cipher.update(password, "utf8"), cipher.final()]);
  return Buffer.concat([iv, data, cipher.getAuthTag()]).toString("base64url");
}

export function openStarter(investor: Investor, token: string, key: string): string | null {
  try {
    const bytes = Buffer.from(token, "base64url");
    if (bytes.length <= 28 || bytes.toString("base64url") !== token) return null;
    const cipher = createDecipheriv("aes-256-gcm", serverKey(key), bytes.subarray(0, 12));
    cipher.setAAD(identity(investor));
    cipher.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

type StarterKeys = { original?: string; current?: string };
export function starterKeys(): StarterKeys {
  return { original: process.env.INVESTOR_STARTER_KEY, current: process.env.INVESTOR_STARTER_KEY_V2 };
}

/** Older unprefixed records keep their original key. Never try another key after a failure. */
export function issueStarter(investor: Investor, password: string, keys = starterKeys()) {
  if (keys.current) return "v2." + sealStarter(investor, password, keys.current);
  return keys.original ? sealStarter(investor, password, keys.original) : null;
}

export function readStarter(investor: Investor, value: string, keys = starterKeys()) {
  if (value.startsWith("v2.")) return keys.current ? openStarter(investor, value.slice(3), keys.current) : null;
  return keys.original ? openStarter(investor, value, keys.original) : null;
}
