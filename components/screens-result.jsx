const RS_CARD = { background: 'var(--paper-warm)', border: '1px solid var(--hairline)', borderRadius: 16 };
const RS_LINE = { fontSize: 15, color: 'var(--ink-soft)', fontVariantNumeric: 'tabular-nums', display: 'flex', justifyContent: 'space-between', gap: 12 };

function ResultScreen({ result, store, offline = false, onAgain, onSport, onMain }) {
  const { report, earned, newBest } = result;
  const sport = SPORTS[report.sport];
  const best = store.progress[report.sport].best;
  const [others, setOthers] = React.useState(false);
  return (
    <ScreenPage width={420}>
      <div data-result="outcome" style={{ ...RS_CARD, padding: '18px 20px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontSize: 15, color: 'var(--ink-soft)' }}>{sport.name}</div>
        <div data-result="score" style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(40px, 12vw, 56px)', fontWeight: 800, lineHeight: 1.1, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>
          {sport.scoreText(report)}
        </div>
        {newBest && <div data-result="new-best" style={{ alignSelf: 'center', padding: '2px 12px', borderRadius: 999, background: 'var(--accent)', color: 'var(--accent-ink)', fontWeight: 700, fontSize: 15 }}>새 최고 기록</div>}
        <div data-result="best" style={{ fontSize: 15, color: 'var(--ink-soft)' }}>최고 기록 {sport.bestText(best)}</div>
        {report.helped && <div data-result="helped" style={{ fontSize: 14, color: 'var(--danger)' }}>도움을 써서 최고 기록에는 반영되지 않았습니다</div>}
      </div>
      <div style={{ ...RS_CARD, padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {sport.resultLines(report).map(([k, v]) => <div key={k} style={RS_LINE}><span>{k}</span><span style={{ color: 'var(--ink)', fontWeight: 600 }}>{v}</span></div>)}
      </div>
      <div data-result="coins" style={{ ...RS_CARD, padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--ink)' }}>코인</span>
          <CoinPill />
        </div>
        {!earned && <div style={RS_LINE}><span>코인 받는 중</span></div>}
        {earned && earned.lines.map(([label, n]) => <div key={label} data-earned style={RS_LINE}><span>{label}</span><span>+{n}</span></div>)}
        {earned && earned.error && <div style={{ ...RS_LINE, color: 'var(--danger)' }}>코인을 저장하지 못했습니다.</div>}
      </div>
      <StoreNotes store={store} offline={offline} />
      <PrimaryButton onClick={onAgain} disabled={store.loading}>다시 하기</PrimaryButton>
      <PrimaryButton variant="secondary" onClick={() => setOthers(x => !x)}>다른 종목</PrimaryButton>
      {others && (
        <div data-others style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {SportsProgress.SPORTS.filter(id => id !== report.sport).map(id => (
            <PrimaryButton key={id} variant="secondary" disabled={store.loading} onClick={() => onSport(id)}>{SPORTS[id].name}</PrimaryButton>
          ))}
        </div>
      )}
      <PrimaryButton variant="ghost" onClick={onMain}>메인으로</PrimaryButton>
      <AdSlot place="result" style={{ marginTop: 12 }} />
    </ScreenPage>
  );
}

Object.assign(window, { ResultScreen });
