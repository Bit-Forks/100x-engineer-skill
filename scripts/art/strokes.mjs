// Cover the grid one colour at a time, most common first. A stroke can
// cross a different colour only if that pixel will be painted later.
export function pixelStrokes(grid) {
  const width = grid[0].length, height = grid.length;
  const cells = grid.flat();
  const counts = new Map();
  for (const index of cells) counts.set(index, (counts.get(index) || 0) + 1);
  const order = [...counts.keys()].sort((a,b) => counts.get(b) - counts.get(a) || a - b);
  const rank = new Map(order.map((index, i) => [index, i]));
  const layer = cells.map(index => rank.get(index));
  const pending = new Uint8Array(cells.length).fill(1);
  const layers = [{ index:order[0], runs:[[0,0,width,height]] }];
  for (let i=1; i<order.length; i++) {
    // Each candidate holds just the cells it must cover, leaving gaps
    // wherever a colour higher in the stack can hide the brushstroke.
    const buckets = [];
    function scan(start, length, stride) {
      let run = [];
      for (let k=0; k<=length; k++) {
        const pos = start + stride*k;
        if (k === length || layer[pos] < i) {
          if (run.length) (buckets[run.length] ??= []).push(run);
          run = [];
        } else if (layer[pos] === i) run.push(pos);
      }
    }
    for (let x=0; x<width; x++) scan(x,height,width);
    for (let y=0; y<height; y++) scan(y*width,width,1);
    // Draw the longest remaining run first. Every cell starts in a row
    // and a column. Recount after the other axis paints an intersection.
    const runs = [];
    for (let n=buckets.length-1; n>0; n--) {
      for (const candidate of buckets[n] ?? []) {
        const cells = candidate.filter(pos => pending[pos]);
        if (!cells.length) continue;
        if (cells.length < n) {
          (buckets[cells.length] ??= []).push(cells);
          continue;
        }
        const start = cells[0], end = cells.at(-1);
        const x = start%width, y = Math.floor(start/width);
        runs.push([x, y, end%width-x+1, Math.floor(end/width)-y+1]);
        for (const pos of cells) pending[pos] = 0;
      }
    }
    layers.push({ index:order[i], runs });
  }
  return layers;
}

// Use a shared half-pixel translation for all strokes on the same axis.
// Pick the shorter move command at each position.
function stroke(color, runs, vertical) {
  if (!runs.length) return '';
  const shift = vertical ? '.5 0' : '0 .5';
  let path = '', x = 0, y = 0;
  runs.sort((a,b) => a[1]-b[1] || a[0]-b[0]);
  for (const [left, top, w, h] of runs) {
    const absolute = 'M' + left + ' ' + top;
    const relative = 'm' + (left-x) + (top < y ? '' : ' ') + (top-y);
    path += (relative.length < absolute.length ? relative : absolute) + (vertical ? 'v'+h : 'h'+w);
    x = left + (vertical ? 0 : w);
    y = top + (vertical ? h : 0);
  }
  return `<path transform="translate(${shift})" stroke="#${color}" d="${path}"/>`;
}

export function strokeArt(grid, palette) {
  const [base, ...layers] = pixelStrokes(grid);
  let svg = `<rect width="${grid[0].length}" height="${grid.length}" fill="#${palette[base.index]}"/>`;
  for (const { index, runs } of layers) {
    svg += stroke(palette[index], runs.filter(run => run[3] === 1), false);
    svg += stroke(palette[index], runs.filter(run => run[3] > 1), true);
  }
  // WebKit can extend a one-pixel stroke into its neighbour with crispEdges.
  return '<g shape-rendering="optimizeSpeed" fill="none">' + svg + '</g>';
}
