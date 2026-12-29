// Cape Light after dark. The upper 240 × 80 is the coast. The bottom
// strip holds the train at the same scale. Copy this to main.js next to
// Pixelcore's engine and use a native 240 × 112 capture for the grid.
import {
  createApp, setFrame, bakeScene, layerStack, buildPalette, registerPalette, hexToLinear, mergeEnv, keyLight,
  paintSurface, shapeRect, shapePoly, shapeEllipse, formFlat, formPlane, formBevel, formRound,
} from './engine/pixelcore.js';

const width = 240, height = 112;
setFrame(width, height);
const colors = [
  '040821 060e2e 0b1744 132354 192c69 253c81 354a93 5267ac 7181c4 94a9e3',
  '282654 403372 564285 815895 a66a9b d0859a f8aa9e ffe0b0 ffffe0 fffff8',
  '10112e 1b183c 2f214a 493057 663355 8d4258 9f2b46 c3263e f54147 ff7454',
  'ff9c58 ffb960 ffe385 0e2043 14325b 125587 157ca0 26b2ba 53dde5 96fbfa',
  'd6ffff 345887 8b797a ba644a d1875b 236679 2a928e cdcbd4 ffe9cf 482047',
].join(' ').split(' ').map(c => Number.parseInt(c, 16));
registerPalette('cape', buildPalette({ colors }));
const stack = layerStack({ planes: [{ name: 'mid', z: .76 }, { name: 'far', z: .94 }], near: 1,
  haze: { color: [.046, .044, .24], near: [.008, .016, .055], to: .13 } });
const environment = stack.apply(mergeEnv({
  palette: 'cape', sky: { top: [.009, .013, .066], bottom: [.19, .23, .42] },
  ambient: { near: [.085, .108, .27], far: [.17, .19, .43] },
  sun: { color: [.5, .61, .98], intensity: .68, cast: { floor: .20, floorFar: .52 } },
  gi: { sky: [.05, .09, .25], skyBelow: .11, emissiveGain: .42 },
  bloom: { threshold: .89, intensity: .47, radius: 3, halo: 0, glow: { gain: .74, radius: 4, window: 6 } },
  lights: { k: .91, wobble: 0, dither: 0 }, grade: { dither: 0, ditherFar: 0 },
  toe: [.001, .004, .018, 5], litClamp: .985, emissiveGain: .6,
}, keyLight({ azimuth: 138, elevation: 41 })));
const lamps = [
  [91, 20, 0x7ab8ff, .9, 41], [209, 17, 0xffc64a, 1.05, 29], [191, 39, 0xff8a49, .72, 15],
  [30, 55, 0x7c53ff, .56, 32], [97, 63, 0x6bbaff, .81, 41], [212, 66, 0xe87f99, .66, 35],
  [29, 96, 0xff6547, .66, 28], [80, 96, 0xff6547, .65, 26], [132, 96, 0xff7143, .7, 27],
  [162, 100, 0xffc577, 1.1, 21],
].map(([x, y, color, intensity, radius], i) => ({
  x, y, color: hexToLinear(color), intensity, radius, soft: true, kind: 'point', name: 'lamp' + i,
}));

const ink = 0x050a21, plum = 0x451e40, navy = 0x102045, cobalt = 0x2d4d8c;
const gold = 0xffc452, amber = 0xff8953, red = 0xe42337, lightRed = 0xff624a;
const pearl = 0xffefcf, cyan = 0x4bdded, ice = 0xaeebff, violet = 0x795d9f;

