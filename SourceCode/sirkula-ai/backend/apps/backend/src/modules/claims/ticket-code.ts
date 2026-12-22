import { createHash, randomBytes } from 'node:crypto';

function encodeCode(bytes: Buffer): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(bytes.subarray(0, 12), byte => alphabet[byte & 31]).join('');
}

export function newTicketCode(): string {
  return encodeCode(randomBytes(12));
}

// Keep existing printed tickets valid. Derive aliases from the private token,
// never from the public qr_token_hash returned by batch endpoints.
export function ticketCode(token: string): string {
  if (!token || token.length <= 12) return token;
  return encodeCode(createHash('sha256').update('SIRKULA:alias:v1:').update(token).digest());
}
