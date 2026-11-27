// Keyboard and mouse for the Kestrel. Arrows or WASD fly it, W/S work the
// throttle, Space is confirm (and the brake on the ground), V swaps the
// view, M mutes, P pauses. Dragging with the mouse steers too.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_VIEW = 4;
export const ACTION_MUTE = 8;

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let mouseDX = 0;
  let mouseDY = 0;
  let dragging = false;

  function keyDown(event) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'Space' || event.code === 'Enter') actions |= ACTION_CONFIRM;
    if (event.code === 'KeyP' || event.code === 'Escape') actions |= ACTION_PAUSE;
    if (event.code === 'KeyV') actions |= ACTION_VIEW;
    if (event.code === 'KeyM') actions |= ACTION_MUTE;
  }

  function keyUp(event) {
    keys.delete(event.code);
  }

  function onMouseDown(event) {
    dragging = true;
    mouseDX = 0;
    mouseDY = 0;
    canvas.setPointerCapture?.(event.pointerId);
  }

  function onMouseMove(event) {
    if (!dragging) return;
    mouseDX += event.movementX || 0;
    mouseDY += event.movementY || 0;
  }

  function onMouseUp() {
    dragging = false;
  }

  function onClick() {
    actions |= ACTION_CONFIRM;
  }

  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  canvas.addEventListener('pointerdown', onMouseDown);
  canvas.addEventListener('pointermove', onMouseMove);
  canvas.addEventListener('pointerup', onMouseUp);
  canvas.addEventListener('click', onClick);

  // Read the stick this frame: pitch (-1 up .. 1 down), roll (-1 left .. 1 right),
  // throttle (0..1), brake (true on the ground). Mouse drags decay after use.
  function control() {
    let pitch = 0;
    let roll = 0;
    // Arrows fly the plane: Up climbs, Down descends, Left/Right bank.
    if (keys.has('ArrowUp')) pitch += 1;
    if (keys.has('ArrowDown')) pitch -= 1;
    if (keys.has('ArrowLeft')) roll -= 1;
    if (keys.has('ArrowRight')) roll += 1;
    // W/S work the throttle lever; dragging the mouse steers as well.
    roll += Math.max(-1, Math.min(1, mouseDX / 120));
    pitch -= Math.max(-1, Math.min(1, mouseDY / 120));
    mouseDX *= 0.8;
    mouseDY *= 0.8;
    let throttle = 0.62;
    if (keys.has('KeyW')) throttle = 1;
    else if (keys.has('KeyS')) throttle = 0;
    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      throttle,
      brake: keys.has('Space'),
    };
  }

  function takeActions() {
    const taken = actions;
    actions = 0;
    return taken;
  }

  return { control, takeActions };
}
