import { decryptStreamKey, encryptStreamKey, parseEncryptionKey } from "@server/live/simulcast-crypto";

import { or, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { webhooks } from "@vidcastx/database/schema/webhook-schema";

import { webhookSettings } from "./settings";

/**
 * Signing secrets at rest (DATA-11). With `DATA_ENCRYPTION_KEY` set, a
 * secret is stored AES-256-GCM encrypted (`v1.<iv>.<tag>.<ciphertext>`,
 * bound to its endpoint id); without it, as it is (`whsec_…`). Both forms
 * are read, so turning the key on later needs no migration: the
 * maintenance job encrypts plain secrets in the background.
 */
const ENCRYPTED_PREFIX = "v1.";

function key(): Buffer | null {
  return webhookSettings.encryptionKey ? parseEncryptionKey(webhookSettings.encryptionKey) : null;
}

/** Whether a stored secret is still plain text while a key is configured. */
export function needsSealing(stored: string): boolean {
  return key() !== null && !stored.startsWith(ENCRYPTED_PREFIX);
}

/** The value to store for `secret` of endpoint `webhookId`. */
export function sealSecret(secret: string, webhookId: string): string {
  const encryption = key();
  return encryption ? encryptStreamKey(secret, encryption, webhookId) : secret;
}

/** The secret a stored value holds. Throws when it is encrypted and the key is missing or wrong. */
export function openSecret(stored: string, webhookId: string): string {
  if (!stored.startsWith(ENCRYPTED_PREFIX)) return stored;
  const encryption = key();
  if (!encryption)
    throw new Error(`The signing secret of ${webhookId} is encrypted but DATA_ENCRYPTION_KEY is not set`);
  return decryptStreamKey(stored, encryption, webhookId);
}

/** Encrypt up to `limit` secrets still stored as plain text (after the key was set). Returns how many. */
export async function sealPlainSecrets(limit = 100): Promise<number> {
  if (!key()) return 0;
  const plain = await db
    .select({ id: webhooks.id, secret: webhooks.secret, previousSecret: webhooks.previousSecret })
    .from(webhooks)
    .where(
      or(
        sql`${webhooks.secret} NOT LIKE ${`${ENCRYPTED_PREFIX}%`}`,
        sql`${webhooks.previousSecret} NOT LIKE ${`${ENCRYPTED_PREFIX}%`}`,
      ),
    )
    .limit(limit);
  for (const row of plain) {
    await db
      .update(webhooks)
      .set({
        secret: needsSealing(row.secret) ? sealSecret(row.secret, row.id) : row.secret,
        previousSecret:
          row.previousSecret && needsSealing(row.previousSecret)
            ? sealSecret(row.previousSecret, row.id)
            : row.previousSecret,
      })
      // Only if unchanged meanwhile: a rotation in between wins.
      .where(sql`${webhooks.id} = ${row.id} AND ${webhooks.secret} = ${row.secret}`);
  }
  return plain.length;
}
