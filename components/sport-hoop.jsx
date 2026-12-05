// 농구 슛: side view, a hoop on a bracket that slides along the tower wall. Pull back and release to shoot.
function HP_background(S, L) {
  const C = S.C, bg = PW_canvas(L.bgW, L.bgH), x = bg.getContext('2d'), ox = L.ox, oy = L.oy, H = HoopPhysics;
  const wallTop = oy + 104, floor = oy + H.GROUND;
  PW_facade(x, S, L.bgW, wallTop, ox + 50, []);
  // the lawn between the wall and the court
  PW_rect(x, C.lawn, 0, wallTop, L.bgW, floor - wallTop);
  for (let y = wallTop + 3, k = 0; y < floor; y += 5 + k, k++) if (k & 1) PW_rect(x, C['lawn-light'], 0, y, L.bgW, 2 + (k >> 1));
  // court floor: paving with a chalk line under the shooter
  PW_walk(x, C, 0, floor, L.bgW, L.bgH - floor);
  PW_rect(x, C['stone-light'], 0, floor, L.bgW, 1);
  PW_rect(x, C.chalk, ox + 34, floor + 3, 2, 6);
  // the tower on the right: stone courses, a lit window, a roof
  const tx = ox + H.TOWER;
  PW_rect(x, C.outline, tx - 1, 0, L.bgW - tx + 1, floor);
  PW_rect(x, C.stone, tx, 0, L.bgW - tx, floor);
  for (let y = floor - 5, r = 0; y > 0; y -= 6, r++) {
    PW_rect(x, C['stone-dark'], tx, y, L.bgW - tx, 1);
    for (let xx = tx + 2 + (r & 1) * 4; xx < L.bgW; xx += 8) PW_rect(x, C['stone-dark'], xx, y + 1, 1, 5);
  }
  PW_rect(x, C['stone-light'], tx, 0, 1, floor);
  x.drawImage(S.furniture.window, tx + 2, oy + 28);
  PW_glow(x, C, tx + 4, oy + 145, 5);
  x.drawImage(S.furniture.wallLantern, tx + 2, oy + 142);
  return bg;
}

function HP_drawHoop(ctx, S, ox, oy, hx, hy, swish, calm) {
  const C = S.C, H = HoopPhysics, X = Math.round(ox + hx), Y = Math.round(oy + hy), tx = ox + H.TOWER;
  // bracket to the tower
  PW_rect(ctx, C.outline, X + 13, Y - 13, tx - X - 13, 3);
  PW_rect(ctx, C.iron, X + 13, Y - 12, tx - X - 13, 1);
  PW_line(ctx, C.iron, X + 14, Y - 2, tx - 1, Y - 12);
  // backboard (edge-on plank with a gold face)
  PW_rect(ctx, C.outline, X + 10, Y - 25, 5, 30);
  PW_rect(ctx, C.wood, X + 11, Y - 24, 3, 28);
  PW_rect(ctx, C.gold, X + 11, Y - 24, 1, 28);
  // net, stretched for a moment after a swish
  const st = swish && !calm ? 3 : 0;
  for (let i = 0; i <= 4; i++) {
    const top = X - 8 + i * 4, bot = X - 5 + i * 2.5;
    PW_line(ctx, C.net, top, Y + 1, Math.round(bot), Y + 10 + st);
  }
  for (const yy of [4, 7]) PW_rect(ctx, C.net, X - 7 + (yy >> 2), Y + yy + (yy === 7 ? st : 0), 15 - (yy >> 1), 1);
  // rim
  PW_rect(ctx, C.outline, X - 10, Y - 1, 21, 3);
  PW_rect(ctx, C['hoop-ball'], X - 9, Y, 19, 1);
}

