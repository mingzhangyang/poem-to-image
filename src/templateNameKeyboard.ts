interface TemplateNameKeyEvent {
  key: string;
  keyCode: number;
  nativeEvent: { isComposing: boolean };
  preventDefault(): void;
}

/** Leave composition keystrokes to the IME, including Safari's legacy 229. */
export function handleTemplateNameKey(
  event: TemplateNameKeyEvent,
  onEnter: () => void,
  onEscape: () => void,
): void {
  // Enter confirms a candidate and Escape dismisses the candidate list.
  // Do not cancel either native action or run an editor command while composing.
  if (event.nativeEvent.isComposing || event.keyCode === 229) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    onEnter();
  } else if (event.key === 'Escape') {
    onEscape();
  }
}
