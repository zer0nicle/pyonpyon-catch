/** 円と円の当たり判定 */

export function circlesOverlap(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const r = a.r + b.r;
  return dx * dx + dy * dy <= r * r;
}

/** プレイヤー（単一円 or 複数円）とアイテム円の判定 */
export function playerHitsItem(player, item) {
  if (!player || !item) return false;
  const circles =
    player.hitCircles && player.hitCircles.length > 0
      ? player.hitCircles
      : [{ x: player.x, y: player.y, r: player.r }];
  const itemCircle = { x: item.x, y: item.y, r: item.r };
  for (const c of circles) {
    if (circlesOverlap(c, itemCircle)) return true;
  }
  return false;
}