function draw({ layers }) {
  const flat = formFlat();
  let target = layers.far, z = .94;
  const paint = (shape, color, form, emis = 0) => {
    const normal = typeof form === 'number' && form ? formBevel(shape, { width: form }) : form || flat;
    paintSurface(target, shape, normal, { ramp: [color], body: 0, occ: 0, emis }, { z, ztest: false });
  };
  const rect = (x, y, w, h, ...a) => paint(shapeRect(x, y, w, h), ...a);
  const poly = (p, ...a) => paint(shapePoly(p), ...a);
  const oval = (x, y, w, h, ...a) => paint(shapeEllipse(x, y, w, h), ...a);
  const line = (x, y, endX, endY, ...a) => {
    const steps = Math.max(Math.abs(endX - x), Math.abs(endY - y), 1);
    for (let i = 0; i <= steps; i++) {
      rect(Math.round(x + (endX - x) * i / steps), Math.round(y + (endY - y) * i / steps), 1, 1, ...a);
    }
  };
  let state = 27;
  const roll = max => {
    state = Math.imul(state, 1664525) + 1013904223 >>> 0;
    return Math.floor(state / 4294967296 * max);
  };
  // Violet afterglow, banked clouds and two wisps across the moon.
  for (const [y, color] of [[0,0x101542],[8,0x17205c],[16,0x283579],[21,0x45438c],
    [26,0x69478e],[30,0x9c5994],[34,0xd9759c],[38,0xffac99]]) rect(0,y,width,46-y,color,0,30);
  for (let i=0; i<52; i++) {
    const x = roll(width), y = roll(25), star = i%12 === 0;
    if (star) {
      rect(x-1,y,3,1,cyan,0,29);
      rect(x,y-1,1,3,ice,0,40);
    }
    rect(x,y,1,1,i%4 ? ice : pearl,0,star ? 103 : 20+roll(48));
  }
  oval(91,19,14,14,0x799ee9,0,52);
  oval(91,19,13,13,0xc0e1fc,0,82);
  oval(91,19,12,12,0xfffcd3,0,137);
  oval(87,22,2.5,1.6,0xf7dfbf,0,86);
  oval(96,13,2.4,1.3,0xf5d9bb,0,78);
  oval(99,16,1.3,1.2,0xfbd5b6,0,79);
  oval(83,20,1.3,1.3,0xf4d2b9,0,79);
  oval(91,25,1.5,1.5,0xdad7cc,0,96);
  oval(83,18,1.6,1.3,0xf8dcc8,0,95);
  for (const [x,y,w] of [[-5,15,51],[10,25,46],[60,27,34],[97,21,27],[127,12,43],[172,30,39],[215,21,44]]) {
    rect(x,y,w,1,0x9775bb,0,18);
    rect(x+7,y-1,w-16,1,0xa478b3,0,23);
    rect(x+10,y-2,Math.floor(w/4),1,0x8770bf,0,18);
    rect(x+13,y-3,Math.floor(w/7),1,0x6a66b0,0,17);
    rect(x+w-13,y+1,19,1,0xe29eb9,0,27);
  }
  // Diffuse crags and tiny harbour lights across the bay.
  poly([0,31, 9,27, 24,32, 30,30, 42,34, 64,26, 84,38, 101,35, 122,29, 140,35,
    156,32, 173,38, 189,34, 206,35, 229,30, 240,33, 240,45, 0,45],0x72549b,0,12);
  poly([0,20, 23,26, 31,34, 39,32, 58,38, 75,37, 91,43, 109,38, 114,40, 135,33, 140,33,
    162,42, 168,40, 202,39, 219,35, 230,37, 240,36, 240,46, 0,46],0x324082);
  for (let k=0;k<36;k++) {
    const x=roll(191), y=41+roll(4);
    rect(x,y,1+roll(3),1,k%4 ? amber : pearl,0,78);
  }
  // West quay and its water tank, below the high wire.
  for (const [x,y,w] of [[0,27,9],[7,21,5],[12,24,6],[17,28,8],[23,30,7]]) {
    rect(x,y,w,42-y,navy);
    for(let d=0;d<3;d++) rect(x+1+roll(w-2),y+1+roll(7),1,2,d===1 ? gold : violet,0,42);
  }
  rect(8,18,3,2,navy);
  rect(9,13,1,6,navy);
  rect(9,13,1,1,amber,0,93);
  for (let x=0;x<49;x++) {
    const t=x/48;
    const h=Math.round(17+t*10+12*t*(1-t));
    rect(x,h,1,1,navy);
    if(x===23||x===25)rect(x,h+1,1,1,navy);
  }
  rect(47,25,1,19,navy);
  rect(44,26,7,1,navy);
  for (const x of [44,49])rect(x,25,1,1,cyan,0,50);
  // Water broken up by the moon and the beacon, seen through the viaduct.
  rect(0,45,width,36,0x146e98,formPlane({pitch:62}));
  rect(0,45,width,1,0x8dbadb,0,32);
  for (let row=0;row<33;row++) {
    const y=46+row;
    for (let k=0;k<4;k++) rect(roll(width),y,2+roll(21),1,k%3 ? navy : 0x30a8bd,0,roll(28));
    for (const x of [91,208]) {
      const n = Math.round(3+row*.4);
      rect(x+roll(2*n)-n-5,y,3+roll(9),1,x===91 ? ice : amber,0,20+roll(62));
    }
  }
  target = layers.mid; z = .76;
  // The headland.
  poly([160,48, 168,45, 177,45, 181,41, 195,40, 209,39, 226,41, 230,38, 240,39,
    240,55, 227,54, 221,52, 209,54, 190,51, 176,52, 161,50],navy,1);
  poly([168,46, 189,40, 211,39, 235,41, 227,43, 201,42, 178,46],0x32908f,1);
  for (const [x,y,w] of [[191,44,3],[213,45,6],[216,43,2],[184,46,4],[178,49,6],[228,45,5]]) {
    rect(x,y,w,2,cobalt);
    rect(x,y,w-1,1,0x4788bc);
  }
  const fir = (x,y,h,color,lit) => {
    rect(x,y-h,1,h,color);
    for (let i=2;i<=4;i++) {
      const d=Math.round(h*.077*i);
      const top=y-h+Math.round((i-2)*h/5), bottom=y-Math.round((4-i)*h/5)-2;
      poly([x,top,x+d,bottom,x+1,bottom-1,x-d,bottom],color);
      line(x,top,x-d,bottom,lit,0,15);
    }
  };
  for (const [x,y,h] of [[176,45,10],[180,44,15],[185,42,9],[224,42,13],[230,43,18],[236,42,11]]) fir(x,y,h,navy,0x25889c);
  // A fan of warm light thins on its way out to sea.
  poly([169,13,206,15,206,18,169,20],0x8355ad,0,13);
  poly([181,14,205,15,205,18,181,19],0xc588a7,0,22);
  poly([191,16,207,15,207,18,191,17],0xffdea6,0,56);
  rect(161,19,17,1,0x7667b6,0,12);
  rect(164,13,12,1,0x76569a,0,14);
  // Keeper's cottage.
  rect(187,35,13,7,pearl,1);
  poly([185,36,189,32,198,32,202,36],plum);
  rect(189,32,9,1,red,0,24);
  rect(197,30,2,4,0x6c3859);
  rect(189,37,3,3,gold,0,132);
  rect(195,37,3,5,plum);
  rect(196,38,1,1,pearl,0,99);
  // Enamel tower. A little more color on the warm side of each band.
  poly([204,21,213,21,216,42,201,42],0xfedccd,1,21);
  for (const [y,w] of [[25,5],[34,6]]) {
    poly([208-w,y,209+w,y,210+w,y+5,207-w,y+5],red,1,23);
  }
  rect(206,23,1,18,pearl,0,44);
  rect(208,30,2,3,navy);
  rect(208,38,2,4,plum);
  rect(201,21,15,2,ink);
  rect(200,20,17,1,0xa16a7b,0,19);
  for(let x=201;x<217;x+=3) rect(x,18,1,3,navy);
  rect(201,18,15,1,navy);
  rect(203,13,11,7,plum);
  rect(204,14,9,5,gold,0,91);
  rect(207,14,3,5,pearl,0,148);
  for(const x of [205,211]) rect(x,14,1,5,0xb55634,0,25);
  rect(202,12,13,2,ink);
  poly([202,12,208,8,215,12],red,0,45);
  line(208,6,208,10,navy);
  rect(208,6,1,1,lightRed,0,102);
  // Three gulls cutting into the light.
  for (const [x,y,k] of [[145,23,4],[157,18,3],[164,24,2]]) {
    line(x-k,y-2,x,y,navy);
    line(x,y,x+k-1,y-2,navy);
    rect(x-k-1,y-2,3,1,pearl,0,67);
    rect(x+k-2,y-2,2,1,pearl,0,44);
  }
  target = layers.surface; z = .5;
  // Three planes of masonry on the same stone arch. A staggered soldier
  // course follows the inner lip and dips below the water line.
  const stone = 0x50355d, brick = 0x71354d, rim = 0xab7381;
  for (let x = -9; x < width+8; x += 40) {
    const cool = x < 91;
    const edge = cool ? 0x4654a1 : 0x8c526e;
    rect(x-4,56,8,24,ink);
    rect(x-4,56,6,24,stone);
    rect(x-4,56,1,24,edge,0,20);
    for(let d=-15;d<=15;d++) {
      const px=x+d+19;
      const span=(r,h)=> Math.round(h-Math.sqrt(Math.max(0,r*r-(d+.5)**2)));
      const underside=span(12.8,75),face=span(14.5,74),lip=span(16.2,74);
      rect(px,56,1,underside-56,ink);
      rect(px,56,1,face-56,brick);
      rect(px,lip,1,face-lip,edge,0,21);
      rect(px,56,1,lip-56,stone);
    }
    for (const [k,d,h] of [[6,65,3],[10,61,2],[13,59,2],[19,58,3],[26,59,2],[29,61,2],[33,65,3]]) {
      rect(x+k,d,k===19?2:1,h,k===19?rim:plum,0,14);
    }
    rect(x-5,70,10,2,ink);
    rect(x-5,69,8,1,edge,0,25);
    for (const [p,q,w] of [[-2,64,3],[-1,74,2],[2,62,3],[-4,76,3],[3,58,3]]) rect(x+p,q,w,1,rim,0,9);
    rect(x-5,78,11,2,ink); rect(x-6,77,5,1,cobalt);
    rect(x+10,73,3,1,ice,0,30);
  }
  rect(0,52,width,6,ink);
  rect(0,52,width,1,0x8999ce,0,26);
  rect(0,54,width,3,0x65314f,1);
  rect(0,54,width,1,0xbb6a60,0,22);
  for (let x=2;x<width;x+=6) rect(x,53,2,1,0x9a607d);
  for (let x=1;x<width;x+=10) {
    rect(x,54,1,3,navy);
    rect(x+1,55,1,2,0xa26b74);
  }
  // Wisps of close coastal pine and two broken faces of rock.
  poly([0,61, 8,68, 11,66, 21,73, 26,73, 35,80, 0,80],ink);
  poly([240,65, 234,69, 228,68, 221,76, 212,80, 240,80],ink);
  fir(3,77,24,ink,0x16486b);
  fir(12,82,20,ink,0x186c85);
  fir(233,81,18,ink,0x355783);
  fir(239,82,27,ink,0x626193);
  for(const [x,y,w] of [[21,73,4],[214,79,6],[226,71,3],[26,76,3]]) rect(x,y,w,1,cobalt);
  // The shop cat watches from the stone post.
  rect(204,76,36,4,ink);
  rect(202,74,25,2,0x414681,1);
  rect(203,73,23,1,0x9b85ad,0,25);
  rect(204,77,5,1,0x414681,0,27);
  rect(208,79,6,1,0x414681,0,16);
  rect(225,71,7,3,ink);
  oval(212,70,4,5,ink);
  rect(207,63,7,5,ink);
  rect(207,61,1,3,ink);
  rect(208,62,1,2,ink);
  rect(213,61,1,3,ink);
  rect(212,62,1,2,ink);
  rect(207,64,1,2,0x4e5e9d);
  rect(208,65,1,1,gold,0,90);
  rect(211,65,1,1,gold,0,90);
  rect(207,72,2,2,ink);
  rect(214,72,5,2,ink);
  rect(218,69,2,4,ink);
  rect(217,68,2,2,ink);
  rect(216,67,2,1,0x635785);
  // Three cars, five passenger windows apiece. All coordinates share the
  // same rail height. The last three pixels hold wheels and suspension.
  const rollingStock = (left, top) => {
    const wheel = (x,y) => {
      oval(x,y,2,2,ink);
      rect(x-1,y-1,2,2,cobalt);
      rect(x-1,y-1,1,1,ice,0,41);
    };
    rect(left+4,top+15,146,2,ink);
    for(let car=0;car<3;car++) {
      const x=left+car*50, y=top;
      // Bogies, bellows and underframe.
      rect(x+2,y+5,48,11,ink);
      rect(x+4,y+17,40,2,ink);
      for(const wheelX of [7,12,35,40]) rect(x+wheelX-2,y+20,4,1,ink);
      rect(x+14,y+18,20,2,navy);
      rect(x+16,y+18,12,1,0x776a89);
      for(const wheelX of [7,12,35,40]) wheel(x+wheelX,y+19);
      rect(x+1,y+4,46,13,0x790d2b);
      rect(x+2,y+4,45,12,red,0,42);
      rect(x+2,y+5,44,7,0xf5c49e,0,52);
      rect(x+2,y+12,44,1,0xffddb4,0,61);
      rect(x+3,y+15,43,1,0xff6647,0,33);
      rect(x+44,y+6,3,11,plum);
      if(car!==0) rect(x-1,y+6,2,9,plum);
      rect(x+1,y+5,2,12,red,0,48);
      // Roof vents and a cool blue drip rail above the enamel.
      rect(x+2,y+2,43,2,0x243967,formRound({ of:'cylinderX', box:[x+2,y+2,43,2] }));
      rect(x+1,y+3,46,1,ink);
      rect(x+3,y+2,41,1,0x748abd,0,36);
      for(const h of [6,27]) {
        rect(x+h,y+1,9,2,navy);
        rect(x+h+1,y,7,1,0x577bb4,0,32);
        for(let i=0;i<3;i++) rect(x+h+2+i*2,y+1,1,1,0x5b6187);
      }
      // Door, rubber seals and step.
      rect(x+3,y+5,5,12,0xa41f32,1,20);
      rect(x+4,y+6,3,6,navy);
      rect(x+4,y+7,2,4,0xe68c5c,0,41);
      rect(x+4,y+13,1,1,pearl,0,103);
      rect(x+3,y+17,5,1,0x906b88);
      const offsets = [0,2,1,4,3];
      for(let j=0;j<5;j++) {
        const u=x+9+j*7;
        rect(u,y+6,6,6,plum);
        rect(u,y+6,5,5,gold,0,79);
        rect(u,y+6,5,1,pearl,0,92);
        rect(u+4,y+7,1,4,amber,0,48);
        const rider=(offsets[j]+car*2)%5;
        if(rider!==0) {
          const seat = u+(rider%2 ? 1:2);
          rect(seat,y+8,2,2,rider===4 ? 0x803646 : plum);
          rect(seat-1,y+10,4,1,ink);
          if(rider===3)rect(seat,y+7,1,1,plum);
          if(rider===2)rect(seat-1,y+9,1,1,0xb35434);
        } else rect(u+1,y+9,2,2,amber,0,23);
      }
      if(car===0) {
        rect(x+15,y+8,1,3,amber,0,56);
        rect(x+16,y+10,1,1,pearl,0,39);
        rect(x+18,y+9,3,1,pearl,0,52);
      }
      if(car===1) {
        rect(x+16,y+7,5,1,plum);
        rect(x+17,y+6,3,1,plum);
        rect(x+38,y+9,3,2,navy);
        rect(x+38,y+8,1,1,navy);
        rect(x+40,y+8,1,1,navy);
      }
      if(car===2) {
        rect(x+24,y+9,3,2,cyan,0,40);
        rect(x+32,y+7,1,1,plum);
      }
      rect(x+22,y+14,9,1,plum);
      rect(x+23,y+13,7,1,pearl,0,50);
      rect(x+25,y+12,3,4,navy);
      rect(x+26,y+13,1,2,gold,0,105);
      if(car!==2) {
        rect(x+45,y+6,1,8,0xd66a52,0,16);
        rect(x+48,y+7,1,8,0x524463);
      }
    }
    const x=left+144,y=top;
    rect(x,y+3,9,14,red,1,39);
    rect(x,y+5,9,8,0xfcd297,0,47);
    rect(x,y+5,8,7,ink);
    rect(x+1,y+6,6,5,0x186c85,0,24);
    line(x+6,y+6,x+2,y+10,0x5ec3d4,0,42);
    rect(x+1,y+3,5,1,gold,0,80);
    rect(x+1,y+2,5,1,navy);
    rect(x+3,y+14,5,2,plum);
    rect(x+4,y+14,3,1,gold,0,44);
    rect(x+9,y+8,1,9,red,0,41);
    rect(x+7,y+16,3,1,ice,0,105);
    rect(x+6,y+13,3,2,pearl,0,156);
    rect(x+1,y+13,2,2,pearl,0,120);
    rect(x,y+17,10,1,ink);
    rect(x+2,y+18,6,1,0x993853);
    rect(x+5,y+19,6,1,navy);
  };
  rect(0,82,width,30,ink);
  rollingStock(7,87);
}
const app = await createApp({
  canvas: globalThis.document.getElementById('view'), width, height, seed: 319, rendererOptions: { depth: stack.depth },
  scenes: { main: app => ({
    camera: { x: 0, y: 0 },
    enter() {
      const layers = bakeScene({ seed: 319, layers: stack.layers, size: [width, height], view: [width, height],
        stages: [{ name: 'Cape Light', paint: draw }] });
      app.renderer.setEnvironment(environment);
      app.renderer.preloadPalette('cape');
      app.setLayers(layers);
    },
    render(renderer) { for (const light of lamps) renderer.addLight(light); },
  }) },
  initial: 'main',
});
app.start();
globalThis.sceneReady = true;
