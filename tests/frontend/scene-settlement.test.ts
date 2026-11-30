import test from 'node:test';
import assert from 'node:assert/strict';
import { createSceneSettlement } from '../../src/editor/sceneSettlement';

function setup() {
  const frames: FrameRequestCallback[] = [];
  const coordinator = createSceneSettlement((callback) => frames.push(callback));
  async function nextFrame() {
    const callbacks = frames.splice(0);
    callbacks.forEach((callback) => callback(0));
    await Promise.resolve();
    await Promise.resolve();
  }
  return { ...coordinator, frames, nextFrame };
}

test('an idle scene still waits for two frames before export', async () => {
  const scene = setup();
  let settled = false;
  const waiting = scene.waitForSceneSettled().then(() => { settled = true; });
  assert.equal(scene.frames.length, 1);
  await scene.nextFrame();
  assert.equal(settled, false);
  assert.equal(scene.frames.length, 1);
  await scene.nextFrame();
  await waiting;
  assert.equal(settled, true);
});

test('overlapping preview interactions release all waiting exports only after the final interaction and two frames', async () => {
  const scene = setup();
  scene.onInteractionStart();
  scene.onInteractionStart();
  let resolved = 0;
  const first = scene.waitForSceneSettled().then(() => { resolved += 1; });
  const second = scene.waitForSceneSettled().then(() => { resolved += 1; });
  assert.equal(scene.frames.length, 0);
  scene.onInteractionEnd();
  assert.equal(scene.frames.length, 0);
  assert.equal(resolved, 0);
  scene.onInteractionEnd();
  assert.equal(scene.frames.length, 1);
  await scene.nextFrame();
  assert.equal(resolved, 0);
  await scene.nextFrame();
  await Promise.all([first, second]);
  assert.equal(resolved, 2);
});
