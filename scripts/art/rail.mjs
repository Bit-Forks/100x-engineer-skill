// Make a scalable illustration from the approved, indexed Pixelcore frame.
// The landscape stays at rest and the running gear stays on the rail at y52.
import { frame } from './pixels.mjs';
import { strokeArt } from './strokes.mjs';

const coast = frame('night-shift', 240, 112, strokeArt);
export const description = 'A red train crosses a moonlit bay beside a striped lighthouse';

function trainProfile() {
  const box = (x,y,w,h) => `M${x} ${y}h${w}v${h}h-${w}z`;
  let outline = box(4,15,146,2);
  for (const x of [0,50,100]) {
    outline += box(x+1,3,46,14) + box(x+2,2,43,1) + box(x+3,17,42,2) + box(x+14,19,20,1);
    for (const vent of [6,27]) outline += box(x+vent+1,0,7,1) + box(x+vent,1,9,2);
    for (const wheel of [7,12,35,40]) outline += box(x+wheel-2,18,4,3);
    if (x<100) outline += box(x+47,6,3,10);
  }
  outline += box(144,3,9,15) + box(145,2,5,1) + box(153,8,1,10) + box(146,18,6,1) + box(149,19,6,1);
  return outline;
}

const motion = `<style>@media(prefers-reduced-motion:no-preference){
.run{animation:crossing 16s steps(256,end) infinite}
.flare{animation:cycle 8s steps(4,end) infinite}
.ripple{animation:shimmer 4s steps(4,end) infinite}
.lids{animation:blink 16s steps(1,end) infinite}
@keyframes crossing{from{transform:translateX(0)}to{transform:translateX(256px)}}
@keyframes cycle{0%,52%,80%,100%{opacity:0}60%,71%{opacity:.42}}
@keyframes shimmer{0%,48%,100%{opacity:0}28%{opacity:.72}73%{opacity:.36}}
@keyframes blink{0%,18%,19%,82%,83%,100%{opacity:0}18.2%,82.2%{opacity:1}}
}</style>
`;

// An SVG displayed as an image can miss its embedding page's motion setting.
// Supply a separate source without any keyframes for the picture element.
export function rail({ still = false } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="280" viewBox="0 0 240 80" role="img" aria-labelledby="t d"><!--github-readmes-->
<title id="t">The Night Shift</title><desc id="d">${description}</desc>
${still ? '' : motion}<defs><clipPath id="ticket"><rect width="240" height="80" rx="5"/></clipPath>
<clipPath id="profile"><path d="${trainProfile()}"/></clipPath>
<g id="express"><g clip-path="url(#profile)">${coast(7,87,155,21)}</g>
<path fill="#ffb267" opacity=".35" d="M153 13h8v-1h6v-1h6v7h-5v-1h-8v-1h-7z"/>
<path fill="#ffe1a0" opacity=".55" d="M153 13h9v2h-9z"/><path fill="#fffada" d="M150 13h3v2h-3z"/></g></defs>
<g clip-path="url(#ticket)">${coast(0,0,240,80)}
<g opacity="0" class="flare" fill="#ffefae"><path d="M197 16h23v1h-23zM206 14h5v5h-5z"/><path opacity=".6" d="M182 15h22v3h-22zM167 14h15v5h-15z"/></g>
<path opacity="0" class="ripple" fill="#bffbff" d="M84 68h5v1h-5zM91 72h5v1h-5zM79 78h8v1h-8zM53 75h4v1h-4zM136 68h5v1h-5zM175 71h3v1h-3z"/>
<path opacity="0" class="lids" fill="#060e2e" d="M208 65h1v1h-1zM211 65h1v1h-1z"/>
<g transform="translate(17 31)"><g class="run"><use href="#express" x="-256"/><use href="#express"/></g></g>
</g><rect x=".3" y=".3" width="239.4" height="79.4" rx="5" stroke="#3965a7" stroke-width=".6" fill="none"/></svg>
`;
}
