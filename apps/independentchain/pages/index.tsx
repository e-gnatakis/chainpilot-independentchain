import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Activity, Blocks, Wallet, Layers3, Wrench, RefreshCw, Search, ShieldCheck, Database, ExternalLink, AlertTriangle, TrendingUp } from 'lucide-react';

type Tab = 'markets' | 'network' | 'dapps' | 'tokens' | 'defi' | 'tools' | 'scams';
const tabs: { id: Tab; label: string; icon: any }[] = [
  { id: 'markets', label: 'Market Overview', icon: TrendingUp },
  { id: 'network', label: 'Network Observatory', icon: Activity },
  { id: 'dapps', label: 'dApp Intelligence', icon: Blocks },
  { id: 'tokens', label: 'Token & Wallet Research', icon: Wallet },
  { id: 'defi', label: 'Protocol & DeFi Analytics', icon: Layers3 },
  { id: 'tools', label: 'On-chain Tools', icon: Wrench },
  { id: 'scams', label: 'Rugpull & Scam Intel', icon: AlertTriangle },
];
const fmt = (v: any, d = 2) => v === null || v === undefined ? '—' : typeof v === 'number' ? new Intl.NumberFormat('en-US', { maximumFractionDigits: d }).format(v) : String(v);
const short = (v: string) => v ? v.slice(0, 6) + '…' + v.slice(-5) : '—';
const usd = (v: any, digits = 2) => v === null || v === undefined ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: digits }).format(v);
const pct = (v: any) => v === null || v === undefined ? '—' : (v > 0 ? '+' : '') + fmt(v, 2) + '%';

function Panel({ title, subtitle, children }: any) {
  return <section className="panel"><div className="panel-head"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div></div>{children}</section>;
}
function Metric({ label, value, note }: any) {
  return <div className="metric"><span>{label}</span><strong>{value ?? '—'}</strong><small>{note}</small></div>;
}
function SlotHistoryChart({ points }: { points: any[] }) {
  const observations = (points || [])
    .filter((point: any) => Number.isFinite(Number(point.currentSlot)) && point.observedAt)
    .sort((a: any, b: any) => new Date(a.observedAt).getTime() - new Date(b.observedAt).getTime())
    .slice(-80);
  if (observations.length < 2) {
    return <p className="muted">At least two stored observations are needed before a history line can be shown.</p>;
  }
  const slots = observations.map((point: any) => Number(point.currentSlot));
  const minSlot = Math.min(...slots);
  const maxSlot = Math.max(...slots);
  const range = Math.max(1, maxSlot - minSlot);
  const coordinates = slots.map((slot: number, index: number) => ({
    x: 34 + (index / Math.max(1, slots.length - 1)) * 692,
    y: 126 - ((slot - minSlot) / range) * 92
  }));
  const line = coordinates.map((point: any) => point.x.toFixed(1) + ',' + point.y.toFixed(1)).join(' ');
  const firstTime = new Date(observations[0].observedAt);
  const lastTime = new Date(observations[observations.length - 1].observedAt);
  return <div className="slot-chart">
    <div className="slot-chart-head"><span>CONFIRMED SLOT · STORED OBSERVATIONS</span><strong>{fmt(maxSlot - minSlot, 0)} slot span</strong></div>
    <svg viewBox="0 0 760 158" role="img" aria-label="Confirmed Solana slot observations over time">
      <line x1="34" y1="24" x2="726" y2="24" className="slot-chart-grid"/>
      <line x1="34" y1="70" x2="726" y2="70" className="slot-chart-grid"/>
      <line x1="34" y1="126" x2="726" y2="126" className="slot-chart-grid"/>
      <polyline points={line} className="slot-chart-line"/>
      {coordinates.filter((point: any, index: number) => index === 0 || index === coordinates.length - 1).map((point: any, index: number) => <circle key={index} cx={point.x} cy={point.y} r="4" className="slot-chart-point"/>)}
    </svg>
    <div className="slot-chart-axis"><span>{firstTime.toLocaleString()}</span><span>{lastTime.toLocaleString()}</span></div>
    <div className="slot-chart-range"><span>Min {fmt(minSlot, 0)}</span><span>Max {fmt(maxSlot, 0)}</span><span>{observations.length} points plotted</span></div>
    <p className="muted">Only stored observations are plotted. The connecting line is a visual guide; missing intervals are not reconstructed or interpolated.</p>
  </div>;
}

