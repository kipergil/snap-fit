import { createHash } from "node:crypto";
import type { Request } from "express";
import { config } from "../config.js";

export interface GuestKeys {
  device: string | null;
  ip: string | null;
}

const hash = (value: string) =>
  createHash("sha256").update(`${config().GUEST_HASH_SALT}:${value}`).digest("hex").slice(0, 48);

/** First address in X-Forwarded-For (set by Vercel), else the socket address. */
export function clientIp(req: Request): string | null {
  const forwarded = req.headers["x-forwarded-for"];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();
  return first || req.socket?.remoteAddress || null;
}

/**
 * Anonymous visitors are tracked only by salted hashes: the random id the
 * browser keeps in localStorage (X-Guest-Id) and their IP. Neither is stored
 * in the clear.
 */
export function guestKeys(req: Request): GuestKeys {
  const raw = req.header("x-guest-id");
  const device = raw && /^[A-Za-z0-9-]{8,64}$/.test(raw) ? hash(`d:${raw}`) : null;
  const ip = clientIp(req);
  return { device, ip: ip ? hash(`ip:${ip}`) : null };
}
