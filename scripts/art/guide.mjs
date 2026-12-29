import { motif, panel } from './enamel.mjs';
import assert from 'node:assert/strict';

// Draw on a 32 × 32 grid. The same objects sit beside the phone copy
// and above the desktop copy. Each has a separate reflected highlight.
function sprite(n) {
  const ink = '#030a22', steel = '#5583bd', ice = '#abeaff', white = '#edffff';
  const red = '#fd5964', wine = '#982e54', gold = '#ffbc68', mint = '#73ffce';
  const r = (c,x,y,w,h) => '<rect fill="'+c+'" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'"/>';
  let s = r(ink,2,27,28,2)+r(steel,6,29,20,1)+r('#264b84',9,31,9,1);
  if (n === 0) {
    s += r(wine,6,5,21,23)+r(red,5,4,21,22)+r(gold,6,4,19,1)+r(steel,8,7,16,18)+r(white,8,6,15,18)
      + r(ink,11,3,10,5)+r(steel,12,2,8,5)+r(ice,13,2,6,2)+r(white,15,2,2,1);
    for(const y of [10,15,20]) s += r(steel,14,y,7,1)+r(ice,14,y+1,5,1)+r('#098f89',10,y,2,2);
    for(let i=0;i<10;i++) s += r(wine,19+i,22-i,3,3)+r(gold,19+i,21-i,2,2);
    s += r(ink,18,24,2,1)+r(red,28,12,3,3);
  } else if(n === 1) {
    s += r(steel,5,5,23,19)+r(ice,4,4,23,19)+r(white,5,4,21,1)+r(ink,6,6,19,15)
      +r('#104666',7,7,17,13)+r(mint,9,10,2,1)+r(mint,11,11,2,2)+r(mint,9,13,2,1)
      +r(mint,14,14,6,1)+r(steel,3,24,26,4)+r(ice,2,23,26,3)+r(white,3,23,24,1)+r(red,24,26,2,1);
    for(let i=5;i<23;i+=3) s+=r(steel,i,24,2,1);
  } else if(n === 2) {
    for(let i=0;i<11;i++) s+=r(wine,17+i,16+i,4,4)+r(red,17+i,16+i,3,2)+r(gold,17+i,16+i,2,1);
    for(const [radius,color] of [[10,ink],[9,gold],[8,white],[7,steel],[6,'#104666']]) {
      for(let y=-radius;y<=radius;y++) {
        const half=Math.floor(Math.sqrt(radius*radius-y*y+.5));
        s+=r(color,13-half,12+y,half*2+1,1);
      }
    }
    s+=motif('pass',8,7,.72)+r(white,6,8,2,3)+r(white,8,6,3,2);
  } else {
    for(const [x,y] of [[4,7],[20,21]]) {
      s+=r(steel,x,y,10,4)+r(ice,x,y,10,2);
    }
    s+='<path fill="'+mint+'" d="M8 3h12v2h4v2h2V4h3v10H19v-3h4V9h-3V7H8zM24 28H12v-2H8v-2H6v3H3V17h10v3H9v2h3v2h12z"/>'
      +motif('star',10,10,.86);
  }
  return '<g shape-rendering="crispEdges">'+s+'</g>';
}

function workflow(svg, small, still) {
  const [w,h] = small ? [400,468] : [840,229];
  const type = svg.match(/<text .*?<\/text>/g);
  assert.equal(type.length,8);
  const css = still ? '' : '<style>@media (prefers-reduced-motion: no-preference){@keyframes shine{0%,24%{opacity:1}25%,100%{opacity:.18}}.spark{animation:shine 8s steps(1) infinite}.s1{animation-delay:-6s}.s2{animation-delay:-4s}.s3{animation-delay:-2s}}</style>';
  let output = svg.slice(0,svg.indexOf('</desc>')+7)+css+'<style>text{font-family:system-ui,sans-serif;font-weight:600}.f1{font-weight:500}</style>'+panel(w,h);
  for(let i=0;i<4;i++) {
    const x=small?66:120+200*i, y=small?69+110*i:73;
    output+='<g transform="translate('+x+' '+y+')"><path fill="#102856" d="M-39-29h9v-9h58v8h10v57h-8v10h-60v-8h-9z"/>'
      +'<g transform="translate(-48 -48) scale(3)">'+sprite(i)+'</g>'
      +'<path class="spark s'+i+'" fill="#ffdb91" d="M35-43h3v6h6v3h-6v6h-3v-6h-6v-3h6zM-47 15h4v4h-4z"/></g>';
    if(i<3) output+=small?'<path stroke="#284374" d="M120 '+(124+i*110)+'h251"/>':'<path fill="#4a8fcb" d="M'+(215+200*i)+' 65h4v4h4v4h4v4h-4v4h-4v4h-4v-8h4v-4h-4z"/>';
    output+=type[i*2]+type[i*2+1];
  }
  return output+'</svg>';
}

export function guide(name, source) {
  const svg=source.replace(/@font-face\{[^}]+\}/g,'').replace(/font-family:"F\d",/g,'font-family:').replaceAll('lengthAdjust="spacing"','lengthAdjust="spacingAndGlyphs"');
  if(name.startsWith('cook.')) return workflow(svg,name.includes('.sm'),name.endsWith('.still'));
  if(name==='star') return svg.slice(0,svg.indexOf('</style>')+8)+'</defs>'+panel(400,64)
    +'<circle cx="99" cy="32" r="25" fill="#172f5b"/><g transform="translate(99 32)">'+motif('star',-14,-14,2)+'</g>'
    +svg.match(/<text .*?<\/text>/)[0]+'</svg>';
  const list = {asked:['calendar','user'],needed:['user','signal','security','key','phone','folder'],norules:['unknown','fail','warn']}[name];
  let index=0;
  const output=svg.replace(/<rect x="24.5" y="([\d.]+)" width="33".*?<\/g>/g,(_,y)=>motif(list[index++],27,Number(y)+2.5,2))
    .replace(/<g transform="translate\((40 78|40 228|289 29)\) scale[^>]+>.*?<\/g>/g,(_,pos)=>motif(pos==='40 78'?'fail':'pass',...pos.split(' '),pos.startsWith('40')?1.25:1))
    .replaceAll('#05236E','#0b1d49').replaceAll('#102758','#142c52');
  if(list) assert.equal(index,list.length);
  return output;
}
