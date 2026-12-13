import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export function hashSecret(value: string) { const salt = randomBytes(16).toString('hex'); return salt + ':' + scryptSync(value, salt, 64).toString('hex'); }
const dummy = hashSecret(randomBytes(24).toString('hex'));
export function checkSecret(value: string, stored?: string | null) { const [salt, hash] = (stored || dummy).split(':'); const candidate = scryptSync(value, salt, 64); const expected = Buffer.from(hash, 'hex'); return !!stored && candidate.length === expected.length && timingSafeEqual(candidate, expected); }
export const token = () => randomBytes(32).toString('hex');
