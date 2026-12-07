import { useState, type KeyboardEvent } from 'react';
import { MAX_CANVAS_SIZE, MIN_CANVAS_SIZE } from '../../canvasPresets';

interface CanvasDimensionInputProps {
  label: string;
  value: number;
  onCommit: (value: number) => void;
}

/**
 * A canvas width/height field that lets the user type freely. The canvas
 * size is clamped to MIN..MAX, so committing every keystroke would snap a
 * half-typed "12" to 100. Instead the text is kept as a draft and applied
 * live only while it is in range; out-of-range or empty text is clamped (or
 * dropped) when the field is left or Enter is pressed. Escape restores the
 * size the field had before the edit, undoing any live commits.
 */
export function CanvasDimensionInput({ label, value, onCommit }: CanvasDimensionInputProps) {
  // `original` is the committed size when this edit started.
  const [draft, setDraft] = useState<{ text: string; original: number } | null>(null);

  const commitDraft = () => {
    if (draft === null) return;
    const parsed = Number(draft.text);
    if (draft.text.trim() !== '' && Number.isFinite(parsed)) onCommit(parsed);
    setDraft(null);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.currentTarget.blur();
    } else if (event.key === 'Escape' && draft !== null) {
      event.stopPropagation();
      if (value !== draft.original) onCommit(draft.original);
      setDraft(null);
    }
  };

  return (
    <input
      type="number"
      inputMode="numeric"
      enterKeyHint="done"
      autoComplete="off"
      aria-label={label}
      min={MIN_CANVAS_SIZE}
      max={MAX_CANVAS_SIZE}
      step={1}
      value={draft?.text ?? String(value)}
      onChange={(event) => {
        const text = event.target.value;
        setDraft({ text, original: draft?.original ?? value });
        const parsed = Number(text);
        if (text.trim() !== '' && parsed >= MIN_CANVAS_SIZE && parsed <= MAX_CANVAS_SIZE) onCommit(parsed);
      }}
      onBlur={commitDraft}
      onKeyDown={handleKeyDown}
      className="app-input text-sm"
    />
  );
}
