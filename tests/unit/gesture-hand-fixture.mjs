// Test fixture for the gesture area (not a test itself: the name has no ".test"): synthetic hands as 21 normalised landmarks in MediaPipe order,
// used by tests/unit/gesture-core.test.mjs and by the browser scenarios (tests/e2e/gesture.mjs), which send them to the stub of the hand library.
//
// The hand is built in "picture height" units (like analyzeHand measures it) with the wrist at the origin and the fingers pointing up the picture,
// then moved to the wanted place. size = wrist to middle-finger base.
//
//   makeHand({tip: [0.5, 0.4], pose: 'point'})             index fingertip at that normalised point
//   makeHand({wrist: [0.5, 0.7], pose: 'open'})            or put the wrist there
//   pose   'open' (five fingers out) | 'point' (index out, thumb tucked) | 'fist' | 'open4' (four fingers out, thumb tucked)
//   pinch  thumb tip to index tip as a fraction of the hand size (0.05 = touching); only changes the thumb
//   size   default 0.14, aspect default 16 / 9

const FINGERS = [
  // [base x, base y, length of the part above the base in total (extended), pip fraction]
  { name: 'index', base: [-0.35, -0.95], reach: 0.85, pip: 0.40, dip: 0.65 },
  { name: 'middle', base: [0.0, -1.0], reach: 0.95, pip: 0.45, dip: 0.72 },
  { name: 'ring', base: [0.33, -0.92], reach: 0.88, pip: 0.42, dip: 0.68 },
  { name: 'pinky', base: [0.62, -0.80], reach: 0.70, pip: 0.34, dip: 0.54 },
];

export function makeHand(opts = {}) {
  const { pose = 'open', size = 0.14, aspect = 16 / 9, pinch = null } = opts;
  const out = [{ x: 0, y: 0 }]; // wrist
  const extended = {
    open: [true, true, true, true],
    open4: [true, true, true, true],
    point: [true, false, false, false],
    fist: [false, false, false, false],
  }[pose];
  if (!extended) throw new Error(`makeHand: unknown pose ${pose}`);
  const thumbOut = pose === 'open';
  // thumb: base, mcp, ip, tip
  const thumb = thumbOut
    ? [[-0.30, -0.25], [-0.62, -0.45], [-0.90, -0.62], [-1.18, -0.80]]
    : [[-0.30, -0.25], [-0.42, -0.40], [-0.45, -0.52], [-0.40, -0.62]];
  const fingerPts = FINGERS.map((f, i) => {
    const [bx, by] = f.base;
    if (extended[i]) return [[bx, by], [bx, by - f.pip], [bx, by - f.dip], [bx, by - f.reach]];
    return [[bx, by], [bx, by - f.pip * 0.9], [bx + 0.02, by - f.pip * 0.45], [bx + 0.03, by - 0.05]]; // curled: the tip folds back over the base
  });
  const all = [[0, 0], ...thumb, ...fingerPts[0], ...fingerPts[1], ...fingerPts[2], ...fingerPts[3]]; // 1 + 4 + 16 = 21 landmarks
  if (pinch !== null) {
    const tip = fingerPts[0][3];
    all[4] = [tip[0] - pinch, tip[1]]; // thumb tip next to the index tip (distance = pinch * size)
  }
  // position
  const indexTip = all[8];
  let wx; let wy;
  if (opts.tip) {
    wx = opts.tip[0] - (indexTip[0] * size) / aspect;
    wy = opts.tip[1] - indexTip[1] * size;
  } else {
    [wx, wy] = opts.wrist || [0.5, 0.7];
  }
  return all.map(([hx, hy]) => ({ x: wx + (hx * size) / aspect, y: wy + hy * size, z: 0 }));
}
