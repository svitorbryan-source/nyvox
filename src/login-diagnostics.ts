export function formatLoginFailure(error: unknown, token: string): string {
  const value = error instanceof Error ? error : new Error(String(error));
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String(error.code).slice(0, 48)
      : 'n/a';
  const safeMessage = value.message
    .split(token).join('[REDACTED]')
    .replace(/[\\w-]{20,}\\.[\\w-]{6,}\\.[\\w-]{20,}/g, '[REDACTED]')
    .replace(/[\\r\\n\\t]+/g, ' ')
    .slice(0, 240);
  return 'name=' + value.name.slice(0, 48) + ' code=' + code + ' message=' + safeMessage;
}
