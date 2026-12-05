// 미니골프: top-down castle-lawn course. Press anywhere, pull back and release to putt (dotted aim line, power bar).
const GF_T = 8;
const GF_NAMES = { '-3': '앨버트로스', '-2': '이글', '-1': '버디', 0: '파', 1: '보기', 2: '더블 보기' };
const GF_rel = n => (n === 0 ? '0' : n > 0 ? '+' + n : String(n));

function GF_hedge(x, C, X, Y) {
  PW_rect(x, C.hedge, X, Y, GF_T, GF_T);
  for (let j = 0; j < GF_T; j++) for (let i = 0; i < GF_T; i++) {
    const v = PW_hash(X + i, Y + j) % 11;
    if (v === 0) PW_rect(x, C['hedge-light'], X + i, Y + j, 1, 1);
    else if (v === 1) PW_rect(x, C['hedge-dark'], X + i, Y + j, 1, 1);
  }
}

// Spots on the off-course lawn tall enough for a standing spectator (feet at the returned point).
function GF_spots(hole, hi) {
  const m = hole.map, out = [];
  const open = (c, r) => m[r] && m[r][c] === ' ';
  const decorNear = (c, r) => { for (let dr = -2; dr <= 2; dr++) for (let dc = -1; dc <= 1; dc++) if (GF_decor(m, c + dc, r + dr, hi)) return true; return false; };
  for (let r = 3; r < m.length && out.length < 4; r++) {
    for (let c = 0; c < m[0].length - 1 && out.length < 4; c += 1) {
      if (open(c, r) && open(c + 1, r) && open(c, r - 1) && open(c + 1, r - 1) && open(c, r - 2) && open(c + 1, r - 2) && PW_hash(c, r) % 3 === 0 && !decorNear(c, r) && !(c < 2 && r > m.length - 3) &&
        !out.some(([x, y]) => Math.abs(x - (c + 1) * GF_T) < 20 && Math.abs(y - (r + 1) * GF_T) < 30)) out.push([(c + 1) * GF_T, r * GF_T + 6]);
    }
  }
  return out;
}

// Which off-course decor stands at a cell: 'bush', 'lamp' or null.
function GF_decor(m, c, r, hi) {
  const at = (cc, rr) => (m[rr] && m[rr][cc]) || ' ';
  if (r < 1 || r >= m.length || c < 0 || c >= m[0].length - 1 || at(c, r) !== ' ' || at(c + 1, r) !== ' ') return null;
  const h = PW_hash(c, r * 7 + hi) % 9;
  if (h === 0) return 'bush';
  if (h !== 1 || at(c, r - 1) !== ' ' || at(c, r - 2) !== ' ') return null;
  for (let dr = 1; dr <= 3; dr++) for (let dc = -1; dc <= 1; dc++) if (PW_hash(c + dc, (r - dr) * 7 + hi) % 9 === 1) return null;
  return 'lamp';
}

