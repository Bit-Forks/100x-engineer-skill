// Friday, 17:00. An original Pixelcore scene for 100x.
import { createApp, setFrame, withUrlEnv, bakeScene, layerStack, buildPalette, registerPalette, hexToLinear, mergeEnv, keyLight, paintSurface, shapeRect, shapePoly, shapeEllipse, formFlat, formPlane, formRound, formBevel, bakeReflection, bakeOcclusion } from './engine/pixelcore.js';
const W=320,H=160;
setFrame(W,H);
const colors='040821 080f2b 10183e 162353 23316a 324884 465ea3 738dcc 9eaff2 385397 292657 433677 76528b a86a99 1c182e 2d203a 4f2843 7f3246 b84151 ce2948 e34a55 ff6862 ff9781 653737 9c4938 c86b38 ef974d ffc568 ffe79e fff2d7 fffff4 09203b 123858 155174 15779a 199fae 41cbd1 8bf6f1 d3ffff 123344 195258 288579 65b28a a8d281 5f4472 a35d78 e47b93 ffafbf e2caaf bb998c 75596b'.split(' ').map(s=>parseInt(s,16));
registerPalette('friday',buildPalette({colors}));
const stack=layerStack({planes:[{name:'mid',z:.78},{name:'far',z:.92}],near:1,haze:{color:[.016,.039,.14],near:[.005,.01,.05],to:.12}});
const env=withUrlEnv(stack.apply(mergeEnv({
 palette:'friday', sky:{top:[.004,.012,.06],bottom:[.12,.15,.4]},
 ambient:{near:[.08,.10,.26],far:[.17,.19,.42]},
 sun:{color:[.39,.58,.98],intensity:.64,cast:{floor:.2,floorFar:.52}},
 gi:{sky:[.05,.08,.2],skyBelow:.1,emissiveGain:.54},
 bloom:{threshold:.87,intensity:.75,radius:4,halo:0,glow:{gain:1.0,radius:5,window:6}},
 lights:{k:.93,wobble:0,dither:0},grade:{dither:0,ditherFar:0},toe:[.002,.004,.016,5],litClamp:.97,emissiveGain:.64,
},keyLight({azimuth:123,elevation:42}))));
const lamps=[
 [210,75,0xffac50,1.04,34],[253,75,0xffa94c,1.08,34],[230,101,0xffce52,.31,38,true],
 [241,30,0x12d5ff,.46,44,true],[180,85,0x3be4ff,.6,32,true],[291,86,0xff4873,.56,26,true],
 [187,49,0x00dffe,.43,20,true],[285,48,0x00e1ff,.43,20,true],
 [236,137,0xff9a5c,.32,47,true],[163,125,0x058fff,.36,30,true],[160,103,0x05dfff,.51,33,true]
].map(([x,y,c,intensity,radius,soft],i)=>({x,y,color:hexToLinear(c),radius,intensity,soft,kind:'point',name:'shop'+i}));
function draw({layers}){
 let pb=layers.far,z=.92,n=40271;
 const rand=limit=>{n=(Math.imul(1664525,n)+1013904223)>>>0;return Math.floor(n/4294967296*limit)};
 const flat=formFlat(),tile=formPlane({pitch:62}),shiny={gloss:.5},ink={unlit:true};
 function paint(shape,c,model=0,e=0,light){
   const f=model===0?flat:typeof model==='number'?formBevel(shape,{width:model}):model;
   paintSurface(pb,shape,f,{ramp:[c],body:0,occ:0,emis:e,light},{z,ztest:false});
 }
 const r=(x,y,w,h,...a)=>paint(shapeRect(x,y,w,h),...a);
 const o=(x,y,w,h,...a)=>paint(shapeEllipse(x,y,w,h),...a);
 const q=(p,...a)=>paint(shapePoly(p),...a);
 const tube=(x,y,w,h,c,emit=0)=>r(x,y,w,h,c,formRound({of:'cylinder',box:[x,y,w,h]}),emit,shiny);
 function line(x,y,X,Y,...a){
   const steps=Math.max(Math.abs(X-x),Math.abs(Y-y),1);
   for(let i=0;i<=steps;i++)r(Math.round(x+(X-x)*i/steps),Math.round(y+(Y-y)*i/steps),1,1,...a);
 }
 const black=0x070b21,iron=0x162448,blue=0x2e5493,aqua=0x56e9ff,ice=0xbffaff,warm=0xffc867,bulb=0xffefb5,red=0xf92846,cream=0xffe6bc,brass=0xc67b39,plum=0x3d203e,wood=0x8e4241;
 // Across the river, rooftop machinery above the cloud deck.
 for(let i=0;i<8;i++)r(0,i*12,W,13,[0x070d33,0x111941,0x1f2c65,0x38477d,0x565291,0x7d568f,0xbb7299,0xffa284][i],0,0,ink);
 for(let i=0;i<42;i++){
   const x=rand(344)-24,y=rand(74),w=rand(40)+6;
   for(let j=0;j<3;j++)r(x+rand(14),y+j*2,w-rand(6),2+j, y<29?0x202968:0x563f86,0,0,ink);
 }
 q([17,35,32,31,38,31,46,26,60,24,71,29,76,29,83,32,99,34,87,36,64,35,47,38,29,36],0x38357d,0,0,ink);
 r(30,34,15,1,0x465ea3,0,0,ink);r(45,28,12,1,0x394580,0,0,ink);
 o(161,28,12,12,0xffddb4,0,34,ink);o(166,24,11,11,0x192656,0,0,ink);
 r(140,32,20,1,0x222e6a,0,0,ink);r(150,33,13,1,0x222e6a,0,0,ink);
 for(let i=0;i<45;i++){let x=rand(320),y=rand(48);r(x,y,1,1,rand(3)?0x6c85c8:ice,0,16,ink);}
 function towers(base,depth){
   for(let x=-3;x<W;){
     const y=base+rand(37),w=7+rand(16),c=depth?0x111737:0x394d95;
     r(x,y,w,150-y,c,1);r(x+3,y-3,w-6,5,c);
     if(rand(2)){r(x+4,y-8,1,7,c);r(x+4,y-9,1,1,red,0,75);}
     r(x+w-4,y+1,4,125-y,depth?iron:0x22316b);
     for(let j=y+4;j<127;j+=4)for(let k=x+2;k<x+w-4;k+=4)
       if(rand(7)<3)r(k,j,2,rand(2)+1,[0x508ac9,0x8879ad,0x60bced,0xf3927f][rand(4)],0,16);
     x+=w+1;
   }
 }
 towers(46,0);pb=layers.mid;z=.78;towers(73,1);
 for(const x of [133,313]){
   r(x-1,16,3,118,iron,1);r(x-7,25,16,2,iron);r(x-6,20,14,2,iron);
   for(let j=0;j<3;j++){r(x-5+j*5,18,2,3,blue);r(x-5+j*5,23,2,3,iron);}
 }
 function wire(x1,y1,x2,y2,bow,c=black){
   let prev=y1;
   for(let x=x1+1;x<=x2;x++){const f=(x-x1)/(x2-x1),y=Math.round(y1+(y2-y1)*f+bow*4*f*(1-f));line(x-1,prev,x,y,c);prev=y;}
 }
 wire(31,-4,133,18,18);wire(57,-8,133,22,12);wire(133,18,207,0,4);wire(133,23,209,-6,6);wire(228,0,313,22,22);wire(244,-4,313,18,14);
 // Brass rooftop water tower and a suspended maintenance platform.
 q([103,63,113,58,122,63],iron);tube(105,63,15,12,0x35467c);
 for(let i=0;i<3;i++)r(104,64+4*i,17,1,black);
 for(let i=0;i<2;i++)r(106+11*i,74,2,12,iron);
 line(106,74,117,84,iron);line(117,74,106,84,iron);
 // Trees break up the gaps between lit windows.
 for(let i=0;i<80;i++){
   const x=rand(320),y=125-rand(12);o(x,y,rand(6)+4,rand(7)+3,rand(2)?0x11325b:0x0b1639,1);
 }
 pb=layers.surface;z=.57;
 r(0,128,W,32,0x243559,tile,0,{reflect:.75,gloss:.5});
 for(let j=0;j<4;j++)for(let x=(j%2)*14-28;x<330;x+=28){
   r(x,135+6*j,27,5,[0x151f45,0x293d63,0x1e2c56][rand(3)],tile);
   r(x,135+6*j,27,1,black);line(x,135+j*6,x+(x-160>>5),140+j*6,iron);
 }
 r(0,126,W,8,iron,tile);r(0,133,W,2,black);
 for(let i=0;i<100;i++)r(rand(W),136+rand(24),rand(14)+1,1,rand(3)?0x17274f:blue,tile);
 // Canal railings
 for(let x=6;x<174;x+=14){
   tube(x,106,3,22,iron);r(x-1,106,5,2,blue);
   for (let k=4;k<=12;k+=4) r(x+k,111,1,15,black);
 }
 r(0,108,177,3,black);r(0,108,177,1,blue);r(0,123,177,2,black);
 // Train lights glimpsed between the slats.
 r(45,101,129,4,0x17284a);r(98,102,78,1,0x467aca,0,35);
 for(let i=0;i<16;i++){const x=93+i*5;r(x,99,3,2,i%5?0xffac66:0x648cce,0,52);}
 r(92,98,79,1,blue);r(92,103,79,1,iron);
 r(131,105,4,23,black);r(130,100,6,9,blue,1);r(130,105,6,2,warm,0,45);
 // Upper story. Stepped tiles, iron railing, water tank, aerial and pipe.
 r(189,19,107,49,0x33244b,1);r(184,17,115,4,iron,1);
 for(const x of [194,205,269,280]){
   r(x,22,9,14,black);r(x+1,23,7,10,rand(2)?0x5c4681:0xfe9253,0,14);r(x+4,23,1,12,iron);r(x,27,9,1,iron);
 }
 for(let x=187;x<296;x+=4)r(x,29,1,7,iron);
 r(185,28,112,1,blue);r(185,29,112,1,black);r(184,34,115,2,iron);
 tube(263,8,17,10,0x465984);o(271,8,9,2,blue);r(263,11,17,1,iron);r(263,16,17,1,iron);
 r(201,0,1,18,iron);r(194,4,16,1,iron);r(197,8,12,1,iron);
 for(let i=0;i<5;i++)r(194+i*4,2,1,4,iron);
 tube(285,6,5,12,blue);r(284,6,7,2,iron);r(284,10,7,1,iron);
 r(180,35,124,94,0x203654,2);
 for(let j=0;j<3;j++)for(let i=0;i<20;i++)r(183+i*6,36+3*j,6,3,[0x31558e,0x2d3d72,0x20335e][rand(3)],1);
 r(177,43,130,5,black,1);r(176,42,132,2,blue,1);r(178,44,128,1,aqua,0,76);
 r(181,48,121,82,0x153156,1);r(186,61,111,68,black,1);r(189,63,80,62,0xc97948,2);
 // A brass arch and the red leather chair.
 z=.53;
 for(let y=68;y<119;y+=5)for(let x=190+(y%2)*4;x<264;x+=9)
   r(x,y,8,4,[0xad5841,0xc47555,0xd18c60,0xa05d53][rand(4)],1);
 r(191,102,77,18,wood,1);r(191,104,77,1,brass);
 for(let x=194;x<265;x+=9)r(x,106,7,12,0x722e37,1);
 o(230,88,18,20,plum,1);o(230,87,17,19,brass,1,12);o(230,87,15,17,0xfec96b,1,26);
 o(230,87,14,16,0x225472,1,0,shiny);
 q([218,84,224,74,232,72,218,92],0x65999c);
 q([222,95,239,75,241,78,225,98],0xb8c896);
 r(211,99,37,2,0xffffbc,0,76);r(209,101,41,3,wood,1);
 // Brass rim and wooden cabinet doors
 for(let i=0;i<11;i++){
   const a=Math.PI+(i+.5)*Math.PI/11;
   r(Math.round(230+15*Math.cos(a)),Math.round(87+17*Math.sin(a)),1,2,bulb,0,90);
 }
 for(let x of [193,201,253,261]){r(x,105,5,12,plum);r(x+1,106,3,9,wood,1);r(x+2,107,2,1,bulb,0,23);}
 // Glassware, pomade and shaving brushes.
 function bottle(x,y,w,h,c){
   r(x+1,y-h-2,w-2,3,plum);tube(x,y-h,w,h,c);r(x,y-3,w,2,cream,0,15);
 }
 for(const x of [192,250])for(let i=0;i<3;i++){
   const y=81+i*10;r(x,y,16,2,0x361736);r(x,y+2,16,1,wood);r(x,y-1,16,1,brass);
   for(let k=0;k<3;k++)bottle(x+k*5+1,y-1,4,3+rand(4),[0x1f555b,0x356390,0x933640,0xd88b49][rand(4)]);
 }
 for(const x of [210,251]){
  r(x,61,1,12,plum);o(x,74,3,3,bulb,0,121);q([x-6,74,x-2,69,x+2,69,x+6,74],0x873331,1);
  r(x-6,73,12,1,bulb,0,108);r(x-3,72,5,1,brass);r(x-1,69,2,2,plum);r(x-1,66,2,3,black);
 }
 r(190,118,79,8,0x955142,tile);for(let i=0;i<10;i++)r(190+i*8,119,4,2,0xdd9759,tile);
 z=.43;
 function chair(){
  o(230,121,17,2,plum);o(230,120,12,2,0x9a99ae,1,7,shiny);r(220,119,20,1,cream);
  tube(227,109,6,10,0xa6c6d6);r(224,116,12,2,0x44597e,1);
  r(226,86,8,5,iron);r(223,82,14,6,0x842238,2);r(225,82,10,1,0xff9776);
  q([216,107,215,93,217,89,242,89,245,92,244,107],0x5d1a32,1);
  r(217,90,26,15,red,3);r(221,91,18,13,0x901538,2);
  for(let i=0;i<4;i++){r(223+i*4,92,2,10,0xe62638,1);r(223+i*4,96,1,1,plum);}
  r(216,104,28,7,0x571328,2);r(217,104,26,4,red,1);
  for(const x of [213,244]){
   tube(x,102,3,8,0xc4c5d3);r(x-1,99,5,5,plum,1);r(x-1,99,5,2,0xe04a42,1);r(x-1,104,5,1,cream);
  }
  r(222,110,16,3,iron,1);r(222,110,16,1,brass);r(212,109,4,1,plum);r(244,109,4,1,plum);
  // Welt, studded corners and nicked chrome.
  r(216,91,1,9,plum);r(243,91,1,9,plum);
  r(218,89,23,1,0xff805e,0,36);r(219,90,9,1,cream,0,17);
  r(223,83,1,4,brass);r(225,82,9,1,0xff9967,0,42);
  r(217,103,26,1,0x5d1a26);r(217,104,26,1,0xff6a4e,0,33);
  r(217,108,26,1,0x5c1231);
  for(const x of [213,244]){
   r(x-1,100,5,1,0xff8653,0,28);r(x-1,102,5,1,black);
   r(x,104,1,5,cream,0,50);r(x+2,104,1,6,0x321f42);r(x+1,105,1,1,black);
  }
  r(227,113,1,4,cream,0,40);r(231,113,2,4,iron);
  r(221,119,4,1,bulb,0,66);r(234,119,4,1,bulb,0,66);
 }
 chair();
 // Sliding door, brass knob and hanging sign.
 z=.41;
 r(270,63,26,65,0x732f39,1);r(272,66,21,59,brass,1);r(273,67,19,57,wood,1);
 r(274,69,17,36,plum);r(275,70,15,34,0x286080,1,0,shiny);
 q([275,79,284,70,289,70,275,86],0x64b7bc,0,12);q([275,97,290,82,290,85,275,100],blue);
 r(275,108,15,13,plum,1);r(276,109,13,11,wood,2);r(289,99,2,7,bulb,1,33);
 line(276,86,282,80,iron);line(282,80,288,86,iron);
 r(275,84,15,10,black);r(276,85,13,8,black);r(277,86,11,6,red,0,48);r(278,87,9,4,plum);
 r(278,87,9,4,0x122254);r(277,87,1,4,red,0,55);r(287,87,1,4,red,0,55);
 for(let i=0;i<4;i++){r(279+i*2,88,1,2,0xffccb9,0,89);}
 r(275,70,15,10,iron);line(279,72,285,77,bulb,0,56);line(285,72,279,77,bulb,0,56);
 for(const x of [279,286]){o(x,77,2,2,warm,0,46);r(x-1,76,2,2,iron);}
 r(275,80,15,1,brass);
 for(const x of [181,267,295]){
   tube(x,62,5,65,0x406283);r(x,64,1,59,0x5bb4c9,0,11);r(x+4,65,1,58,plum);
   r(x-1,120,7,7,iron,1);r(x-1,118,7,2,brass,1);r(x-1,66,7,3,wood,1);
 }
 r(189,124,78,3,brass,1);r(188,126,80,2,iron);r(177,128,127,3,blue,1);r(177,130,127,2,black);
 r(269,126,29,3,0x907c80,1);r(267,129,33,3,0x594965,1);r(266,132,35,2,0xa68679);
 r(189,68,1,55,0xd58455,0,37);r(265,68,1,55,0x853032);r(187,123,80,1,cream,0,60);r(190,127,76,1,red,0,50);
 // Folded canvas. A narrower scallop at the ends than in the middle.
 z=.39;
 r(178,50,126,17,plum);
 for(let i=0;i<17;i++){
  const x=172+i*8,u=180+i*7,y=61;
  const c=i%2?0xffdc99:0xcc1838;
  q([u,47,u+7,47,x+8,y,x,y],c,formPlane({pitch:27}),10);
  q([x,y,x+8,y,x+8,y+3,x+6,y+5,x+2,y+5,x,y+3],i%2?0xfab581:0x9a1f3a,1);
  r(x+1,y,6,1,i%2?bulb:0xfe605d,0,28);
  r(x+2,65,4,1,i%2?brass:red,0,16);
  line(u+1,49,x+1,60,i%2?cream:0xff614b,0,28);
  r(x,61,1,3,0x4c1632);r(x+1,64,6,1,i%2?0xc47755:0x831337);
  r(x+2,66,4,1,0x401532);
 }
 r(178,46,124,2,0x1d254e);r(178,46,124,1,0x70fded,0,70);
 // Fluted striped glass column.
 line(174,49,188,49,iron);r(171,96,12,3,black);r(169,67,15,3,black);
 tube(167,70,10,26,ice,35);
 for(let y=70;y<96;y++)for(let x=167;x<177;x++){
  const m=(x+y)%12;
  if(m<4 || (m>=6&&m<10)) r(x,y,1,1,m<4?red:blue,0,48);
 }
 r(167,70,1,26,iron);r(168,70,1,26,ice,0,67);r(175,70,1,26,iron);r(170,70,1,26,cream,0,55);
 for(const y of [65,96]){r(166,y,12,5,iron,1);r(166,y+1,12,1,ice,0,65);r(168,y+4,8,1,brass);}
 r(165,69,2,28,black);r(177,69,1,28,black);o(172,64,4,3,ice,1,102);o(172,101,4,2,blue,1);
 // The shop's sign. The original studio mask is printed in the clear center at export.
 for(const x of [205,275]){r(x-1,30,3,14,black);r(x,30,1,14,aqua,0,48);}
 r(191,31,100,10,black,1);r(191,33,100,1,aqua,0,111);r(195,37,92,1,aqua,0,84);
 for(const x of [188,294])o(x,34,2,2,ice,0,120);
 for(const [rad,c,e] of [[26,black,0],[25,0x294375,0],[24,aqua,95],[23,blue,30],[22,black,0],[20,brass,70],[19,0x061232,0]]){
   o(241,36,rad,rad,c,0,e,ink);
 }
 for(let i=0;i<32;i++){
  const angle=i*Math.PI/16;r(Math.round(240.5+21*Math.cos(angle)),Math.round(35.5+21*Math.sin(angle)),1,1,bulb,0,100);
 }
 function plant(x,y,s){
  for(let i=0;i<s;i++){
   const h=rand(s)+6,dx=rand(s)-s/2;
   line(x,y,x+dx,y-h,0x134247);
   q([x,y,x+dx-2,y-h+5,x+dx,y-h,x+dx+2,y-h+3], [0x1e8e78,0x339777,0x156858,0x175c5a][rand(4)],1);
  }
  q([x-6,y,x+6,y,x+4,y+9,x-4,y+9],0xc1513e,1);
  r(x-6,y,12,3,0xec8254,1);r(x-5,y+4,10,1,brass,0,26);
 }
 plant(185,124,14);plant(302,122,20);plant(291,123,10);
 for(let i=0;i<5;i++){
   let x=[177,180,302,305,308][i],len=rand(16)+10;
   for(let j=0;j<len;j+=2){
    let dx=x+Math.round(Math.sin(j*.35)*2);
    r(dx,40+j,1,3,0x294e53);
    o(dx+(j%4?2:-2),41+j,2,2,[0x1b8c76,0x256a6d,0x62a674][rand(3)],1);
   }
 }
 // Folded paper on the bench.
 r(136,114,15,8,0x472750,1);r(135,116,17,1,blue);r(135,119,17,1,blue);
 r(136,122,16,2,black);r(136,124,2,5,iron);r(149,124,2,5,iron);
 r(137,121,8,2,0xa0acd6);r(138,121,4,1,0x475681);
 // Umbrella stand and curved handles by the door.
 tube(264,116,6,9,0x3e4561);r(264,117,6,1,bulb,0,27);r(264,123,6,1,brass);
 for(const x of [265,268]){r(x,111,1,6,plum);r(x-1,110,2,1,0x56263a);r(x-2,111,1,2,brass);}
 // Wet road, catches broad marks in broken strokes.
 bakeOcclusion(pb);
 bakeReflection(pb,pb,{line:134,x:0,y:134,w:W,h:26,stretch:3.9,jitter:5,smear:.38,gap:.48,emis:.7,
   keep:(x,y)=>Math.sin(x*.15+y*6)>.3 || (y%5 && x>167&&x<304),tone:c=>((c&0xfefefe)>>1)+0x080d23});
 for(let i=0;i<76;i++)r(135+rand(178),134+rand(26),2+rand(18),1,rand(3)?iron:0x293d66,tile);
 for(const x of [174,209,231,256,282])for(let i=0;i<8;i++){
   let y=134+rand(25);
   r(x-9+rand(14),y,2+rand(9),1,x===174?aqua:x===282?red:warm,0,rand(61)+12);
 }
 pb=layers.fore;z=.22;
 // Stray leaves and puddle accents along the curb.
 for(let i=0;i<13;i++){
   let x=rand(110)+154,y=rand(12)+135;
   r(x,y,rand(6)+1,1,0x50659a,0,0,ink);
 }
 for(let x of [165,197,245,273,308]){
  let y=rand(9)+146;
  r(x-1,y,4,1,blue,0,0,ink);r(x-3,y+1,2,1,0x4e68a5,0,0,ink);
  r(x+3,y+1,2,1,blue,0,0,ink);r(x-1,y+2,4,1,0x457193,0,0,ink);
 }
 // The shop cat watches the door from the kerb.
 const fur=0x060b22;
 q([147,132,148,121,153,115,152,108,156,111,160,110,164,107,164,116,161,119,162,131],fur,0,0,ink);
 o(153,129,7,6,fur,0,0,ink);r(154,132,10,2,fur,0,0,ink);
 for(let i=0;i<19;i++){const t=i/18;o(Math.round(149-15*t),Math.round(132+3*Math.sin(t*4)-4*t*t*t),2,1.5,fur,0,0,ink);}
 r(157,114,2,1,bulb,0,85,ink);r(161,114,2,1,bulb,0,90,ink);
 line(161,120,161,126,0x4275a2,0,0,ink);line(148,122,152,117,blue,0,0,ink);
 line(159,111,163,108,0x5ca7dc,0,0,ink);line(163,108,163,115,0x467cbb,0,0,ink);r(162,116,1,2,0x5da2dc,0,0,ink);
 r(149,129,1,1,blue,0,0,ink);r(146,131,3,1,blue,0,0,ink);
 r(155,119,6,1,red,0,14,ink);r(160,120,1,2,bulb,0,50,ink);
 for(let x=0;x<320;x+=16){r(x,157+rand(3),15,4,0x091432,0,0,ink);}
}
const app=await createApp({canvas:globalThis.document.getElementById('view'),width:W,height:H,
 seed:31415,rendererOptions:{depth:stack.depth},scenes:{main:app=>({
 camera:{x:0,y:0},
 enter(){const baked=bakeScene({seed:31415,layers:stack.layers,size:[W,H],view:[W,H],stages:[{name:'Friday',paint:draw}]});
 app.renderer.setEnvironment(env);app.renderer.preloadPalette('friday');app.setLayers(baked);},
 render(r){for(const light of lamps)r.addLight(light);}
})},initial:'main'});
app.start();
