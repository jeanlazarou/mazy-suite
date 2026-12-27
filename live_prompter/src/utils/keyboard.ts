// Inputs that take no text, so the shortcuts keep working on them: the volume
// slider keeps the focus once touched
const NOT_TYPED_IN = ['range', 'checkbox', 'radio', 'button'];

export function isTypingTarget(target: { tagName?: string; type?: string } | null): boolean {
  if (target?.tagName === 'TEXTAREA') return true;
  return target?.tagName === 'INPUT' && !NOT_TYPED_IN.includes(target.type ?? 'text');
}
