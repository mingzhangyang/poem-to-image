import { useState } from 'react';
import { createSceneSettlement } from '../editor/sceneSettlement';

/** Keep the settlement coordinator stable for the lifetime of this editor. */
export function useSceneSettlement() {
  const [settlement] = useState(createSceneSettlement);
  return settlement;
}
