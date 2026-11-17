import { timingSafeEqual } from "node:crypto";

/** As rotas de cron só respondem a quem apresenta `Authorization: Bearer <CRON_SECRET>`. */
export function isCronAuthorized(authorizationHeader: string | null, secret: string | undefined): boolean {
  if (!secret || !authorizationHeader) return false;
  const given = Buffer.from(authorizationHeader);
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
