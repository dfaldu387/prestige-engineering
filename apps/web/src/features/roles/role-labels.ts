/** Human-readable label for a permission key such as "users.edit" → "Users · Edit". */
export function roleKeyLabel(key: string): string {
  const [module, action] = key.split('.');
  const title = (s: string | undefined) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
  return `${title(module)} · ${title(action)}`;
}
