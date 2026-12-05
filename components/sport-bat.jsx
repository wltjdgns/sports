// 야구 타격: behind the batter, a diamond in front of the castle. Tap (or Space) to swing; the glow in the pitcher's
// hand during the windup tells the pitch: white = fast, blue = slow, violet = curve.
const BT_HOME = [60, 162], BT_PLATE_Y = 150, BT_MOUND = [60, 127], BT_RELEASE = [64, 111], BT_WALL = 58;
const BT_WORDS = { single: '안타', double: '2루타', homer: '홈런', foul: '파울', whiff: '헛스윙', looking: '그냥 보냄' };
const BT_TELL = { fast: 'white', slow: 'rune', curve: 'trim-5' };

// Screen position of a pitch at fraction u of its flight: it seems to speed up and grow as it nears the plate.
function BT_pitchAt(p, u) {
  const e = (1 / (1 - 0.85 * u) - 1) / (1 / 0.15 - 1);
  const x = BT_RELEASE[0] + (BT_HOME[0] - BT_RELEASE[0]) * e + (p.type === 'curve' ? p.bend * 9 * e * e : 0);
  const y = BT_RELEASE[1] + (BT_PLATE_Y - BT_RELEASE[1]) * e - (p.type === 'slow' ? Math.sin(Math.PI * u) * 9 * (1 - e) : 0);
  return [x, y, Math.max(2, Math.round(2 + 6 * e))];
}

// Where a batted ball is, a seconds after contact: toward its landing spot, rising and shrinking with distance.
function BT_hitAt(res, a) {
  if (res.kind === 'whiff' || res.kind === 'looking') return null;
  const T = 0.5 + res.dist / 120, u = Math.min(1, a / T), rad = (res.angle * Math.PI) / 180;
  const reach = Math.min(1.25, res.dist / 100) * (BT_HOME[1] - BT_WALL);
  const lx = BT_HOME[0] + Math.sin(rad) * reach * 1.15, ly = BT_HOME[1] - Math.cos(rad) * reach;
  const x = BT_HOME[0] + (lx - BT_HOME[0]) * u, y = BT_PLATE_Y + (ly - BT_PLATE_Y) * u - Math.sin(Math.PI * u) * res.dist * 0.35;
  return [x, y, Math.max(2, Math.round(6 - 4 * u)), u];
}

function BT_background(S, L) {
  const C = S.C, bg = PW_canvas(L.bgW, L.bgH), x = bg.getContext('2d'), ox = L.ox, oy = L.oy;
  PW_facade(x, S, L.bgW, oy + BT_WALL, ox + 60, []);
  PW_rect(x, C.lawn, 0, oy + BT_WALL, L.bgW, L.bgH - oy - BT_WALL);
  for (let y = oy + BT_WALL + 4, k = 0; y < L.bgH; y += 4 + k, k++) if (k & 1) PW_rect(x, C['lawn-light'], 0, y, L.bgW, 3 + (k >> 1));
  // the diamond: dirt base paths around an inner lawn, the mound, chalk foul lines
  const H = [ox + BT_HOME[0], oy + BT_HOME[1]], one = [ox + 100, oy + 128], two = [ox + 60, oy + 102], three = [ox + 20, oy + 128];
  for (let y = two[1] - 3; y <= H[1] + 3; y++) {
    const half = y <= one[1] ? ((y - two[1] + 3) * 40) / 26 : ((H[1] + 3 - y) * 40) / 34;
    PW_rect(x, C.dirt, Math.round(H[0] - half - 3), y, Math.round(2 * half + 6), 1);
    const inner = half - 7;
    if (inner > 0 && y > two[1] + 4 && y < H[1] - 6) PW_rect(x, (y >> 2) & 1 ? C.lawn : C['lawn-light'], Math.round(H[0] - inner), y, Math.round(2 * inner), 1);
  }
  for (const [px, py] of [[one[0], one[1]], [two[0], two[1]], [three[0], three[1]]]) { PW_rect(x, C.outline, px - 2, py - 1, 5, 3); PW_rect(x, C.chalk, px - 1, py, 3, 1); }
  x.drawImage(PW_sprite(PW_ellipse(15, 6, 'd', 'D'), { d: C['dirt-dark'], D: C.dirt }), ox + BT_MOUND[0] - 7, oy + BT_MOUND[1] - 3);
  PW_rect(x, C.chalk, ox + BT_MOUND[0] - 2, oy + BT_MOUND[1] - 1, 4, 1);
  for (const dir of [-1, 1]) PW_line(x, C.chalk, H[0], H[1], H[0] + dir * 80, H[1] - 104);
  PW_rect(x, C.outline, H[0] - 4, H[1] - 1, 9, 4);
  PW_rect(x, C.chalk, H[0] - 3, H[1], 7, 2);
  // batter's box
  PW_rect(x, C.chalk, ox + 32, oy + 156, 18, 1);
  PW_rect(x, C.chalk, ox + 32, oy + 156, 1, 20);
  x.drawImage(S.bush, ox + 2, oy + BT_WALL + 2);
  x.drawImage(S.bush, ox + 104, oy + BT_WALL + 2);
  PW_lampAt(x, S, ox + 110, oy + 66);
  return bg;
}

