// 승부차기: behind the ball, a goal in the courtyard with students watching from the wall. Swipe up to kick.
const KK_F = 191, KK_CAM_Z = 3, KK_CAM_Y = 1.4, KK_HORIZON = 66, KK_CX = 60, KK_WALL_Z = 13.2, KK_WALL_H = 3;
const KK_proj = (x, y, z) => { const s = KK_F / (z + KK_CAM_Z); return [KK_CX + x * s, KK_HORIZON + (KK_CAM_Y - y) * s, s]; };
const KK_WORDS = { save: '선방', wide: '빗나감', high: '너무 높아요', post: '골대', bar: '크로스바' };

function KK_background(S, L) {
  const C = S.C, bg = PW_canvas(L.bgW, L.bgH), x = bg.getContext('2d'), ox = L.ox, oy = L.oy;
  const wallTop = Math.round(oy + KK_proj(0, KK_WALL_H, KK_WALL_Z)[1]), wallBase = Math.round(oy + KK_proj(0, 0, KK_WALL_Z)[1]);
  PW_facade(x, S, L.bgW, wallTop + 1, ox + KK_CX, []);
  // the courtyard wall face behind the goal (big stones), then the lawn with mowed bands
  PW_rect(x, C.stone, 0, wallTop + 1, L.bgW, wallBase - wallTop);
  for (let y = wallTop + 5, r = 0; y < wallBase; y += 6, r++) {
    PW_rect(x, C['stone-dark'], 0, y, L.bgW, 1);
    for (let xx = (r & 1) * 7; xx < L.bgW; xx += 14) { PW_rect(x, C['stone-dark'], xx, y - 5, 1, 5); PW_rect(x, C['stone-light'], xx + 1, y - 5, 4, 1); }
  }
  for (const lx of [ox + 4, ox + 112]) { PW_glow(x, C, lx + 2, wallTop + 12, 5); x.drawImage(S.furniture.wallLantern, lx, wallTop + 9); }
  PW_rect(x, C['stone-deep'], 0, wallBase - 1, L.bgW, 2);
  PW_rect(x, C.lawn, 0, wallBase + 1, L.bgW, L.bgH - wallBase);
  for (let z = KK_WALL_Z - 1; z > -2.5; z -= 1) {
    const y0 = Math.round(oy + KK_proj(0, 0, z)[1]), y1 = Math.round(oy + KK_proj(0, 0, z - 1)[1]);
    if (Math.round(z) & 1) PW_rect(x, C['lawn-light'], 0, Math.max(wallBase + 1, y0), L.bgW, Math.max(0, y1 - y0));
  }
  // chalk: goal line, six-yard line, the spot
  for (const z of [11, 5.5]) PW_rect(x, C.chalk, 0, Math.round(oy + KK_proj(0, 0, z)[1]), L.bgW, 1);
  const [sx, sy] = KK_proj(0, 0, 0);
  PW_rect(x, C.chalk, ox + sx - 3, oy + sy + 4, 7, 2);
  // the net behind the goal mouth
  const [lx, ty] = KK_proj(-3.66, 2.44, 11), [rx, by] = KK_proj(3.66, 0, 11);
  const [blx, bty] = KK_proj(-3.66, 2.0, 12.6), [brx, bby] = KK_proj(3.66, 0, 12.6);
  PW_rect(x, C['stone-deep'], ox + Math.round(blx), oy + Math.round(bty), Math.round(brx - blx), Math.round(bby - bty));
  for (let xx = Math.round(lx); xx <= Math.round(rx); xx += 3) PW_line(x, C.net, ox + xx, oy + Math.round(ty), ox + Math.round(blx + ((xx - lx) * (brx - blx)) / (rx - lx)), oy + Math.round(bty));
  for (let yy = Math.round(bty); yy <= Math.round(bby); yy += 3) PW_rect(x, C.net, ox + Math.round(blx), oy + yy, Math.round(brx - blx), 1);
  for (const [a, b] of [[lx, blx], [rx, brx]]) for (let yy = 0; yy < by - ty; yy += 3) PW_rect(x, C.net, ox + Math.round(Math.min(a, b)), oy + Math.round(ty + yy), Math.round(Math.abs(b - a)), 1);
  return bg;
}

function KK_drawGoal(ctx, C, ox, oy) {
  const [lx, ty] = KK_proj(-3.66, 2.44, 11), [rx, by] = KK_proj(3.66, 0, 11);
  const L = Math.round(ox + lx), R = Math.round(ox + rx), T = Math.round(oy + ty), B = Math.round(oy + by);
  PW_rect(ctx, C.outline, L - 2, T - 1, R - L + 4, 4);
  PW_rect(ctx, C.outline, L - 2, T - 1, 4, B - T + 1);
  PW_rect(ctx, C.outline, R - 1, T - 1, 4, B - T + 1);
  PW_rect(ctx, C.chalk, L - 1, T, R - L + 2, 2);
  PW_rect(ctx, C.chalk, L - 1, T, 2, B - T);
  PW_rect(ctx, C.chalk, R, T, 2, B - T);
}

