import { createContext } from 'react';

export type ElementSelection =
  | { kind: 'stamp'; id: 'stamp' }
  | { kind: 'poem'; id: 'poem' }
  | { kind: 'text' | 'signature' | 'logo' | 'ornament'; id: string };

export interface ElementSelectionContextValue {
  selection: ElementSelection | null;
  revision: number;
  editRequest: number;
  select: (selection: ElementSelection | null) => void;
  edit: () => void;
}

export const ElementSelectionContext = createContext<ElementSelectionContextValue>({
  selection: null, revision: 0, editRequest: 0, select: () => {}, edit: () => {},
});
