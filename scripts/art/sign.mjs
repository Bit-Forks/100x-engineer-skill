import { studioMark } from '../../../github-readmes-system/src/studio/marks.mjs';

// The face overlaps the ring. Lower it enough to clear the top of the
// storefront crop, with a dark pixel outline over the striped awning.
export function sign() {
  const logo = studioMark('100x', {palette: 'original'});
  const outline = logo.svg.match(/<path [^>]*d="(M[^"]+?z)/)?.[1];
  if (!outline) throw new Error('Review the studio mask silhouette');
  return '<g id="shop-sign"><circle cx="241" cy="36" r="24" fill="none" stroke="#52c6f4" stroke-width=".65"/>' +
    '<g transform="translate(241 44) scale(.64) translate(' + (-logo.width / 2) + ' ' + (-logo.height / 2) + ')">' +
    '<path fill="#070e29" stroke="#070e29" stroke-width="5" shape-rendering="crispEdges" d="' + outline + '"/>' +
    logo.svg + '</g></g>';
}
