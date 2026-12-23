/*
 * The signing secret of an endpoint just added, on its way from the form to the endpoint's page. Memory only:
 * it is shown once, so it must not reach the address or the browser's history.
 */
let pending: { webhookId: string; secret: string } | null = null;

export function keepNewSecret(webhookId: string, secret: string): void {
  pending = { webhookId, secret };
}

export function peekNewSecret(webhookId: string): string | null {
  return pending?.webhookId === webhookId ? pending.secret : null;
}

export function forgetNewSecret(): void {
  pending = null;
}
