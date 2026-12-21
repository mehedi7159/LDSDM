import { useEffect, useState } from 'react';

// True while a text-entry field is focused (phone keyboard open).
// Bottom navs hide then, so they never float over the keyboard/cards.
export function isTextEntryElement(tagName?: string, type?: string): boolean {
  if (!tagName) return false;
  if (tagName === 'TEXTAREA' || tagName === 'SELECT') return true;
  if (tagName !== 'INPUT') return false;
  return !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color', 'hidden'].includes((type || 'text').toLowerCase());
}

export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const check = () => {
      const el = document.activeElement as HTMLElement | null;
      setOpen(!!el && (el.isContentEditable || isTextEntryElement(el.tagName, (el as HTMLInputElement).type)));
    };
    // focusout fires before the next field takes focus; re-check after.
    const checkLater = () => setTimeout(check, 0);
    document.addEventListener('focusin', check);
    document.addEventListener('focusout', checkLater);
    return () => {
      document.removeEventListener('focusin', check);
      document.removeEventListener('focusout', checkLater);
    };
  }, []);
  return open;
}
