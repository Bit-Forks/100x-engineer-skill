// Two windows on the same street as Friday's barbershop. The 8px gap
// isolates the arcade's reflections from the top of the studio window.
// Render as main.js beside Pixelcore's engine, then import the 192×152
// capture with node scripts/art/index-frame.mjs <frame.png> showrooms.
import {
  createApp, setFrame, bakeScene, layerStack, buildPalette, registerPalette, hexToLinear, mergeEnv, keyLight,
  paintSurface, shapeRect, shapePoly, shapeEllipse, formFlat, formPlane, formRound, formBevel,
} from './engine/pixelcore.js';

const width = 192, height = 152;
setFrame(width, height);
const colors = [
  '040821 080f2b 10183e 162353 23316a 324884 465ea3 738dcc 9eaff2 385397',
  '292657 433677 76528b a86a99 1c182e 2d203a 4f2843 7f3246 b84151 ce2948',
  'e34a55 ff6862 ff9781 653737 9c4938 c86b38 ef974d ffc568 ffe79e fff2d7 fffff4',
  '09203b 123858 155174 15779a 199fae 41cbd1 8bf6f1 d3ffff 123344 195258 288579',
  '65b28a a8d281 5f4472 a35d78 e47b93 ffafbf e2caaf bb998c 75596b',
].join(' ').split(' ').map(c => Number.parseInt(c, 16));
registerPalette('showrooms', buildPalette({ colors }));
const stack = layerStack({ planes: [{ name: 'mid', z: .78 }, { name: 'far', z: .92 }], near: 1,
  haze: { color: [.016, .039, .14], near: [.005, .01, .05], to: .12 } });
const environment = stack.apply(mergeEnv({
  palette: 'showrooms', sky: { top: [.004, .012, .06], bottom: [.12, .15, .4] },
  ambient: { near: [.08, .10, .26], far: [.17, .19, .42] },
  sun: { color: [.39, .58, .98], intensity: .64, cast: { floor: .2, floorFar: .52 } },
  gi: { sky: [.05, .08, .2], skyBelow: .1, emissiveGain: .54 },
  bloom: { threshold: .87, intensity: .65, radius: 3, halo: 0, glow: { gain: .94, radius: 4, window: 6 } },
  lights: { k: .93, wobble: 0, dither: 0 }, grade: { dither: 0, ditherFar: 0 },
  toe: [.002, .004, .016, 5], litClamp: .97, emissiveGain: .64,
}, keyLight({ azimuth: 123, elevation: 42 })));
const lights = [
  [92, 0, 0xff5476, .92, 37], [59, 31, 0xff2a51, .84, 34], [124, 32, 0xff2d55, .81, 33],
  [92, 38, 0xffb33e, .82, 29], [24, 28, 0x07dfff, .6, 32], [165, 34, 0x0adeff, .67, 33],
  [66, 54, 0x22edff, .65, 20], [116, 54, 0xff7734, .49, 18],
  [46, 110, 0xff9358, .72, 39], [99, 114, 0x23edff, .82, 41],
  [144, 109, 0xffb244, 1.28, 40], [134, 139, 0xffac43, .86, 33],
  [17, 137, 0x50caff, .5, 28], [92, 140, 0x1defff, .52, 23],
].map(([x, y, color, intensity, radius], i) => ({
  x, y, color: hexToLinear(color), intensity, radius, soft: true, kind: 'point', name: 'bulb' + i,
}));