function GF_background(S, L, s) {
  const C = S.C, hole = s.hole, m = hole.map, bg = PW_canvas(L.bgW, L.bgH), x = bg.getContext('2d');
  PW_lawn(x, C, 0, 0, L.bgW, L.bgH);
  if (L.oy >= 14) PW_facade(x, S, L.bgW, L.oy - 3, L.ox + 48, []);
  const ox = L.ox, oy = L.oy, at = (c, r) => (m[r] && m[r][c]) || ' ';
  const course = ch => !GolfPhysics.solid(ch);
  for (let r = 0; r < m.length; r++) for (let c = 0; c < m[0].length; c++) {
    const ch = m[r][c], X = ox + c * GF_T, Y = oy + r * GF_T;
    if (ch === ' ') continue;
    if (ch === '#') { GF_hedge(x, C, X, Y); continue; }
    PW_rect(x, (r >> 1) & 1 ? C.fairway : C['fairway-light'], X, Y, GF_T, GF_T);
    if (ch === 's') {
      PW_rect(x, C.sand, X, Y, GF_T, GF_T);
      for (let k = 0; k < 4; k++) PW_rect(x, C['sand-dark'], X + (PW_hash(c * 3 + k, r) % 7), Y + (PW_hash(r * 5 + k, c) % 7), 1, 1);
    } else if (ch === 'w') {
      PW_rect(x, C.water, X, Y, GF_T, GF_T);
      for (let k = 0; k < 2; k++) PW_rect(x, C['water-light'], X + (PW_hash(c, r + k) % 5), Y + 1 + (PW_hash(r, c + k) % 6), 2, 1);
    } else if ('<>^v'.includes(ch)) {
      const pts = [[0, -2], [1, -1], [2, 0], [1, 1], [0, 2]];
      for (const [a, b] of pts) {
        const [px, py] = ch === '>' ? [a, b] : ch === '<' ? [-a, b] : ch === 'v' ? [b, a] : [b, -a];
        PW_rect(x, C['lawn-light'], X + 4 + px, Y + 4 + py, 1, 1);
      }
    } else if (ch === 'B') {
      PW_rect(x, C.outline, X + 1, Y + 1, 6, 6);
      PW_rect(x, C.walk, X + 2, Y + 2, 4, 4);
    }
    // soft edges where sand or water meet grass
    if (ch === 's' || ch === 'w') {
      const edge = ch === 's' ? C['sand-dark'] : C['water-dark'];
      if (at(c, r - 1) !== ch && course(at(c, r - 1))) PW_rect(x, edge, X, Y, GF_T, 1);
      if (at(c - 1, r) !== ch && course(at(c - 1, r))) PW_rect(x, edge, X, Y, 1, GF_T);
      if (at(c + 1, r) !== ch && course(at(c + 1, r))) PW_rect(x, edge, X + GF_T - 1, Y, 1, GF_T);
      if (at(c, r + 1) !== ch && course(at(c, r + 1))) PW_rect(x, edge, X, Y + GF_T - 1, GF_T, 1);
    }
  }
  // stone rims on hedges that face the course
  for (let r = 0; r < m.length; r++) for (let c = 0; c < m[0].length; c++) {
    if (m[r][c] !== '#') continue;
    const X = ox + c * GF_T, Y = oy + r * GF_T;
    if (course(at(c, r + 1))) { PW_rect(x, C.stone, X, Y + 5, GF_T, 2); PW_rect(x, C['stone-light'], X, Y + 5, GF_T, 1); PW_rect(x, C.outline, X, Y + 7, GF_T, 1); }
    if (course(at(c, r - 1))) { PW_rect(x, C.outline, X, Y, GF_T, 1); PW_rect(x, C['stone-light'], X, Y + 1, GF_T, 1); }
    if (course(at(c + 1, r))) { PW_rect(x, C.outline, X + GF_T - 1, Y, 1, GF_T); PW_rect(x, C['stone-dark'], X + GF_T - 2, Y, 1, GF_T); }
    if (course(at(c - 1, r))) { PW_rect(x, C.outline, X, Y, 1, GF_T); PW_rect(x, C['stone-light'], X + 1, Y, 1, GF_T); }
  }
  // the cup
  const [cx, cy] = GolfPhysics.find(hole, 'H');
  x.drawImage(PW_sprite(['.ooo.', 'ooooo', 'ooooo', 'ooooo', '.ooo.'], { o: C.outline }), ox + cx - 2, oy + cy - 2);
  PW_rect(x, C['fairway-light'], ox + cx - 1, oy + cy + 3, 3, 1);
  // off-course decor: bushes and lamps where the lawn is wide enough
  for (let r = 1; r < m.length; r++) for (let c = 0; c < m[0].length - 1; c++) {
    const d = GF_decor(m, c, r, s.holeIndex);
    if (d === 'bush') x.drawImage(S.bush, ox + c * GF_T + 1, oy + r * GF_T);
    else if (d === 'lamp') PW_lampAt(x, S, ox + c * GF_T + 3, oy + r * GF_T - 18);
  }
  return bg;
}