function KK_drawBall(ctx, S, ox, oy, b, frame) {
  const [x, y, s] = KK_proj(b.x, b.y, b.z), [, gy] = KK_proj(b.x, 0, b.z);
  const d = Math.max(2, Math.min(18, Math.round(0.24 * s)));
  const w = Math.max(2, Math.round(d * 0.9));
  ctx.fillStyle = S.C.shadow;
  ctx.fillRect(Math.round(ox + x - w / 2), Math.round(oy + gy), w, Math.max(1, Math.round(d / 5)));
  ctx.drawImage(S.kickBall[d][frame & 1], Math.round(ox + x - d / 2), Math.round(oy + y - d / 2));
}

const KICK_SPORT = {
  id: 'kick', name: '승부차기', core: KickRules, world: [120, 176], bias: 0.35,
  helpLabel: '한 번 더 차기',
  hint: '공에서 골대 쪽으로 쓸어 올려 차세요. 휘게 쓸면 공이 휩니다',
  create: seed => KickRules.create(seed),
  makeView: () => ({ swipe: null, trail: [], cheerUntil: 0, sadUntil: 0, kickAt: -9 }),
  background: KK_background,
  down(v, s, p) { if (s.phase === 'aim') v.swipe = { pts: [p.slice()] }; return null; },
  move(v, s, p) { if (v.swipe && v.swipe.pts.length < 120) v.swipe.pts.push(p.slice()); },
  up(v, s, p) {
    const sw = v.swipe;
    v.swipe = null;
    if (!sw || s.phase !== 'aim') return null;
    sw.pts.push(p.slice());
    const [x0, y0] = sw.pts[0], dx = p[0] - x0, dy = p[1] - y0, len = Math.hypot(dx, dy) || 1;
    let bend = 0;
    for (const [px, py] of sw.pts) {
      const d = ((px - x0) * -dy + (py - y0) * dx) / len;
      if (Math.abs(d) > Math.abs(bend)) bend = d;
    }
    v.trail = sw.pts;
    const r = n => Math.round(n * 10) / 10;
    return { type: 'kick', dx: r(dx), dy: r(dy), bend: r(bend) };
  },
  hud(s) {
    const goals = KickRules.goals(s);
    return {
      score: `${s.score}점`,
      status: `${Math.min(s.kick + (s.phase === 'aim' || s.phase === 'fly' ? 1 : 0), 10)}/10번째 · 골 ${goals} · 연속 ${s.streak}`,
      canHelp: KickRules.canHelp(s),
    };
  },
  react(v, s, t) {
    for (const e of s.events) {
      if (e.id <= v.lastEv) continue;
      v.lastEv = e.id;
      const [bx, by] = KK_proj(s.ball.x, s.ball.y, s.ball.z);
      if (e.type === 'kick') { v.kickAt = t; v.trailAt = t; SH_fx(v, 'dust', KK_CX, 150, t); }
      else if (e.type === 'goal') {
        const words = [e.kind === 'post' ? '골대 맞고 골' : e.kind === 'bar' ? '크로스바 맞고 골' : '골', e.corner ? '구석' : null, e.streak >= 2 ? `연속 ${e.streak}` : null].filter(Boolean);
        v.pop(`${words.join(' · ')} +${e.points}`, bx, by - 6, 'gold');
        v.cheerUntil = t + 1.6;
        SH_fx(v, 'burst', bx, by, t, { scale: 0.5 });
        SH_shake(v, t, 0.2);
      } else if (e.type === 'miss') {
        v.pop(KK_WORDS[e.kind], bx, by - 6, 'miss');
        v.sadUntil = t + 1.2;
        if (e.kind === 'post' || e.kind === 'bar') { SH_fx(v, 'sparkle', bx, by, t); SH_shake(v, t, 0.15); }
        if (e.kind === 'save') SH_fx(v, 'sparkle', bx, by, t);
      } else if (e.type === 'retake') v.pop('한 번 더', KK_CX, 120, 'gold');
    }
  },
  draw(ctx, S, L, s, v, t) {
    const C = S.C, ox = L.ox, oy = L.oy, tick = Math.floor(t * 5);
    const wallTop = Math.round(oy + KK_proj(0, KK_WALL_H, KK_WALL_Z)[1]);
    // students on the wall cheer goals; the cat sits at the end of the wall
    PW_crowd(ctx, S, ox - 2, wallTop + 1, 124, tick, t < v.cheerUntil, 5, 11, v.calm);
    ctx.drawImage(S.cat[v.calm ? 0 : (tick >> 2) & 1], ox + 108, wallTop - 10);
    const b = s.ball, behind = b.z > 11.05;
    if (behind) KK_drawBall(ctx, S, ox, oy, b, Math.floor(b.spin));
    // keeper
    const k = s.keeper, K = S.keeper, [kx] = KK_proj(k.x, 0, 10.6), [, gy] = KK_proj(0, 0, 10.6), px = KK_F / (10.6 + KK_CAM_Z);
    const KX = Math.round(ox + kx), lift = Math.round((k.y - 0.9) * px);
    if (k.pose === 'dive') {
      const img = k.dir < 0 ? K.dive.left : K.dive.right;
      ctx.drawImage(S.shadow, KX - 5, Math.round(oy + gy) - 2);
      ctx.drawImage(img, KX - 9, Math.round(oy + gy) - 15 - lift);
    } else {
      const img = k.pose === 'jump' ? K.hop : s.phase === 'aim' && !v.calm ? (tick & 2 ? K.hop : K.idle[0]) : K.hop;
      PW_person(ctx, S, img, KX, Math.round(oy + gy) - 4 - Math.max(0, lift), false);
    }
    KK_drawGoal(ctx, C, ox, oy);
    // the kicker (our student) seen from behind, twice the size, stepping into the ball
    const ka = t - v.kickAt, P = S.player, big = 2;
    const run = s.phase === 'aim' ? 0 : Math.min(1, ka / 0.12);
    const kxp = Math.round(ox + 22 + run * 10), kyp = Math.round(oy + 176 - 36 * big / 2 - 2);
    const img = s.phase === 'aim' ? P.back : ka < 0.35 ? P.walk.back[0] : P.back;
    ctx.drawImage(img, kxp, kyp, 14 * big, 18 * big);
    if (!behind) KK_drawBall(ctx, S, ox, oy, b, Math.floor(b.spin));
    // the swipe: live finger path while aiming, a fading trail just after the kick
    const pts = v.swipe ? v.swipe.pts : t - (v.trailAt || -9) < 0.4 ? v.trail : null;
    if (pts) for (let i = 0; i < pts.length; i += 2) PW_rect(ctx, i + 2 >= pts.length ? C.gold : C.sparkle, Math.round(ox + pts[i][0]), Math.round(oy + pts[i][1]), 1, 1);
  },
  helped(v) { v.pop('한 번 더 차기', KK_CX, 120, 'gold'); },
  resultLines: r => [['골', `${r.goals} / ${r.kicks}`], ['가장 긴 연속 골', `${r.best}`]],
  scoreText: r => `${r.score}점`,
  bestText: v => (v == null ? '-' : `${v}점`),
  howto: '공에서 골대 쪽으로 쓸어 올려 찹니다. 옆으로 기울이면 방향, 길게 쓸수록 높고 빠릅니다. 활처럼 휘게 쓸면 공이 휘어 골키퍼를 속입니다. 열 번 차서 골 100점, 구석 50점, 연속 골마다 20점씩 더합니다. 연속 골이 쌓이면 골키퍼가 점점 잘 막습니다.',
  preview(ctx, S, t, w, h) {
    const C = S.C, u = (t % 2.6) / 1.1;
    PW_rect(ctx, C.stone, 0, 0, w, 20);
    for (let y = 4; y < 20; y += 5) PW_rect(ctx, C['stone-dark'], 0, y, w, 1);
    PW_rect(ctx, C.lawn, 0, 20, w, h - 20);
    PW_rect(ctx, C['lawn-light'], 0, 30, w, 4);
    PW_rect(ctx, C.chalk, 0, 26, w, 1);
    PW_rect(ctx, C.outline, 9, 8, w - 18, 3);
    PW_rect(ctx, C.chalk, 10, 9, w - 20, 1);
    for (const x of [9, w - 11]) { PW_rect(ctx, C.outline, x, 8, 3, 19); PW_rect(ctx, C.chalk, x + 1, 9, 1, 17); }
    for (let x = 14; x < w - 12; x += 3) PW_rect(ctx, C.net, x, 11, 1, 15);
    const K = S.keeper, dive = u > 0.35 && u < 2;
    if (dive) ctx.drawImage(K.dive.left, 22, 12);
    else PW_person(ctx, S, K.hop, w / 2, 22, false);
    const e = Math.min(1, u), bx = Math.round(w / 2 + (w - 20 - w / 2) * e), by = Math.round(h - 6 + (13 - (h - 6)) * e), d = Math.max(3, Math.round(9 - 5 * e));
    ctx.drawImage(S.kickBall[d][Math.floor(t * 8) & 1], bx - (d >> 1), by - (d >> 1));
    if (u > 1 && u < 1.6) ctx.drawImage(S.sparkle[Math.min(2, Math.floor((u - 1) * 5))], w - 24, 9);
  },
};
SPORTS.kick = KICK_SPORT;
