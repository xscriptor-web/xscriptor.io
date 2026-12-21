export function getMsg(messages: Record<string, unknown>, key: string): string {
  return key.split('.').reduce<unknown>((obj, k) => {
    if (obj && typeof obj === 'object' && k in obj) {
      return (obj as Record<string, unknown>)[k];
    }
    return key;
  }, messages) as string;
}
