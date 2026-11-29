export const PAD = 8;
export const GAP = 18;
export const MARGIN = 12;

function clamp(value, low, high) {
  return Math.min(Math.max(value, low), Math.max(low, high));
}

export function preferredSides(rect, viewport) {
  if (viewport.w >= 768 && rect.left < 320) return ["right", "bottom", "top", "left"];
  if (rect.top + rect.height / 2 > viewport.h * 0.6) return ["top", "bottom", "left", "right"];
  return ["bottom", "left", "top", "right"];
}

export function pickSide(rect, tip, viewport) {
  const room = {
    right: viewport.w - rect.right - PAD - GAP - MARGIN >= tip.w,
    left: rect.left - PAD - GAP - MARGIN >= tip.w,
    bottom: viewport.h - rect.bottom - PAD - GAP - MARGIN >= tip.h,
    top: rect.top - PAD - GAP - MARGIN >= tip.h,
  };
  return preferredSides(rect, viewport).find((side) => room[side]) || "bottom";
}

export function placeTip(rect, tip, viewport) {
  if (!rect) {
    return {
      side: "center",
      top: Math.max(MARGIN, (viewport.h - tip.h) / 2),
      left: Math.max(MARGIN, (viewport.w - tip.w) / 2),
      arrow: 0,
    };
  }
  const side = pickSide(rect, tip, viewport);
  let top;
  let left;
  if (side === "right") {
    left = rect.right + PAD + GAP;
    top = rect.top + rect.height / 2 - tip.h / 2;
  } else if (side === "left") {
    left = rect.left - PAD - GAP - tip.w;
    top = rect.top + rect.height / 2 - tip.h / 2;
  } else if (side === "bottom") {
    top = rect.bottom + PAD + GAP;
    left = rect.left + rect.width / 2 - tip.w / 2;
  } else {
    top = rect.top - PAD - GAP - tip.h;
    left = rect.left + rect.width / 2 - tip.w / 2;
  }
  left = clamp(left, MARGIN, viewport.w - tip.w - MARGIN);
  top = clamp(top, MARGIN, viewport.h - tip.h - MARGIN);
  const vertical = side === "left" || side === "right";
  const arrow = vertical
    ? clamp(rect.top + rect.height / 2 - top, 24, tip.h - 24)
    : clamp(rect.left + rect.width / 2 - left, 24, tip.w - 24);
  return { side, top, left, arrow };
}