const HOOP_SPORT = {
  id: 'hoop', name: '농구 슛', core: HoopPhysics, world: [120, 176], bias: 0.4,
  helpLabel: '시간 +10초',
  hint: '화면을 누른 채 뒤로 끌었다가 놓으면 던집니다',
  create: seed => HoopPhysics.create(seed),
  makeView: () => ({ aim: null, cheerUntil: 0, swishAt: -9, throwAt: -9 }),
  background: HP_background,
  down(v, s, p) { v.aim = { sx: p[0], sy: p[1], x: p[0], y: p[1] }; return null; },
  move(v, s, p) { if (v.aim) { v.aim.x = p[0]; v.aim.y = p[1]; } },
  up(v, s, p) {
    const a = v.aim;
    v.aim = null;
    if (!a || !HoopPhysics.ready(s)) return null;
    const r = n => Math.round(n * 10) / 10;
    const dx = r(p[0] - a.sx), dy = r(p[1] - a.sy);
    return HoopPhysics.velocityFrom(dx, dy) ? { type: 'shot', dx, dy } : null;
  },
  hud(s) {
    const left = Math.ceil(HoopPhysics.timeLeft(s) / SportKit.HZ), mult = Math.min(3, 1 + Math.floor((s.streak + 1) / 4));
    return {
      score: `${s.score}점`,
      status: `남은 시간 ${left}초 · 성공 ${s.makes} · 연속 ${s.streak}${mult > 1 ? ` (다음 x${mult})` : ''}`,
      canHelp: HoopPhysics.canHelp(s),
    };
  },
  react(v, s, t) {
    for (const e of s.events) {
      if (e.id <= v.lastEv) continue;
      v.lastEv = e.id;
      if (e.type === 'shoot') v.throwAt = t;
      else if (e.type === 'score') {
        const parts = [`+${e.points}`, e.swish ? '깔끔' : null, e.mult > 1 ? `연속 x${e.mult}` : null].filter(Boolean);
        v.pop(parts.join(' '), e.x, e.y - 10, 'gold');
        SH_fx(v, 'sparkle', e.x, e.y + 4, t);
        if (e.swish) v.swishAt = t;
        v.cheerUntil = t + 1.2;
        if (e.mult > 1 || e.swish) SH_fx(v, 'burst', e.x, e.y, t, { scale: 0.45 });
      } else if (e.type === 'rim' || e.type === 'board') SH_fx(v, 'sparkle', e.x, e.y, t);
      else if (e.type === 'miss' && e.near) v.pop('아깝다', e.x, e.y - 10, 'miss');
      else if (e.type === 'move') v.pop('골대가 움직여요', 80, 50, 'miss');
      else if (e.type === 'buzzer') { v.pop('종료', 60, 70, 'miss'); SH_shake(v, t); }
      else if (e.type === 'time') v.pop('+10초', 60, 30, 'gold');
    }
  },
  draw(ctx, S, L, s, v, t) {
    const C = S.C, H = HoopPhysics, ox = L.ox, oy = L.oy, tick = Math.floor(t * 5);
    PW_crowd(ctx, S, ox, oy + 104, 66, tick, t < v.cheerUntil, 9, 12, v.calm);
    ctx.drawImage(S.owl[tick % 11 === 0 ? 1 : 0], ox + H.TOWER + 1, oy + 40);
    const [hx, hy] = H.hoopAt(s);
    // the shooter: our student twice the size, arms up with the ball when one is ready
    const P = S.player, ready = H.ready(s), thrown = t - v.throwAt < 0.25;
    const sx = ox + 10, sy = oy + H.GROUND - 36;
    ctx.drawImage(ready || thrown ? P.hop : P.idle[v.calm ? 0 : (tick >> 1) & 1], sx, sy, 28, 36);
    if (ready) ctx.drawImage(S.hoopBall, Math.round(ox + H.HAND[0] - 4), Math.round(oy + H.HAND[1] - 4));
    const balls = s.spent.concat(s.ball ? [s.ball] : []);
    // balls behind the rim front, then the hoop, so a made ball drops through the net
    for (const b of balls) {
      const onFloor = b.y >= H.GROUND - H.R - 0.5 && Math.abs(b.vy) < 60;
      if (onFloor) ctx.drawImage(S.hoopBallSquash, Math.round(ox + b.x - 4), Math.round(oy + H.GROUND - 5));
      else ctx.drawImage(S.hoopBall, Math.round(ox + b.x - 4), Math.round(oy + b.y - 4));
    }
    HP_drawHoop(ctx, S, ox, oy, hx, hy, t - v.swishAt < 0.3, v.calm);
    // aim: pull line and the first stretch of the flight as dots
    const a = v.aim;
    if (a && ready) {
      const dx = a.x - a.sx, dy = a.y - a.sy;
      for (const [px, py] of H.preview(dx, dy)) PW_rect(ctx, C.sparkle, Math.round(ox + px), Math.round(oy + py), 1, 1);
      const len = Math.min(Math.hypot(dx, dy), H.MAX_PULL) / H.MAX_PULL;
      PW_rect(ctx, C.outline, sx + 6, sy - 6, 16, 3);
      PW_rect(ctx, len > 0.85 ? C.lantern : C.gold, sx + 7, sy - 5, Math.max(1, Math.round(len * 14)), 1);
    }
    if (H.timeLeft(s) < 10 * SportKit.HZ && s.phase === 'play' && (tick & 1)) PW_rect(ctx, C.lantern, ox + 2, oy + 2, 3, 3);
  },
  helped(v) { v.pop('+10초', 60, 30, 'gold'); },
  resultLines: r => [['성공', `${r.makes} / ${r.shots}`], ['깔끔하게 넣은 슛', `${r.swishes}`], ['가장 긴 연속', `${r.best}`]],
  scoreText: r => `${r.score}점`,
  bestText: v => (v == null ? '-' : `${v}점`),
  howto: '화면을 누른 채 뒤로 끌었다 놓아 던집니다. 앞쪽 점선이 처음 날아갈 길을 보여 줍니다. 60초 동안 한 골 2점, 림과 백보드에 닿지 않고 들어가면 1점 더, 네 골 연속부터 점수가 두 배, 여덟 골 연속부터 세 배입니다. 세 골마다 골대가 다른 높이와 거리로 옮겨 갑니다.',
  preview(ctx, S, t, w, h) {
    const C = S.C, u = (t % 2.4) / 1.2;
    PW_rect(ctx, C.sky, 0, 0, w, h);
    PW_rect(ctx, C.stone, 0, 22, w, h - 22);
    for (let y = 26; y < h; y += 5) PW_rect(ctx, C['stone-dark'], 0, y, w, 1);
    PW_walk(ctx, C, 0, h - 6, w, 6);
    PW_rect(ctx, C.stone, w - 8, 0, 8, h - 6);
    PW_rect(ctx, C.outline, w - 9, 0, 1, h - 6);
    const hx = w - 20, hy = 18;
    PW_rect(ctx, C.wood, hx + 9, hy - 10, 2, 13);
    PW_rect(ctx, C.iron, hx + 11, hy - 6, w - 9 - hx - 11, 1);
    for (let i = 0; i < 4; i++) PW_line(ctx, C.net, hx - 5 + i * 3, hy + 1, hx - 3 + i * 2, hy + 7);
    PW_rect(ctx, C['hoop-ball'], hx - 6, hy, 13, 1);
    ctx.drawImage(S.player.hop, 4, h - 24);
    const e = Math.min(1, u), bx = 12 + (hx - 12) * e, by = h - 26 + (hy - 4 - (h - 26)) * e - Math.sin(Math.PI * e) * 16 + (u > 1 ? (u - 1) * 30 : 0);
    if (u < 1.4) ctx.drawImage(S.hoopBall, Math.round(bx - 4), Math.round(by - 4));
    else ctx.drawImage(S.sparkle[Math.min(2, Math.floor((u - 1.4) * 6))], hx - 4, hy + 2);
  },
};
SPORTS.hoop = HOOP_SPORT;
