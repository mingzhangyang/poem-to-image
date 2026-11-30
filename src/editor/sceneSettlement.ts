/** One editor owns one interaction counter and its pending export waiters.
 * Two animation frames preserve the existing post-interaction layout boundary.
 */
export function createSceneSettlement(
  scheduleFrame: (callback: FrameRequestCallback) => number = (callback) => window.requestAnimationFrame(callback),
) {
  let activeInteractionCount = 0;
  const pendingSceneSettleResolvers: Array<() => void> = [];

  const onInteractionStart = () => {
    activeInteractionCount += 1;
  };

  const onInteractionEnd = () => {
    activeInteractionCount = Math.max(0, activeInteractionCount - 1);
    if (activeInteractionCount !== 0) return;
    const resolvers = pendingSceneSettleResolvers.splice(0);
    scheduleFrame(() => {
      scheduleFrame(() => {
        resolvers.forEach((resolve) => resolve());
      });
    });
  };

  const waitForSceneSettled = async () => {
    if (activeInteractionCount > 0) {
      await new Promise<void>((resolve) => {
        pendingSceneSettleResolvers.push(resolve);
      });
      return;
    }
    await new Promise<void>((resolve) => {
      scheduleFrame(() => {
        scheduleFrame(() => resolve());
      });
    });
  };

  return { onInteractionStart, onInteractionEnd, waitForSceneSettled };
}