function JsonRows({ rows }: { rows: any[] }) {
  if (!rows?.length) return <p className="muted">No records returned by this query.</p>;
  return <div className="rows">{rows.map((row, i) => <div className="data-row" key={i}><code>{row.signature || row.address || row.mint || row.pubkey || 'Record ' + (i + 1)}</code><span>{row.err ? 'Failed' : row.blockTime ? new Date(row.blockTime * 1000).toLocaleString() : row.amount ? row.amount : 'Observed'}</span></div>)}</div>;
}

export default function Home() {
  const [tab, setTab] = useState<Tab>('network');
  const [network, setNetwork] = useState<any>(null);
  const [marketData, setMarketData] = useState<any>(null);
  const [marketSearch, setMarketSearch] = useState('');
  const [marketOrder, setMarketOrder] = useState('rank');
  const [history, setHistory] = useState<any>(null);
  const [dapps, setDapps] = useState<any>(null);
  const [ecosystem, setEcosystem] = useState<any>(null);
  const [scamIntel, setScamIntel] = useState<any>(null);
  const [riskChain, setRiskChain] = useState('1');
  const [riskAddress, setRiskAddress] = useState('');
  const [riskResult, setRiskResult] = useState<any>(null);
  const [riskBusy, setRiskBusy] = useState(false);
  const [riskError, setRiskError] = useState('');
  const [tvl, setTvl] = useState<any>(null);
  const [protocols, setProtocols] = useState<any>(null);
  const [token, setToken] = useState<any>(null);
  const [wallet, setWallet] = useState<any>(null);
  const [addressResult, setAddressResult] = useState<any>(null);
  const [txResult, setTxResult] = useState<any>(null);
  const [mint, setMint] = useState('');
  const [walletAddress, setWalletAddress] = useState('');
  const [address, setAddress] = useState('');
  const [signature, setSignature] = useState('');
  const [busy, setBusy] = useState('');
  const [errorText, setErrorText] = useState('');

  const loadMarkets = useCallback(async () => {
    setBusy('markets'); setErrorText('');
    try { const r = await api.get('/api/market/overview'); setMarketData(r.data); }
    catch (e: any) { setErrorText(e?.message || 'Market data query failed'); }
    finally { setBusy(''); }
  }, []);
  const loadNetwork = useCallback(async () => {
    setBusy('network'); setErrorText('');
    try {
      const [n, h] = await Promise.all([api.get('/api/solana/network'), api.get('/api/solana/history?hours=24')]);
      setNetwork(n.data); setHistory(h.data);
    } catch (e: any) { setErrorText(e?.message || 'Network query failed'); }
    finally { setBusy(''); }
  }, []);
  const loadDapps = useCallback(async () => {
    setBusy('dapps'); setErrorText('');
    try { const [r,e] = await Promise.all([api.get('/api/research/dapps'),api.get('/api/research/ecosystem')]); setDapps(r.data); setEcosystem(e.data); }
    catch (e: any) { setErrorText(e?.message || 'dApp query failed'); }
    finally { setBusy(''); }
  }, []);
  const loadProtocols = useCallback(async () => {
    setBusy('defi'); setErrorText('');
    try { const [r,t] = await Promise.all([api.get('/api/research/protocols'),api.get('/api/research/tvl')]); setProtocols(r.data); setTvl(t.data); }
    catch (e: any) { setErrorText(e?.message || 'Protocol query failed'); }
    finally { setBusy(''); }
  }, []);
  const loadScams = useCallback(async () => {
    setBusy('scams'); setErrorText('');
    try { const r = await api.get('/api/research/scams'); setScamIntel(r.data); }
    catch (e: any) { setErrorText(e?.message || 'Scam intelligence query failed'); }
    finally { setBusy(''); }
  }, []);
  const lookupTokenRisk = async () => {
    setRiskBusy(true); setRiskError(''); setRiskResult(null);
    try { const r = await api.get('/api/research/token-security?chain=' + encodeURIComponent(riskChain) + '&address=' + encodeURIComponent(riskAddress)); setRiskResult(r.data); }
    catch (e:any) { setRiskError(e?.message || 'Token security lookup failed'); }
    finally { setRiskBusy(false); }
  };
  const lookupToken = async () => { setBusy('token'); setErrorText(''); try { const r = await api.get('/api/research/token?mint=' + encodeURIComponent(mint)); setToken(r.data); } catch (e: any) { setErrorText(e?.message || 'Token query failed'); } finally { setBusy(''); } };
  const lookupWallet = async () => { setBusy('wallet'); setErrorText(''); try { const r = await api.get('/api/research/wallet?address=' + encodeURIComponent(walletAddress)); setWallet(r.data); } catch (e: any) { setErrorText(e?.message || 'Wallet query failed'); } finally { setBusy(''); } };
  const lookupAddress = async () => { setBusy('address'); setErrorText(''); try { const r = await api.get('/api/tools/address?address=' + encodeURIComponent(address)); setAddressResult(r.data); } catch (e: any) { setErrorText(e?.message || 'Address query failed'); } finally { setBusy(''); } };
  const lookupTx = async () => { setBusy('transaction'); setErrorText(''); try { const r = await api.get('/api/tools/transaction?signature=' + encodeURIComponent(signature)); setTxResult(r.data); } catch (e: any) { setErrorText(e?.message || 'Transaction query failed'); } finally { setBusy(''); } };

  useEffect(() => { void loadNetwork(); }, [loadNetwork]);
  useEffect(() => { if (tab === 'markets' && !marketData) void loadMarkets(); }, [tab, marketData, loadMarkets]);
  useEffect(() => { if (tab === 'dapps' && !dapps) void loadDapps(); if (tab === 'defi' && !protocols) void loadProtocols(); if (tab === 'scams' && !scamIntel) void loadScams(); }, [tab, dapps, protocols, scamIntel, loadDapps, loadProtocols, loadScams]);

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#"><span className="brand-mark">IC</span><span>independent<span className="brand-accent">chain</span><small>ON-CHAIN INTELLIGENCE</small></span></a>
      <div className="nav-label">RESEARCH WORKSPACE</div>
      <nav>{tabs.map(t => { const Icon = t.icon; return <button key={t.id} className={tab === t.id ? 'nav-item active' : 'nav-item'} onClick={() => { setTab(t.id); setErrorText(''); }}><Icon size={17}/>{t.label}</button>; })}</nav>
      <div className="sidebar-note"><ShieldCheck size={17}/><b>Evidence, not influence.</b><p>Primary RPC observations. No paid rankings. Unknowns remain unknown.</p></div>
      <div className="sidebar-foot">BETA 0.2 · SOLANA MAINNET</div>
    </aside>
    <main className="main">
      <header className="topbar"><div><span>INDEPENDENTCHAIN / BETA</span><h1>{tabs.find(t => t.id === tab)?.label}</h1></div><button className="refresh" onClick={() => tab === 'markets' ? void loadMarkets() : tab === 'network' ? void loadNetwork() : tab === 'dapps' ? void loadDapps() : tab === 'defi' ? void loadProtocols() : tab === 'scams' ? void loadScams() : setErrorText('Run a lookup to refresh this view.')} disabled={!!busy}><RefreshCw size={15}/> Refresh</button></header>
      <div className="content">
        {errorText && <div className="error-banner">{errorText}</div>}
        {busy && <div className="loading-line">Querying Solana mainnet RPC…</div>}

        {tab === 'markets' && <>
          <div className="intro"><div><span className="eyebrow">00 / DIGITAL ASSET MARKETS</span><h2>Crypto market overview.</h2><p>Market prices, capitalization and trading activity from a disclosed public data provider.</p></div><span className="source-chip">PROVIDER DATA · USD</span></div>
          {marketData?.accessMode === 'keyless-evaluation' && <div className="market-preview-note"><strong>Preview access only.</strong> This screen is using CoinMarketCap's keyless evaluation API. Configure the free Basic API key as COINMARKETCAP_API_KEY before production; the production endpoint is intentionally disabled without it.</div>}
          <div className="metric-grid market-global">
            <Metric label="TOTAL MARKET CAP" value={usd(marketData?.global?.marketCapUsd, 0)} note="Provider-reported global market capitalization"/>
            <Metric label="24H TRADING VOLUME" value={usd(marketData?.global?.volume24hUsd, 0)} note="Reported 24-hour volume"/>
            <Metric label="BITCOIN DOMINANCE" value={marketData?.global?.bitcoinDominancePct == null ? '—' : fmt(marketData.global.bitcoinDominancePct, 2) + '%'} note="Share of reported market cap"/>
            <Metric label="MARKET CAP CHANGE · 24H" value={pct(marketData?.global?.marketCapChange24hPct)} note={fmt(marketData?.global?.cryptocurrencies, 0) + ' tracked cryptocurrencies'}/>
          </div>
          <Panel title="Cryptocurrency rankings" subtitle={marketData?.methodology || 'Loading provider market data.'}>
            <div className="market-toolbar">
              <div className="market-search"><Search size={16}/><input value={marketSearch} onChange={e => setMarketSearch(e.target.value)} placeholder="Search name or ticker"/></div>
              <select value={marketOrder} onChange={e => setMarketOrder(e.target.value)} aria-label="Sort market assets"><option value="rank">Sort: Market rank</option><option value="volume">Sort: 24h volume</option></select>
            </div>
            <div className="table-wrap market-table-wrap"><table className="market-table"><thead><tr><th>#</th><th>ASSET</th><th>PRICE</th><th>24H</th><th>7D</th><th>MARKET CAP</th><th>24H VOLUME</th></tr></thead><tbody>
              {[...(marketData?.assets || [])].filter((asset:any) => (asset.name + ' ' + asset.symbol).toLowerCase().includes(marketSearch.toLowerCase())).sort((a:any,b:any) => marketOrder === 'volume' ? (b.volume24hUsd || 0) - (a.volume24hUsd || 0) : a.rank - b.rank).map((asset:any) => <tr key={asset.id}><td className="market-rank">{asset.rank}</td><td><div className="market-asset"><span className="market-coin" aria-label={`${asset.name} logo`}><span className="market-coin-fallback">{asset.symbol.slice(0,1)}</span><img src={asset.logoUrl} alt="" loading="lazy" onError={(e:any) => { e.currentTarget.style.display = "none"; }}/></span><span><strong>{asset.name}</strong><small>{asset.symbol}</small></span></div></td><td className="market-price">{usd(asset.priceUsd, asset.priceUsd < 1 ? 6 : 2)}</td><td className={asset.change24hPct >= 0 ? 'market-positive' : 'market-negative'}>{pct(asset.change24hPct)}</td><td className={asset.change7dPct >= 0 ? 'market-positive' : 'market-negative'}>{pct(asset.change7dPct)}</td><td>{usd(asset.marketCapUsd, 0)}</td><td>{usd(asset.volume24hUsd, 0)}</td></tr>)}
            </tbody></table></div>
            {!marketData?.assets?.length && <p className="muted">No market records are available. Refresh to retry the provider request.</p>}
            <div className="market-footnote"><span>Source: <a href={marketData?.sourceUrl || 'https://coinmarketcap.com/api/'} target="_blank" rel="noreferrer">Data provided by CoinMarketCap</a></span><span>Fetched: {marketData?.sampledAt ? new Date(marketData.sampledAt).toLocaleString() : '—'} · Provider updated: {marketData?.providerUpdatedAt ? new Date(marketData.providerUpdatedAt).toLocaleString() : 'not supplied'}</span></div>
          </Panel>
        </>}
\n        {tab === 'network' && <><div className="intro"><div><span className="eyebrow">01 / NETWORK OBSERVATORY</span><h2>Measure the network as it is.</h2><p>Live RPC response plus stored observations. Sampled metrics are explicitly labelled.</p></div><span className="source-chip">PUBLIC MAINNET RPC</span></div>
          <div className="metric-grid">
            <Metric label="CLUSTER HEALTH" value={network?.status === 'healthy' ? 'Operational' : network?.status || 'Loading'} note="getHealth response"/>
            <Metric label="CONFIRMED SLOT" value={fmt(network?.currentSlot, 0)} note="getSlot · confirmed"/>
            <Metric label="SAMPLED TPS" value={network?.sampleTps == null ? '—' : fmt(network.sampleTps, 1)} note={fmt(network?.sampledTransactions, 0) + ' transactions / ' + fmt(network?.samplePeriodSeconds, 0) + ' sec sample'}/>
            <Metric label="EPOCH PROGRESS" value={network?.epochProgress == null ? '—' : fmt(network.epochProgress, 2) + '%'} note={'Epoch ' + fmt(network?.epoch, 0)}/>
          </div>
          <Panel title="Validator observations" subtitle="Current vote-account set returned by getVoteAccounts. Accounts are not equivalent to independent operators.">
            <div className="metric-grid compact"><Metric label="CURRENT VOTE ACCOUNTS" value={fmt(network?.validatorMetrics?.currentVoteAccounts, 0)} note="Current set"/><Metric label="DELINQUENT VOTE ACCOUNTS" value={fmt(network?.validatorMetrics?.delinquentVoteAccounts, 0)} note="Delinquent set"/><Metric label="ACTIVATED STAKE" value={network?.validatorMetrics?.currentActivatedStakeSol == null ? '—' : fmt(network.validatorMetrics.currentActivatedStakeSol, 0) + ' SOL'} note="Current vote-account stake"/><Metric label="TOP 10 SHARE" value={network?.validatorMetrics?.top10StakeSharePct == null ? '—' : fmt(network.validatorMetrics.top10StakeSharePct, 1) + '%'} note="Share of current-set stake"/></div>
          </Panel>
          <Panel title="Stored slot observations" subtitle={fmt(history?.totalObservations, 0) + ' actual records · last 24 hours · no interpolation'}>
            <p className="muted">Read-only dashboard view. Historical observations are written by the scheduled hourly sampler, not by page visits or refreshes.</p>
            <SlotHistoryChart points={history?.points || []}/>
            <div className="history-list">{(history?.points || []).slice(-12).reverse().map((p: any, i: number) => <div className="data-row" key={i}><span>{new Date(p.observedAt).toLocaleString()}</span><strong>Slot {fmt(p.currentSlot, 0)}</strong><span>Epoch {fmt(p.epoch, 0)}</span></div>)}</div>
            {(!history?.points?.length) && <p className="muted">No stored observations in this window yet.</p>}
          </Panel>
        </>}

        {tab === 'dapps' && <><div className="intro"><div><span className="eyebrow">02 / DAPP INTELLIGENCE</span><h2>Program-level activity, sampled.</h2><p>Curated program registry with on-chain executable checks and recent address-signature observations.</p></div><span className="beta-chip">BETA · LIMITED COVERAGE</span></div>
          <div className="cards">{(dapps?.programs || []).map((p: any) => <article className="result-card" key={p.id}><div className="card-kicker">{p.category} <span className={p.executable ? 'status-good' : 'status-warn'}>{p.status}</span></div><h3>{p.name}</h3><code>{p.id}</code><div className="metric-grid compact"><Metric label="OBSERVED SIGNATURES" value={fmt(p.observedSignatures, 0)} note="Latest 20 returned"/><Metric label="EXECUTABLE" value={p.executable === null ? 'Unknown' : p.executable ? 'Yes' : 'No'} note="Account metadata"/></div>{p.latestObserved && <small>Latest returned block time: {new Date(p.latestObserved * 1000).toLocaleString()}</small>}</article>)}</div>
          <Panel title="Protocol ecosystem directory" subtitle={ecosystem?.methodology || 'Loading provider directory.'}>
            <div className="table-wrap"><table><thead><tr><th>Protocol</th><th>Category</th><th>Chains</th><th>TVL (USD)</th><th>24h</th><th>7d</th></tr></thead><tbody>{(ecosystem?.protocols || []).slice(0,40).map((p:any)=><tr key={p.id || p.slug}><td><strong>{p.name}</strong>{p.url && <div><a href={p.url} target="_blank" rel="noreferrer">Official site <ExternalLink size={11}/></a></div>}</td><td>{p.category}</td><td>{(p.chains||[]).slice(0,3).join(', ')}{(p.chains||[]).length>3?'…':''}</td><td>{fmt(p.tvlUsd,0)}</td><td>{p.change1d==null?'—':fmt(p.change1d,2)+'%'}</td><td>{p.change7d==null?'—':fmt(p.change7d,2)+'%'}</td></tr>)}</tbody></table></div>
            <p className="muted">Showing up to 40 of {fmt(ecosystem?.count,0)} returned protocols. Rankings are sorted by provider-reported TVL, not editorial endorsement.</p>
          </Panel>
          <Panel title="Coverage & methodology" subtitle={dapps?.methodology || 'Data will appear after the first successful RPC query.'}><p className="muted">Registry is curated, not exhaustive. A program signature count is not the number of successful calls, users, or total transactions. Program IDs and executable status are checked against mainnet.</p></Panel>
        </>}

        {tab === 'tokens' && <><div className="intro"><div><span className="eyebrow">03 / TOKEN & WALLET RESEARCH</span><h2>Inspect assets and addresses.</h2><p>Live mint supply, largest token accounts, wallet balances and recent signatures.</p></div><span className="source-chip">SOLANA RPC</span></div>
          <Panel title="Token mint lookup" subtitle="Enter a SPL token mint address.">
            <div className="lookup"><input value={mint} onChange={e => setMint(e.target.value)} placeholder="Token mint address"/><button onClick={() => void lookupToken()} disabled={!mint || !!busy}>Inspect token</button></div>
            {token && <><div className="metric-grid compact"><Metric label="TOTAL SUPPLY" value={token.supply?.uiAmountString ?? '—'} note={'Decimals: ' + fmt(token.supply?.decimals, 0)}/><Metric label="RAW SUPPLY" value={token.supply?.amount ?? '—'} note="Base units"/><Metric label="LARGEST ACCOUNTS" value={fmt(token.largestAccounts?.value?.length, 0)} note="RPC top-account sample"/></div><div className="rows">{(token.largestAccounts?.value || []).map((a: any) => <div className="data-row" key={a.address}><code>{short(a.address)}</code><strong>{a.uiAmountString}</strong></div>)}</div><p className="muted">{token.caveat}</p></>}
          </Panel>
          <Panel title="Wallet lookup" subtitle="Inspect native SOL balance, token accounts and recent signatures.">
            <div className="lookup"><input value={walletAddress} onChange={e => setWalletAddress(e.target.value)} placeholder="Wallet address"/><button onClick={() => void lookupWallet()} disabled={!walletAddress || !!busy}>Inspect wallet</button></div>
            {wallet && <><div className="metric-grid compact"><Metric label="NATIVE BALANCE" value={fmt(wallet.balanceSol, 6) + ' SOL'} note="getBalance · confirmed"/><Metric label="TOKEN ACCOUNTS" value={fmt(wallet.tokenAccounts?.length, 0)} note="Parsed SPL token accounts"/><Metric label="RECENT SIGNATURES" value={fmt(wallet.recentSignatures?.length, 0)} note="Latest 20"/></div><div className="rows">{(wallet.tokenAccounts || []).slice(0, 20).map((a: any, i: number) => <div className="data-row" key={i}><code>{short(a.mint)}</code><strong>{a.amount} <small>{a.state}</small></strong></div>)}</div><JsonRows rows={wallet.recentSignatures || []}/><p className="muted">{wallet.caveat}</p></>}
          </Panel>
        </>}

        {tab === 'defi' && <><div className="intro"><div><span className="eyebrow">04 / PROTOCOL & DEFI ANALYTICS</span><h2>Observe selected protocol activity.</h2><p>Small, reproducible samples of recent program-address signatures and transaction metadata.</p></div><span className="beta-chip">SAMPLED · NOT TVL</span></div>
          <div className="cards">{(protocols?.programs || []).map((p: any) => <article className="result-card" key={p.id}><div className="card-kicker">{p.category}<span className={p.status === 'available' ? 'status-good' : 'status-warn'}>{p.status}</span></div><h3>{p.name}</h3><code>{p.id}</code><div className="metric-grid compact"><Metric label="SIGNATURES RETURNED" value={fmt(p.observedSignatures, 0)} note="Latest 12 requested"/><Metric label="TX INSPECTED" value={fmt(p.inspectedTransactions, 0)} note="Up to 6 per program"/><Metric label="SUCCESSFUL TX" value={fmt(p.successfulTransactions, 0)} note="Within fetched sample"/><Metric label="SAMPLED FEES" value={p.sampledFeesSol == null ? '—' : fmt(p.sampledFeesSol, 6) + ' SOL'} note="Fetched transaction fees"/><Metric label="FEE PAYERS" value={fmt(p.distinctSampledFeePayers, 0)} note="Distinct sampled fee-payer addresses"/></div></article>)}</div>
          <Panel title="Historical DeFi TVL observations" subtitle={tvl?.methodology || 'Loading stored observations.'}>
            <div className="rows">{(tvl?.observations || []).slice(0,20).map((o:any,i:number)=><div className="data-row" key={i}><span>{o.network}</span><strong>${fmt(Number(o.tvl_usd),0)}</strong><small>{o.observed_at ? new Date(o.observed_at).toLocaleString() : '—'}</small></div>)}</div>
            <p className="muted">Latest 20 stored observations from our existing ingestion pipeline. Provider methodology and timestamp are retained.</p>
          </Panel>
          <Panel title="What these numbers do not mean" subtitle={protocols?.methodology || 'Awaiting RPC sample.'}><p className="muted">This beta does not claim protocol revenue, TVL, market share, complete transaction volume or unique humans. Fees are transaction network fees in the inspected sample, not protocol revenue. Program-address signature queries can return transactions that only reference a program.</p></Panel>
        </>}

        {tab === 'tools' && <><div className="intro"><div><span className="eyebrow">05 / ON-CHAIN TOOLS</span><h2>Query the chain directly.</h2><p>Account metadata, recent address signatures and parsed transaction details from public RPC.</p></div><span className="source-chip">READ ONLY</span></div>
          <Panel title="Address inspector" subtitle="Check whether an account exists, its owner program, SOL balance and latest 15 signatures.">
            <div className="lookup"><input value={address} onChange={e => setAddress(e.target.value)} placeholder="Account / program address"/><button onClick={() => void lookupAddress()} disabled={!address || !!busy}>Inspect address</button></div>
            {addressResult && <><div className="metric-grid compact"><Metric label="ACCOUNT EXISTS" value={addressResult.exists ? 'Yes' : 'No'} note="getAccountInfo"/><Metric label="SOL BALANCE" value={fmt(addressResult.balanceSol, 6)} note="Confirmed balance"/><Metric label="EXECUTABLE" value={addressResult.executable == null ? '—' : String(addressResult.executable)} note="Program account flag"/></div><p className="muted">Owner: <code>{addressResult.owner || '—'}</code></p><JsonRows rows={addressResult.recentSignatures || []}/><p className="muted">{addressResult.caveat}</p></>}
          </Panel>
          <Panel title="Transaction inspector" subtitle="Paste a transaction signature to retrieve parsed metadata and instructions.">
            <div className="lookup"><input value={signature} onChange={e => setSignature(e.target.value)} placeholder="Transaction signature"/><button onClick={() => void lookupTx()} disabled={!signature || !!busy}>Inspect transaction</button></div>
            {txResult && (txResult.found ? <><div className="metric-grid compact"><Metric label="STATUS" value={txResult.status} note="meta.err"/><Metric label="SLOT" value={fmt(txResult.slot, 0)} note="Confirmed slot"/><Metric label="NETWORK FEE" value={fmt(txResult.feeSol, 9) + ' SOL'} note="Transaction fee"/></div><p className="muted">Block time: {txResult.blockTime ? new Date(txResult.blockTime * 1000).toLocaleString() : 'Unavailable'}</p><h3 className="subhead">Account keys</h3><div className="rows">{(txResult.accountKeys || []).map((k: string) => <div className="data-row" key={k}><code>{k}</code></div>)}</div><h3 className="subhead">Parsed instructions</h3><pre className="json">{JSON.stringify(txResult.instructions, null, 2)}</pre></> : <p className="muted">Transaction not found by this RPC node.</p>)}
          </Panel>
        </>}
        {tab === 'scams' && <><div className="intro"><div><span className="eyebrow">06 / RUGPULL & SCAM INTELLIGENCE</span><h2>Evidence before accusation.</h2><p>Incident tracking will distinguish confirmed losses, verified malicious contracts and unconfirmed risk signals.</p></div><span className="beta-chip">FEED INTEGRATION PENDING</span></div>
          <Panel title="Live token risk lookup" subtitle="Query provider security indicators for a token contract or Solana mint. This is an assessment aid, not a fraud verdict.">
            <div className="lookup"><select value={riskChain} onChange={e=>setRiskChain(e.target.value)}><option value="1">Ethereum</option><option value="42161">Arbitrum</option><option value="10">Optimism</option><option value="56">BNB Chain</option><option value="8453">Base</option><option value="137">Polygon</option><option value="43114">Avalanche</option><option value="solana">Solana</option></select><input value={riskAddress} onChange={e=>setRiskAddress(e.target.value)} placeholder={riskChain==='solana'?'Solana mint address':'0x token contract address'}/><button onClick={()=>void lookupTokenRisk()} disabled={!riskAddress||riskBusy}>{riskBusy?'Checking…':'Check token risk'}</button></div>
            {riskError && <div className="error-banner">{riskError}</div>}
            {riskResult && <><div className="metric-grid compact"><Metric label="PROVIDER" value="GoPlus" note="External security API"/><Metric label="CHAIN" value={riskResult.chain==='solana'?'Solana':riskResult.chain} note="Provider chain identifier"/><Metric label="CHECKED" value={new Date(riskResult.checkedAt).toLocaleTimeString()} note="Server timestamp"/></div><pre className="json">{JSON.stringify({tokenSecurity:riskResult.tokenSecurity,rugpullAssessment:riskResult.rugpullAssessment},null,2)}</pre><p className="muted">{riskResult.methodology}</p><p className="muted">Source: <a href={riskResult.providerUrl} target="_blank" rel="noreferrer">GoPlus Security documentation <ExternalLink size={11}/></a></p></>}
            <p className="muted">Requires a GoPlus access token configured server-side. The app never stores that token in browser code. A provider flag is an indicator to investigate, not a definitive rugpull finding.</p>
          </Panel>
          <Panel title="Current intelligence feed" subtitle={scamIntel?.methodology || 'Checking configured sources.'}>
            <div className="metric-grid compact"><Metric label="CONFIRMED INCIDENTS" value={fmt(scamIntel?.incidents?.length,0)} note="Records in connected feed"/><Metric label="FEED STATUS" value={scamIntel?.status || 'Loading'} note="No inference from missing data"/><Metric label="LAST CHECK" value={scamIntel?.updatedAt ? new Date(scamIntel.updatedAt).toLocaleString() : '—'} note="API response time"/></div>
            <p className="muted">An empty feed does not mean there are no scams. We will not publish allegations until each record has attributable evidence, source links, timestamps, affected chain/address, verification status and confidence. Suspicion indicators will never be presented as proof of fraud.</p>
          </Panel>
          <Panel title="Incident classification"><div className="rows">{(scamIntel?.categories || []).map((c:string)=><div className="data-row" key={c}><strong>{c.replaceAll('_',' ')}</strong><span>Separate evidence class</span></div>)}</div></Panel>
        </>}
        <footer className="footer"><span>INDEPENDENTCHAIN · BETA 0.2</span><span>Source: Solana public mainnet-beta RPC · commitment: confirmed</span><span>Wallet addresses are not people · no paid rankings</span></footer>
      </div>
    </main>
  </div>;
}
