// Approximate reference points for the province selector, on a national outline.
const points = {
  aceh:[96,4.6], sumut:[98.7,2.5], sumbar:[100.5,-.9], riau:[101.8,.8],
  jambi:[103,-1.6], sumsel:[104,-3.2], bengkulu:[102.4,-3.7], lampung:[105,-5.1],
  babel:[106.4,-2.3], kepri:[104.6,1.8], banten:[106,-6.3], jakarta:[107,-5.95],
  jabar:[107.6,-6.9], jateng:[109.8,-7.05], diy:[110.5,-8], jatim:[112.6,-7.5],
  bali:[115.1,-8.4], ntb:[117.7,-8.6], ntt:[122.5,-9], kalbar:[110.1,.2],
  kalteng:[113.4,-1.6], kalsel:[115.2,-2.9], kaltim:[117,-.35], kaltara:[116.6,3.1],
  sulbar:[119.2,-2.7], sulsel:[120.1,-4.6], sulteng:[121.2,-1.2], sultra:[122.7,-4.05],
  gorontalo:[122.8,.7], sulut:[124.9,1.4], malut:[127.8,.9], maluku:[129.1,-3.5],
  papbar_daya:[131.2,-.9], papbar:[133.9,-1.8], pap_tengah:[136.2,-3.4],
  pap_peg:[139.2,-4.25], papua:[140.15,-2.25], pap_sel:[139.6,-7.2],
};

export function mapPoint(id) {
  const point = points[id];
  if (!point) return null;
  const [longitude, latitude] = point;
  return [(longitude - 94) * 12 / 576 * 100, (7 - latitude) * 12 / 224 * 100];
}