function BT_tells(S) {
  if (!S.tells) {
    const C = S.C, star = ['..y..', '.yWy.', 'yWWWy', '.yWy.', '..y..'];
    S.tells = {};
    for (const [k, v] of Object.entries(BT_TELL)) S.tells[k] = PW_sprite(star, { y: v === 'trim-5' ? C.trims[5] : C[v], W: C.white });
  }
  return S.tells;
}

const BAT_SPORT = {
  id: 'bat', name: '야구 타격', core: BatRules, world: [120, 176], bias: 0.35,
  helpLabel: '공 3개 더',
  hint: '공이 올 때 화면을 누르거나 스페이스 키로 휘두르세요',
  create: seed => BatRules.create(seed),
  makeView: () => ({ swingAt: -9, cheerUntil: 0, resAt: -9, res: null }),
  background: BT_background,
  down(v, s) { return { type: 'swing' }; },
  move() {},
  up() { return null; },
  key(v, s, e) { return e.code === 'Space' || e.key === ' ' || e.key === 'Enter' ? { type: 'swing' } : null; },
  hud(s) {
    const hits = s.results.filter(r => r.kind === 'single' || r.kind === 'double' || r.kind === 'homer').length;
    const homers = s.results.filter(r => r.kind === 'homer').length;
    return {
      score: `${s.score}점`,
      status: `공 ${Math.min(s.n + (s.phase === 'hit' ? 0 : 1), s.total)}/${s.total} · 안타 ${hits} · 홈런 ${homers} · 연속 ${s.streak}`,
      canHelp: BatRules.canHelp(s),
    };
  },
  react(v, s, t) {
    for (const e of s.events) {
      if (e.id <= v.lastEv) continue;
      v.lastEv = e.id;
      if (e.type === 'swing') v.swingAt = t;
      else if (BT_WORDS[e.type]) {
        v.res = s.pitch.hit;
        v.resAt = t;
        const hit = e.type === 'single' || e.type === 'double' || e.type === 'homer';
        const text = hit ? `${BT_WORDS[e.type]} ${e.dist}m +${e.points}` : BT_WORDS[e.type];
        v.pop(text, 60, 132, hit ? 'gold' : 'miss');
        if (hit) { SH_fx(v, 'sparkle', 58, BT_PLATE_Y, t); SH_shake(v, t, e.type === 'homer' ? 0.3 : 0.12); }
        if (e.type === 'homer') v.cheerUntil = t + 2.2;
      } else if (e.type === 'more') v.pop('공 3개 더', 60, 90, 'gold');
    }
  },
  draw(ctx, S, L, s, v, t) {
    const C = S.C, ox = L.ox, oy = L.oy, tick = Math.floor(t * 5), p = s.pitch;
    PW_crowd(ctx, S, ox - 4, oy + BT_WALL - 30, 128, tick, t < v.cheerUntil, 2, 12, v.calm);
    // two fielders in the outfield
    PW_person(ctx, S, S.students[3].idle[v.calm ? 0 : (tick >> 1) & 1], ox + 28, oy + 84, false);
    PW_person(ctx, S, S.students[6].idle[v.calm ? 0 : ((tick >> 1) + 1) & 1], ox + 92, oy + 84, false);
    // pitcher: rocks back during the windup with the tell glowing in the hand, arms up at the release
    const P = S.students[1];
    const wind = p && s.phase === 'windup' ? (s.tick - p.start) / Math.max(1, p.windup) : 1;
    const up = p && (s.phase === 'windup' ? wind > 0.55 : s.phase === 'pitch' && s.tick - p.release < 18);
    PW_person(ctx, S, up ? P.hop : P.idle[0], ox + BT_MOUND[0], oy + BT_MOUND[1] - 4 - (up ? 1 : 0), false);
    if (p && s.phase === 'windup') {
      const g = BT_tells(S)[p.type], gx = ox + BT_RELEASE[0] + (up ? 0 : 3), gy = oy + BT_RELEASE[1] + (up ? -2 : 6);
      PW_glow(ctx, C, gx, gy, 4);
      ctx.drawImage(g, gx - 2, gy - 2);
      if (p.type === 'curve' && !v.calm) ctx.drawImage(S.marker[1], Math.round(gx - 1 + Math.cos(t * 9) * 4), Math.round(gy - 1 + Math.sin(t * 9) * 4));
    }
    // the ball: pitched toward the plate, then batted into the field (or past the batter)
    let ball = null;
    if (p && s.phase === 'pitch') ball = BT_pitchAt(p, Math.min(1.15, (s.tick - p.release) / p.flight));
    else if (p && s.phase === 'hit' && v.res) {
      const a = t - v.resAt, h = BT_hitAt(v.res, a);
      if (h) {
        ball = h[3] < 1 || v.res.kind !== 'homer' ? h : null;
        if (v.res.kind === 'homer' && h[3] >= 1 && !v.fired) { v.fired = true; SH_fx(v, 'burst', h[0], BT_WALL - 6, t); }
      } else {
        const u = Math.min(1.3, 1 + a * 1.2);
        ball = u < 1.3 ? BT_pitchAt(p, u) : null;
      }
    }
    if (s.phase !== 'hit') v.fired = false;
    if (ball) {
      const [bx, by, d] = ball;
      ctx.drawImage(S.baseBall[Math.min(18, d)][tick & 1], Math.round(ox + bx - d / 2), Math.round(oy + by - d / 2));
    }
    // batter: our student from behind, twice the size, and the bat sweeping through on a swing
    const B = S.player, bx0 = ox + 30, by0 = oy + 140;
    ctx.drawImage(B.back, bx0, by0, 28, 36);
    const a = t - v.swingAt, sw = a < 0 ? 0 : Math.min(1, a / 0.12);
    const ang = v.calm ? (a < 0.4 ? 3.1 : -1) : -1 + sw * 4.1 - (a > 0.6 ? Math.min(1, (a - 0.6) * 3) * 4.1 : 0);
    const hx = bx0 + 20, hy = by0 + 16, len = 22;
    const ex = Math.round(hx + Math.cos(ang) * len), ey = Math.round(hy + Math.sin(ang) * len * 0.6);
    PW_line(ctx, C.outline, hx, hy + 1, ex, ey + 1);
    PW_line(ctx, C['bat-dark'], hx, hy, ex, ey);
    PW_line(ctx, C['bat-wood'], hx, hy - 1, ex, ey - 1);
    ctx.drawImage(S.cat[v.calm ? 0 : (tick >> 2) & 1], ox + 100, oy + 160);
  },
  helped(v) { v.pop('공 3개 더', 60, 90, 'gold'); },
  resultLines: r => [['안타', `${r.hits} / ${r.pitches}`], ['홈런', `${r.homers}`], ['가장 먼 홈런', r.longest ? `${r.longest}m` : '-'], ['가장 긴 연속', `${r.best}`]],
  scoreText: r => `${r.score}점`,
  bestText: v => (v == null ? '-' : `${v}점`),
  howto: '공 20개를 칩니다. 던지기 전 투수 손의 빛으로 공을 알아봅니다: 흰빛은 빠른 직구, 파란빛은 느린 공, 보랏빛은 휘는 커브. 공이 타석에 올 때 화면을 누르면(스페이스 키도 됨) 휘두릅니다. 정확할수록 홈런, 조금 이르면 왼쪽, 늦으면 오른쪽으로 날아가고 크게 빗나가면 파울이나 헛스윙입니다. 안타 10점, 2루타 20점, 홈런 40점에 거리 점수와 연속 점수를 더합니다.',
  preview(ctx, S, t, w, h) {
    const C = S.C, u = (t % 2.4) / 0.9;
    PW_rect(ctx, C.sky, 0, 0, w, 12);
    PW_rect(ctx, C.stone, 0, 6, w, 8);
    PW_rect(ctx, C['stone-light'], 0, 6, w, 1);
    PW_rect(ctx, C.lawn, 0, 14, w, h - 14);
    for (let y = h - 2; y > 18; y--) { const half = (h - 2 - y) * 0.9; if (half < 22) PW_rect(ctx, C.dirt, Math.round(w / 2 - half), y, Math.round(2 * half), 1); }
    PW_person(ctx, S, u > 0.2 && u < 0.5 ? S.students[1].hop : S.students[1].idle[0], w / 2, 22, false);
    ctx.drawImage(S.player.back, 12, h - 20);
    const hit = u > 1;
    const sw = hit ? Math.min(1, (u - 1) * 6) : 0, ang = -1 + sw * 4.1;
    PW_line(ctx, C['bat-wood'], 24, h - 12, Math.round(24 + Math.cos(ang) * 12), Math.round(h - 12 + Math.sin(ang) * 7));
    if (!hit) { const d = Math.max(2, Math.round(2 + 4 * u)); ctx.drawImage(S.baseBall[d][0], Math.round(w / 2 - d / 2), Math.round(20 + (h - 32) * u * u)); }
    else if (u < 2.2) { const a = u - 1; ctx.drawImage(S.baseBall[Math.max(2, Math.round(5 - 3 * a))][0], Math.round(w / 2 + a * 14), Math.round(h - 14 - a * 40)); }
    else ctx.drawImage(S.sparkle[Math.min(2, Math.floor((u - 2.2) * 6))], w / 2 + 12, 6);
  },
};
SPORTS.bat = BAT_SPORT;