const GOLF_SPORT = {
  id: 'golf', name: '미니골프', core: GolfPhysics, world: [96, 160], bias: 0.75,
  helpLabel: '한 타 무르기',
  hint: '화면을 누른 채 뒤로 끌었다가 놓으면 칩니다',
  create: () => GolfPhysics.create(GolfHoles.holes),
  makeView: s => ({ aim: null, hole: -1, spots: [], cheerUntil: 0, walk: null, me: [s.x - 9, s.y], flagT: 0 }),
  bgKey: s => s.holeIndex,
  background: GF_background,
  down(v, s, p) { if (s.phase === 'aim') v.aim = { sx: p[0], sy: p[1], x: p[0], y: p[1] }; return null; },
  move(v, s, p) { if (v.aim) { v.aim.x = p[0]; v.aim.y = p[1]; } },
  up(v, s, p) {
    const a = v.aim;
    v.aim = null;
    if (!a || s.phase !== 'aim') return null;
    return GolfPhysics.shotFromDrag(a.sx - p[0], a.sy - p[1]);
  },
  hud(s) {
    const done = s.cards.reduce((a, b) => a + b, 0), parDone = GolfHoles.holes.slice(0, s.cards.length).reduce((a, h) => a + h.par, 0);
    const hole = Math.min(s.holeIndex + 1, 9);
    return {
      score: `${done + (s.phase === 'holed' || s.phase === 'done' ? 0 : s.strokes)}타`,
      status: `${hole}/9번 홀 · 파 ${s.hole.par} · 이번 홀 ${s.phase === 'holed' || s.phase === 'done' ? s.cards[s.cards.length - 1] : s.strokes}타 · 파 대비 ${GF_rel(done - parDone)}`,
      canHelp: GolfPhysics.canHelp(s),
    };
  },
  react(v, s, t) {
    if (v.hole !== s.holeIndex) { v.hole = s.holeIndex; v.spots = GF_spots(s.hole, s.holeIndex); v.me = [s.x, s.y]; v.walk = null; }
    for (const e of s.events) {
      if (e.id <= v.lastEv) continue;
      v.lastEv = e.id;
      if (e.type === 'holed' || e.type === 'pickup') {
        const d = e.strokes - e.par;
        const word = e.type === 'pickup' ? '8타로 끝' : e.strokes === 1 ? '홀인원' : GF_NAMES[d] || GF_rel(d);
        v.pop(word, e.x, e.y - 8, e.type === 'pickup' || d > 0 ? 'miss' : 'gold');
        if (e.type === 'holed') { SH_fx(v, 'sparkle', e.x, e.y - 2, t); v.cheerUntil = t + 1.4; v.flagT = t; }
        if (e.type === 'holed' && d < 0) { SH_fx(v, 'burst', e.x, e.y, t); SH_shake(v, t); }
      } else if (e.type === 'splash') { SH_fx(v, 'splash', e.x, e.y, t); v.pop('물에 빠짐 +1타', e.x, e.y - 6, 'miss'); }
      else if (e.type === 'bounce' && e.speed > 70) SH_fx(v, 'sparkle', e.x, e.y, t);
      else if (e.type === 'putt') v.swingAt = t;
      else if (e.type === 'undo') { SH_fx(v, 'smoke', e.x, e.y, t); v.me = [e.x, e.y]; v.walk = null; }
    }
    // the student walks over to where the ball came to rest
    if (s.phase === 'aim' && !v.walk && Math.hypot(v.me[0] - s.x, v.me[1] - s.y) > 1) {
      const d = Math.hypot(v.me[0] - s.x, v.me[1] - s.y);
      v.walk = { from: v.me.slice(), to: [s.x, s.y], t0: t, dur: Math.min(0.9, Math.max(0.25, d / 70)) };
    }
    if (v.walk && t - v.walk.t0 >= v.walk.dur) { v.me = v.walk.to; v.walk = null; }
  },
  draw(ctx, S, L, s, v, t) {
    const C = S.C, ox = L.ox, oy = L.oy, tick = Math.floor(t * 5);
    // gates
    (s.hole.gates || []).forEach(g => {
      const [gx, gy, gw, gh] = GolfPhysics.gateRect(g, s.gateT);
      const X = Math.round(ox + gx), Y = Math.round(oy + gy);
      PW_rect(ctx, C.outline, X - 1, Y - 1, gw + 2, gh + 2);
      PW_rect(ctx, C['rune-dark'], X, Y, gw, gh);
      PW_rect(ctx, C.rune, X, Y, gw, 1);
      for (let i = (tick & 1) * 2; i < gw; i += 4) PW_rect(ctx, C.sparkle, X + i, Y + 1, 1, 1);
    });
    // flag in the cup (hidden for a moment while the ball drops in)
    const [cx, cy] = [s.cx, s.cy];
    if (s.phase !== 'holed' || t - v.flagT > 0.8 || v.calm) {
      PW_rect(ctx, C.outline, ox + cx, oy + cy - 13, 1, 13);
      ctx.drawImage(S.flags[1 + (s.holeIndex % 6)], ox + cx, oy + cy - 14 + (v.calm ? 0 : tick & 1));
    }
    // spectators and the cat
    v.spots.forEach(([sx, sy], i) => {
      const P = S.students[1 + ((i * 2 + s.holeIndex) % 6)], cheer = t < v.cheerUntil && !v.calm;
      PW_person(ctx, S, cheer && ((tick + i) & 1) ? P.hop : P.idle[v.calm ? 0 : ((tick >> 1) + i) & 1], ox + sx, oy + sy, false);
    });
    ctx.drawImage(S.cat[v.calm ? 0 : (tick >> 2) & 1], ox + 2, oy + 160 - 12);
    // the ball (and the putting student beside it)
    const bx = Math.round(ox + s.x), by = Math.round(oy + s.y);
    let me = v.me, walking = false;
    if (v.walk) {
      const u = (t - v.walk.t0) / v.walk.dur;
      me = [v.walk.from[0] + (v.walk.to[0] - v.walk.from[0]) * u, v.walk.from[1] + (v.walk.to[1] - v.walk.from[1]) * u];
      walking = true;
    }
    const side = me[0] > 60 ? 1 : -1, X = Math.round(ox + me[0] + side * 9), Y = Math.round(oy + me[1] + 1);
    if (s.phase !== 'done') {
      const P = S.player;
      if (walking) {
        const fr = Math.floor(t * 8) & 3, dx = v.walk.to[0] - v.walk.from[0], dy = v.walk.to[1] - v.walk.from[1];
        const set = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? P.walk.left : P.walk.right) : dy < 0 ? P.walk.back : P.walk.front;
        PW_person(ctx, S, set[fr], X, Y, false);
      } else {
        const img = s.phase === 'holed' && t < v.cheerUntil && (tick & 1) ? P.hop : side > 0 ? P.side : P.sideRight;
        PW_person(ctx, S, img, X, Y, false);
        if (s.phase === 'aim' || s.phase === 'roll') {
          const back = v.swingAt != null && t - v.swingAt < 0.2 ? 4 : 0, head = Math.round(ox + me[0]) + side * (4 + back);
          PW_line(ctx, C.iron, X - side * 4, Y - 5, head, Math.round(oy + me[1]));
          PW_rect(ctx, C['iron-light'], head - (side > 0 ? 0 : 1), Math.round(oy + me[1]), 2, 1);
        }
      }
    }
    if (s.phase !== 'holed' || t - v.flagT < 0.15) {
      ctx.drawImage(S.shadow, bx - 4, by);
      ctx.drawImage(S.golfBall, bx - 2, by - 2);
    }
    // aim: dotted line in the putt direction, longer with power, and a power bar
    const a = v.aim;
    if (a && s.phase === 'aim') {
      const shot = GolfPhysics.shotFromDrag(a.sx - a.x, a.sy - a.y);
      if (shot) {
        const ang = (shot.a * Math.PI * 2) / GolfPhysics.ANGLES, len = 8 + shot.p * 0.42;
        for (let d = 4; d < len; d += 3) {
          const px = Math.round(bx + Math.cos(ang) * d), py = Math.round(by + Math.sin(ang) * d);
          PW_rect(ctx, d + 3 >= len ? C.gold : C.sparkle, px, py, 1, 1);
        }
        const barX = X - 7, barY = Y - 24;
        PW_rect(ctx, C.outline, barX, barY, 14, 3);
        PW_rect(ctx, shot.p > 85 ? C.lantern : C.gold, barX + 1, barY + 1, Math.max(1, Math.round(shot.p * 0.12)), 1);
      }
    }
  },
  helped(v, s) { v.pop('한 타 무르기', s.x, s.y - 8, 'gold'); },
  resultLines: r => [['파', `${r.par}`], ['파 대비', GF_rel(r.score - r.par)], ['홀마다', r.cards.join(' ')]],
  scoreText: r => `${r.score}타`,
  bestText: v => (v == null ? '-' : `${v}타`),
  howto: '화면을 누른 채 뒤로 끌었다 놓아 공을 칩니다. 아홉 홀을 적은 타수로 돌면 이깁니다. 모래는 공을 붙잡고, 물에 빠지면 1타를 더하고 친 자리로 돌아가며, 비탈은 공을 휘게 합니다. 마법 문은 공이 구르는 동안에만 움직입니다.',
  // main-screen booth: a ball rolling into the cup on a tiny green, looping
  preview(ctx, S, t, w, h) {
    const C = S.C;
    PW_lawn(ctx, C, 0, 0, w, h);
    PW_rect(ctx, C.outline, 3, 5, w - 6, h - 9);
    for (let y = 6; y < h - 5; y++) PW_rect(ctx, (y >> 2) & 1 ? C.fairway : C['fairway-light'], 4, y, w - 8, 1);
    const cx = w - 14, cy = 14;
    ctx.drawImage(PW_sprite(['.ooo.', 'ooooo', 'ooooo', '.ooo.'], { o: C.outline }), cx - 2, cy - 2);
    PW_rect(ctx, C.outline, cx, cy - 12, 1, 12);
    ctx.drawImage(S.flags[2], cx, cy - 13 + (Math.floor(t * 4) & 1));
    const u = (t % 3) / 2.2, e = Math.min(1, u), k = 1 - (1 - e) * (1 - e);
    const bx = Math.round(12 + (cx - 12) * k), by = Math.round(h - 10 + (cy - (h - 10)) * k);
    if (u < 1.05) { ctx.drawImage(S.shadow, bx - 4, by); ctx.drawImage(S.golfBall, bx - 2, by - 2); }
    else ctx.drawImage(S.sparkle[Math.min(2, Math.floor((u - 1.05) * 10))], cx - 4, cy - 6);
    PW_person(ctx, S, S.player.sideRight, 9, h - 8, false);
  },
};
SPORTS.golf = GOLF_SPORT;