const ink = 0x060b25, night = 0x11183f, steel = 0x263e79, blue = 0x3972ad, gold = 0xffc867;
const plum = 0x492344, copper = 0xb16b3f, rose = 0xfa2e4a, pink = 0xff91b7, white = 0xfff0cf;
const cyan = 0x53e8f4, ice = 0xd4ffff, ivory = 0xffceac, teal = 0x2a8799;
function draw({ layers }) {
  const flat = formFlat(), desk = formPlane({ pitch: 67 });
  let target = layers.far, z = .92;
  const paint = (shape, color, form, emis = 0) => {
    const normal = typeof form === 'number' && form ? formBevel(shape, { width: form }) : form || flat;
    paintSurface(target, shape, normal, { ramp: [color], body: 0, occ: 0, emis }, { z, ztest: false });
  };
  const rect = (x, y, w, h, ...a) => paint(shapeRect(x, y, w, h), ...a);
  const poly = (p, ...a) => paint(shapePoly(p), ...a);
  const oval = (x, y, w, h, ...a) => paint(shapeEllipse(x, y, w, h), ...a);
  const button = (x, y, size, c) => {
    oval(x, y + 1, size + 1, 2, ink);
    oval(x, y, size, 1.6, c, 1, 22);
    rect(x - 1, y - 1, 2, 1, white, 0, 64);
  };
  const line = (x, y, endX, endY, ...a) => {
    const steps = Math.max(Math.abs(endX - x), Math.abs(endY - y), 1);
    for (let i = 0; i <= steps; i++) {
      rect(Math.round(x + (endX - x) * i / steps), Math.round(y + (endY - y) * i / steps), 1, 1, ...a);
    }
  };

  // Out of focus rows of cabinets run back from the two sides.
  rect(0, 0, width, 80, night);
  for (const x of [0, 134]) {
    rect(x, 0, 58, 18, steel, 2);
    for (let j = 0; j < 3; j++) rect(x, 1 + j * 4, 58, 2, ink);
    rect(x, 11, 58, 1, pink, 0, 74);
    rect(x, 15, 58, 2, rose, 0, 18);
  }
  for (const x of [-15, 26, 133, 174]) {
    rect(x, 19, 40, 54, ink, 2);
    rect(x + 2, 20, 36, 8, steel, 2);
    rect(x + 3, 21, 33, 2, cyan, 0, 68);
    rect(x + 6, 24, 26, 1, teal, 0, 38);
    rect(x + 4, 29, 29, 20, night, 2);
    rect(x + 7, 32, 23, 14, teal, 2, 12);
    poly([x+7,44, x+14,38, x+19,42, x+24,36, x+30,42, x+30,46, x+7,46], steel);
    rect(x + 3, 52, 34, 4, blue, 1);
    rect(x + 4, 56, 32, 1, cyan, 0, 46);
    rect(x + 8, 58, 26, 16, night, 2);
    rect(x + 17, 61, 8, 11, ink, 1);
    rect(x + 19, 63, 3, 2, rose, 0, 44);
    rect(x + 10, 48, 2, 6, blue); oval(x + 11, 48, 2, 2, rose, 1, 15);
    rect(x + 23, 51, 5, 2, pink, 1, 36);
  }
  // Reflected strips on the neighbouring glass, and two different games.
  for (const x of [0, 140]) {
    for (let j = 0; j < 4; j++) {
      const start = x + 5 + j * 12;
      line(start, 0, start - 9, 8, 0x445586, 0, 19);
      line(start + 1, 0, start - 8, 8, 0x445586, 0, 19);
    }
    rect(x, 12, 52, 1, 0xea293d, 0, 37);
    rect(x, 21, 52, 1, ice, 0, 53);
    rect(x, 55, 52, 1, teal, 0, 31);
    rect(x, 69, 52, 2, steel, 1);
  }
  for (const x of [1, 34, 141, 181]) {
    rect(x, 36, 11, 1, blue, 0, 50); rect(x + 3, 35, 3, 1, pink, 0, 64);
    rect(x + 12, 29, 1, 21, teal, 0, 27);
    line(x + 2, 45, x + 13, 33, blue, 0, 43);
  }
  rect(13, 26, 2, 23, cyan, 0, 53);
  rect(30, 26, 1, 24, cyan, 0, 42);
  rect(168, 26, 1, 21, cyan, 0, 48);
  for (const x of [23, 161, 174]) {
    rect(x, 46, 1, 7, teal, 0, 34); oval(x, 46, 2, 2, pink, 1, 34);
    rect(x - 1, 44, 1, 1, white, 0, 78);
  }
  for (const [x, y] of [[148,36],[152,36],[156,36],[160,36],[150,40],[154,40],[158,40]]) {
    rect(x, y, 3, 2, cyan, 0, 48);
  }
  for (const x of [1, 8, 31, 151, 158, 183]) {
    rect(x, 51, 4, 2, rose, 0, 48); rect(x, 51, 3, 1, pink, 0, 68);
  }

  // The upstairs window at the other end of the block.
  for (const [i, color] of [0x2e397a, 0x6259a9, 0xa8639e, 0xff8385, 0xffaa62, 0xffc077].entries()) {
    rect(0, 80 + 7 * i, width, 8, color, 0, 43);
  }
  oval(49, 99, 8, 8, white, 0, 123);
  rect(27, 96, 17, 1, pink, 0, 42); rect(53, 101, 22, 2, 0xff9d93, 0, 48);
  for (const [x, y, w] of [[11,97,17],[26,110,12],[37,104,9],[45,112,13],[58,101,12],[70,109,14],[115,98,19],[134,106,12],[148,101,12]]) {
    rect(x, y, w, 44, steel, 1);
    rect(x + 2, y - 2, w - 5, 2, steel);
    if (w > 10) rect(x + 4, y - 7, 1, 5, steel);
    for (let j = y + 4; j < 128; j += 5) rect(x + 2, j, w - 5, 1, 0xffab8c, 0, 23);
  }

  target = layers.mid; z = .78;
  // A red lacquer cabinet, with two enamel lightning bolts down its side.
  poly([45,0, 133,0, 146,13, 142,23, 142,45, 151,56, 151,66, 147,74, 41,74, 41,54, 47,45, 47,19, 41,12], ink, 1);
  poly([125,0, 132,0, 143,14, 139,22, 139,45, 148,55, 148,65, 127,56], plum, 2);
  poly([132,16, 138,21, 135,29, 138,30, 132,44, 134,33, 131,32], rose, 0, 47);
  rect(47, 0, 80, 14, rose, 2); rect(50, 0, 74, 11, plum, 1);
  rect(51, 1, 72, 2, pink, 0, 63); rect(52, 10, 69, 1, gold, 0, 48);
  for (const x of [52,60,68,99,107,115]) {
    poly([x,9, x+5,4, x+9,4, x+4,9], x < 82 ? cyan : gold, 0, 61);
  }
  poly([77,6, 83,5, 87,1, 91,5, 97,6, 92,8, 87,12, 82,8], gold, 0, 103);
  rect(48, 14, 79, 37, plum, 2);
  rect(50, 14, 2, 35, rose, 0, 66); rect(123, 14, 2, 35, rose, 0, 66);
  rect(53, 14, 69, 36, ink, 2); rect(56, 16, 63, 32, steel, 2);
  rect(58, 17, 59, 30, night, 2);

  // An original horizon racer. Leave two pixels of glass around the game.
  rect(60, 19, 55, 25, 0x34357a, 0, 29);
  rect(60, 25, 55, 9, 0xb64063, 0, 40);
  oval(88, 29, 9, 9, 0xffc248, 0, 95);
  for (const y of [28, 31, 33]) rect(78, y, 20, 1, 0xfe4166, 0, 77);
  poly([60,25, 66,28, 69,26, 82,34, 96,33, 105,25, 107,27, 115,23, 115,45, 60,45], plum);
  poly([60,26, 75,34, 99,34, 115,25, 115,41, 60,41], steel);
  poly([60,42, 84,33, 91,33, 115,42, 115,45, 60,45], night);
  line(60, 43, 84, 34, pink, 0, 78); line(91, 34, 114, 43, pink, 0, 78);
  line(70, 44, 85, 34, blue, 0, 64); line(90, 34, 104, 44, blue, 0, 64);
  for (const x of [65, 69, 73, 101, 105, 109]) rect(x, 21, 2, 1, ice, 0, 75);
  poly([75,41, 84,37, 87,32, 90,37, 100,41, 90,41, 87,43, 84,41], cyan, 0, 79);
  rect(85, 38, 4, 2, teal); rect(82, 41, 2, 3, gold, 0, 101); rect(90, 41, 2, 3, gold, 0, 101);
  // A pair of player controls and a brass coin return.
  poly([51,49, 124,49, 134,58, 42,58], rose, 2);
  poly([54,49, 121,49, 128,56, 47,56], blue, desk);
  rect(43, 57, 91, 5, plum, 1); rect(44, 57, 88, 1, pink, 0, 87);
  rect(48, 62, 80, 14, night, 1); rect(50, 62, 76, 2, rose, 0, 36);
  rect(77, 64, 21, 10, copper, 1); rect(79, 65, 17, 7, ink);
  for (const x of [81, 89]) { rect(x, 66, 5, 5, rose, 1, 66); rect(x + 2, 67, 1, 3, ink); }
  for (const [x, color] of [[60, rose], [97, cyan]]) {
    oval(x + 1, 54, 6, 2, ink); rect(x, 46, 3, 8, ivory, 1);
    oval(x + 1, 46, 4, 4, color, formRound({ of: 'sphere', box: [x-3,42,8,8] }), 18);
    rect(x - 1, 43, 2, 1, white, 0, 82);
    button(x + 12, 53, 3, gold); button(x + 20, 52, 3, rose);
  }
  // The return of the cabinet catches the red light, even below the deck.
  for (const x of [46, 128]) {
    rect(x, 0, 2, 13, copper, 0, 58);
    rect(x, 16, 1, 28, rose, 0, 38);
    rect(x, 64, 1, 8, rose, 0, 43);
    rect(x + 1, 25, 1, 8, pink, 0, 65);
  }
  for (const x of [52, 106]) {
    for (const y of [65, 68]) rect(x, y, 17, 1, steel, 0, 38);
  }
  line(132, 2, 142, 13, rose, 0, 48);
  line(139, 43, 149, 56, rose, 0, 51);
  line(141, 25, 141, 44, teal, 0, 30);
  line(132, 19, 135, 23, gold, 0, 63);
  line(134, 57, 147, 56, copper, 0, 49);
  line(134, 61, 147, 60, rose, 0, 47);
  line(42, 55, 49, 45, rose, 0, 44);
  rect(52, 14, 71, 1, 0xee424b, 0, 47);
  rect(53, 50, 69, 1, cyan, 0, 38);
  rect(59, 18, 19, 1, blue, 0, 44);
  rect(111, 18, 4, 1, cyan, 0, 30);
  rect(60, 16, 54, 1, steel, 0, 13);
  line(62, 24, 66, 20, blue, 0, 64); line(63, 24, 67, 20, blue, 0, 64);
  line(111, 32, 114, 29, blue, 0, 61);
  rect(83, 68, 1, 3, pink, 0, 87); rect(91, 68, 1, 3, pink, 0, 87);
  rect(57, 46, 2, 2, 0xff616a, 0, 66);
  rect(94, 46, 2, 2, ice, 0, 57);

  // The desk stands in the window. Narrow blinds and a deep bookcase
  // separate the warm wall from the cooler reflected light on the glass.
  for (const x of [21, 64, 111, 154]) {
    rect(x, 80, 5, 55, night, 1); rect(x, 80, 1, 55, copper);
  }
  rect(22, 86, 136, 2, night); rect(22, 118, 136, 4, night, 1);
  rect(0, 80, 22, 61, plum, 1); rect(158, 80, 34, 61, plum, 2);
  for (const x of [-10, 161]) {
    for (let j = 0; j < 3; j++) {
      const y = 93 + j * 18;
      rect(x, y, 31, 4, copper, 1);
      let k = x;
      for (const [w, c] of [[5,steel],[4,copper],[7,plum],[5,teal],[6,rose],[4,steel]]) {
        const h = 10 + (k + j * 2 + 11) % 5;
        rect(k, y - h, w, h, c, 1); rect(k + 1, y - 4, w - 2, 1, ivory);
        k += w;
      }
    }
  }
  rect(0, 126, width, 26, 0x94504b, desk);
  for (const y of [129, 135, 144, 151]) rect(0, y, width, 1, plum);
  for (const x of [10, 50, 84, 121, 160, 181]) {
    line(x, 127, 2 * x - 95, 162, plum);
  }
  // Twin brass arms, a spun shade and its porcelain bulb.
  oval(151, 129, 13, 3, plum); rect(141, 125, 19, 5, copper, 2);
  for (const offset of [0, 4]) {
    line(149 + offset, 125, 163 + offset, 92, copper);
    line(163 + offset, 92, 142 + offset, 99, copper);
  }
  oval(165, 92, 4, 4, copper, 2); oval(165, 92, 2, 2, plum, 1);
  oval(142, 106, 5, 5, white, 0, 117);
  poly([129,106, 136,99, 138,94, 146,94, 147,98, 155,106], copper, 2);
  rect(130, 105, 24, 2, gold, 0, 92);
  // A desktop publishing tool open to a pixel landscape.
  oval(93, 134, 43, 5, ink);
  rect(66, 125, 55, 10, ivory, 2);
  rect(69, 127, 49, 6, 0xac8570, 1);
  rect(99, 129, 15, 2, ink); rect(74, 129, 3, 2, cyan, 0, 103);
  poly([66,89, 116,89, 124,95, 124,122, 118,126, 66,126], 0xb37e6e, 2);
  rect(63, 89, 55, 37, ivory, 3);
  rect(67, 92, 47, 29, night, 2); rect(69, 94, 43, 25, teal, 2, 13);
  rect(70, 95, 41, 23, night);
  rect(70, 95, 41, 2, cyan, 0, 84);
  for (const x of [72, 75, 78]) rect(x, 95, 1, 1, ink);
  rect(72, 99, 4, 17, blue, 1);
  for (const y of [100, 104, 108, 112]) rect(73, y, 2, 2, cyan, 0, 58);
  rect(78, 99, 23, 17, teal, 0, 53); oval(94, 104, 3, 3, white, 0, 85);
  poly([78,112, 84,104, 90,111, 95,108, 101,114, 101,116, 78,116], steel);
  line(78, 111, 84, 104, ice, 0, 69);
  line(85, 105, 88, 109, cyan, 0, 53);
  for (const [j, c] of [pink, gold, cyan, ice].entries()) rect(103, 99 + j * 4, 6, 3, c, 0, 69);
  rect(68, 122, 6, 2, copper); rect(109, 122, 3, 1, cyan, 0, 97);
  for (const x of [119, 121]) rect(x, 99, 1, 18, plum);
  target = layers.surface; z = .57;
  poly([65,136, 113,136, 119,146, 58,146], ivory, 1);
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 10; i++) rect(66 + i * 5 - j, 137 + j * 2, 4, 1, steel);
  }
  rect(77, 143, 21, 1, steel);
  oval(127, 141, 5, 4, ivory, 2); rect(127, 137, 1, 4, plum);
  // Coffee cup and a little pothos reaching for the desk light.
  oval(145, 137, 12, 3, plum);
  oval(154, 131, 5, 5, gold, 1); oval(154, 131, 3, 3, plum);
  rect(137, 125, 15, 12, 0xf06938, formRound({ of: 'cylinder', box: [137,125,15,12] }));
  oval(144, 125, 8, 2, ivory, 0, 28); oval(144, 125, 6, 1, plum);
  rect(141, 129, 6, 2, white); rect(143, 131, 2, 3, white);
  for (const x of [141, 146]) {
    line(x, 122, x + 2, 119, ivory, 0, 21); line(x + 2, 119, x, 116, ivory, 0, 14);
  }
  for (const [x, y] of [[167,120],[172,111],[181,108],[189,113],[193,125],[174,118]]) {
    line(181, 133, x, y, teal);
    oval(x, y, 5, 4, 0x289977, 2);
    line(x, y, x + 2, y - 2, 0x86c065);
  }
  poly([169,129, 192,129, 189,145, 173,145], teal, 2);
  rect(168, 128, 24, 4, 0x2a8799, 1);

  // The shop cat has claimed the warm end of the keyboard.
  const fur = 0x060921;
  oval(31, 137, 26, 6, ink);
  oval(34, 128, 18, 12, fur, 2);
  oval(26, 119, 11, 12, fur, 1);
  poly([15,121, 14,104, 23,111, 29,110, 38,102, 38,120], fur);
  line(15, 105, 21, 110, blue); line(30, 110, 37, 103, copper, 0, 30);
  line(37, 104, 37, 118, gold, 0, 31); line(37, 116, 46, 119, copper);
  for (const x of [24, 32]) rect(x, 115, 3, 2, gold, 0, 92);
  rect(29, 119, 2, 1, pink, 0, 46);
  rect(21, 124, 15, 2, rose, 0, 48); rect(31, 125, 2, 3, gold, 0, 51);
  oval(35, 136, 5, 2, ivory, 1); oval(26, 136, 5, 2, ivory, 1);
  for (let i = 0; i < 22; i++) {
    const t = i / 21;
    oval(Math.round(43 + 17 * Math.sin(3.9 * t)), Math.round(130 + 13 * t), 2.5, 2.5, fur);
  }
  // Light from the window and display picks out the silhouette.
  line(14, 106, 15, 118, blue, 0, 18);
  line(16, 122, 18, 126, blue, 0, 25);
  line(37, 116, 46, 119, gold, 0, 50);
  line(46, 119, 51, 125, pink, 0, 42);
  line(51, 125, 51, 131, blue, 0, 48);
  line(53, 130, 59, 133, cyan, 0, 38);
  rect(59, 134, 1, 4, blue, 0, 56);
  rect(21, 120, 4, 1, steel, 0, 57); rect(34, 120, 6, 1, steel, 0, 62);
  line(22, 121, 17, 123, blue, 0, 43); line(35, 121, 40, 123, blue, 0, 51);
  rect(27, 128, 1, 5, steel, 0, 31);
  rect(38, 133, 1, 2, teal, 0, 34);
  rect(59, 149, 52, 1, 0xbf7a68, 0, 16);
  rect(69, 90, 43, 1, white, 0, 39);
  rect(65, 94, 1, 14, white, 0, 40);
  rect(117, 96, 1, 23, gold, 0, 41);
  rect(82, 124, 15, 1, 0xac8570);
  line(140, 96, 133, 103, gold, 0, 38);
  rect(155, 108, 1, 6, gold, 0, 25); rect(155, 114, 2, 2, gold, 0, 54);
  rect(163, 91, 3, 2, gold, 0, 47);
  line(148, 103, 151, 103, 0xff8837, 0, 42);
  rect(129, 133, 6, 1, copper, 0, 39);
  rect(151, 140, 12, 1, gold, 0, 36); rect(147, 142, 6, 1, copper, 0, 43);
  rect(162, 136, 6, 1, gold, 0, 25);
  rect(139, 127, 1, 7, pink, 0, 63);
  rect(169, 129, 20, 1, cyan, 0, 32);
  rect(173, 133, 2, 5, teal, 0, 50);
  for (const [x, y] of [[166,119],[172,110],[186,113],[180,116],[188,122]]) {
    line(x - 2, y + 1, x + 2, y - 2, 0xb7d77e, 0, 44);
  }
}

const app = await createApp({
  canvas: globalThis.document.getElementById('view'), width, height, seed: 53, rendererOptions: { depth: stack.depth },
  scenes: { main: app => ({
    camera: { x: 0, y: 0 },
    enter() {
      const layers = bakeScene({ seed: 53, layers: stack.layers, size: [width, height], view: [width, height],
        stages: [{ name: 'Showrooms', paint: draw }] });
      app.renderer.setEnvironment(environment);
      app.renderer.preloadPalette('showrooms');
      app.setLayers(layers);
    },
    render(renderer) { for (const light of lights) renderer.addLight(light); },
  }) },
  initial: 'main',
});
app.start();
