import type { NextApiRequest, NextApiResponse } from 'next';

const RPC = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://xlybzptupdoyjloichhz.supabase.co';
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const GOPLUS_TOKEN = process.env.GOPLUS_ACCESS_TOKEN;
const PROGRAMS = [
  { name: 'Jupiter v6', category: 'DEX aggregator', id: 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4' },
  { name: 'Orca Whirlpool', category: 'AMM / liquidity', id: 'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc' },
  { name: 'Solana Stake Program', category: 'Staking infrastructure', id: 'Stake11111111111111111111111111111111111111' },
];
async function rpc(method: string, params: unknown[] = []) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: method, method, params }), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`RPC HTTP ${r.status}`);
  const j = await r.json() as any;
  if (j.error) throw new Error(j.error.message || 'RPC error');
  return j.result;
}
function send(res: NextApiResponse, status: number, data: unknown) { res.status(status).json(data); }
function validSolana(value: string) { return /^[1-9A-HJ-NP-Za-km-z]{32,100}$/.test(value); }
async function supabase(path: string, body?: unknown) {
  if (!KEY) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured on the server.');
  const r = await fetch(SUPABASE_URL + path, { method: body === undefined ? 'GET' : 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`Supabase HTTP ${r.status}`);
  return r.json();
}
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=30');
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  const parts = Array.isArray(req.query.path) ? req.query.path : [String(req.query.path || '')];
  const route = '/' + parts.join('/');
  const q = req.query;
  try {
    if (route === '/_healthcheck') return send(res, 200, { ok: true, service: 'independentchain-api', timestamp: new Date().toISOString() });
    if (route === '/market/overview') {
      res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=120');
      return send(res, 200, {
        status: 'indexer_pending',
        assets: [],
        global: null,
        source: 'IndependentChain native data engine',
        sampledAt: new Date().toISOString(),
        coverage: {
          indexedPools: null,
          indexedTokens: null,
          chains: ['solana'],
        },
        methodology: 'No third-party market-data aggregator is queried. Market rankings, global capitalization and volume remain unavailable until IndependentChain has collected and validated its own pool and token observations. Missing values are intentionally not estimated or replaced with zero.',
      });
    }
    if (route === '/solana/network') {
      const [health, slot, epochInfo, samples, votes] = await Promise.all([rpc('getHealth'), rpc('getSlot', [{ commitment: 'confirmed' }]), rpc('getEpochInfo', [{ commitment: 'confirmed' }]), rpc('getRecentPerformanceSamples', [1]), rpc('getVoteAccounts', [{ commitment: 'confirmed' }]).catch(() => null)]);
      const sample = Array.isArray(samples) ? samples[0] : null;
      const current = votes?.current || [];
      const stake = current.map((x: any) => Number(x.activatedStake));
      const validStake = stake.every((n: number) => Number.isFinite(n) && n >= 0);
      const total = validStake ? stake.reduce((a: number,b: number)=>a+b,0) : null;
      const top10 = validStake && total ? [...stake].sort((a:number,b:number)=>b-a).slice(0,10).reduce((a:number,b:number)=>a+b,0)/total*100 : null;
      const epoch = epochInfo as any;
      return send(res, 200, { status: health === 'ok' ? 'healthy' : 'unavailable', currentSlot: slot, epoch: epoch.epoch, slotIndex: epoch.slotIndex, slotsInEpoch: epoch.slotsInEpoch, epochProgress: epoch.slotsInEpoch ? epoch.slotIndex / epoch.slotsInEpoch * 100 : null, sampleTps: sample?.samplePeriodSecs ? sample.numTransactions / sample.samplePeriodSecs : null, samplePeriodSeconds: sample?.samplePeriodSecs ?? null, sampledTransactions: sample?.numTransactions ?? null, validatorMetrics: { status: Array.isArray(votes?.current) ? 'available' : 'unavailable', currentVoteAccounts: votes?.current?.length ?? null, delinquentVoteAccounts: votes?.delinquent?.length ?? null, currentActivatedStakeSol: total === null ? null : total/1e9, top10StakeSharePct: top10 }, updatedAt: new Date().toISOString(), source: 'Solana public mainnet-beta RPC', caveat: 'TPS is a bounded recent performance sample, not a continuous real-time rate. Vote-account counts are not counts of independent validator operators.' });
    }
    if (route === '/solana/history') {
      if (!KEY) return send(res,200,{status:'not_configured',points:[],totalObservations:0,windowHours:24,notice:'Supabase server key is not configured.'});
      const hours = [1,24,168].includes(Number(q.hours)) ? Number(q.hours) : 24;
      const history = await supabase('/rest/v1/rpc/get_solana_network_history', { p_hours: hours, p_limit: 240 });
      return send(res, 200, { status: 'available', ...(history as object), windowHours: hours });
    }
    if (route === '/research/dapps') {
      const programs = await Promise.all(PROGRAMS.slice(0,2).map(async p => { try { const [account, sigs] = await Promise.all([rpc('getAccountInfo',[p.id,{encoding:'base64',commitment:'confirmed'}]),rpc('getSignaturesForAddress',[p.id,{limit:20,commitment:'confirmed'}])]); return { ...p, executable: (account as any)?.value?.executable === true, owner: (account as any)?.value?.owner ?? null, observedSignatures: Array.isArray(sigs) ? sigs.length : 0, latestObserved: Array.isArray(sigs) ? sigs[0]?.blockTime ?? null : null, status: (account as any)?.value?.executable ? 'verified_on_chain' : 'not_verified' }; } catch { return { ...p, executable: null, owner: null, observedSignatures: null, latestObserved: null, status: 'rpc_unavailable' }; } }));
      return send(res,200,{ source:'Solana public mainnet-beta RPC', sampledAt:new Date().toISOString(), sampleLimit:20, programs, methodology:'Observed signatures returned for each program address. This bounded sample is not complete protocol volume, unique users, revenue or TVL.' });
    }
    if (route === '/research/protocols') {
      const results = await Promise.all(PROGRAMS.map(async p => { try { const sigs = await rpc('getSignaturesForAddress',[p.id,{limit:12,commitment:'confirmed'}]) as any[]; const txs = await Promise.all((sigs || []).slice(0,6).map((s:any)=>rpc('getTransaction',[s.signature,{encoding:'jsonParsed',commitment:'confirmed',maxSupportedTransactionVersion:0}]).catch(()=>null))); const valid=txs.filter(Boolean) as any[]; const payers=new Set(valid.map((tx:any)=>{const k=tx?.transaction?.message?.accountKeys?.[0];return typeof k==='string'?k:k?.pubkey;}).filter(Boolean)); return {...p,status:'available',observedSignatures:sigs?.length??0,inspectedTransactions:valid.length,successfulTransactions:valid.filter((tx:any)=>tx?.meta?.err==null).length,distinctSampledFeePayers:payers.size,sampledFeesSol:valid.reduce((n:number,tx:any)=>n+Number(tx?.meta?.fee??0),0)/1e9,latestObserved:sigs?.[0]?.blockTime??null}; } catch { return {...p,status:'unavailable'}; } }));
      return send(res,200,{programs:results,sampledAt:new Date().toISOString(),source:'Solana public mainnet-beta RPC',methodology:'At most 12 recent signatures and 6 fetched transactions per program. These samples are not total protocol fees, revenue, TVL or users.'});
    }
    if (route === '/research/ecosystem') {
      return send(res, 200, {
        status: 'native_indexer_pending',
        protocols: [],
        chain: String(q.chain || 'all').trim().toLowerCase(),
        count: null,
        source: 'IndependentChain native protocol indexer',
        sampledAt: new Date().toISOString(),
        methodology: 'External protocol-TV​​L aggregators are not queried. An independently maintained protocol registry and contract-derived observations have not yet been deployed; no third-party rankings or TVL values are presented.',
      });
    }
    if (route === '/research/tvl') {
      if (!KEY) return send(res,200,{status:'not_configured',observations:[],sampledAt:new Date().toISOString(),methodology:'Existing Supabase TVL observations are preserved but not exposed until the server-side Supabase key is configured.'});
      const rows = await supabase('/rest/v1/defi_tvl_observations?select=network,observed_at,tvl_usd,metric_key,source_url&order=observed_at.desc&limit=200');
      return send(res,200,{observations:rows,source:'Existing IndependentChain Supabase ingestion',sampledAt:new Date().toISOString(),methodology:'Historical observations as stored by configured upstream providers; not independently audited TVL.'});
    }
    if (route === '/research/token-security') {
      const chain = String(q.chain || '1');
      const address = String(q.address || '').trim();
      const solana = chain === 'solana';
      const supportedEvm = new Set(['1','56','42161','10','8453','137','43114']);
      if (solana ? !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address) : (!supportedEvm.has(chain) || !/^0x[a-fA-F0-9]{40}$/.test(address))) return send(res,400,{error:'Unsupported chain or invalid token address.'});
      if (!GOPLUS_TOKEN) return send(res,503,{error:'GoPlus access token is not configured. Add GOPLUS_ACCESS_TOKEN as a server-side environment variable.'});
      const base = solana ? 'https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=' : 'https://api.gopluslabs.io/api/v1/token_security/'+chain+'?contract_addresses=';
      const r = await fetch(base+encodeURIComponent(address),{headers:{accept:'application/json',Authorization:'Bearer '+GOPLUS_TOKEN},signal:AbortSignal.timeout(15000)});
      const data = await r.json() as any;
      if (!r.ok || data?.code !== 1) return send(res,r.status===401||r.status===403?502: r.status,{error:data?.message||'GoPlus security lookup failed.'});
      let rugpull:any=null;
      if (!solana) {
        const rr=await fetch('https://api.gopluslabs.io/api/v1/rugpull_detecting/'+chain+'?contract_addresses='+encodeURIComponent(address),{headers:{accept:'application/json',Authorization:'Bearer '+GOPLUS_TOKEN},signal:AbortSignal.timeout(15000)});
        const rd=await rr.json() as any;
        rugpull=rr.ok&&rd?.code===1?rd.result??null:{status:'unavailable',message:rd?.message||'Rugpull endpoint unavailable'};
      }
      return send(res,200,{chain,address,provider:'GoPlus Security API',providerUrl:'https://docs.gopluslabs.io/',checkedAt:new Date().toISOString(),tokenSecurity:data.result??null,rugpullAssessment:rugpull,methodology:'Provider-generated security indicators, not an independent audit or proof of fraud. Results may be incomplete, delayed or false positive; interpret each field in context.'});
    }
    if (route === '/research/scams') return send(res,200,{incidents:[],status:'no_curated_feed_connected',methodology:'No scam allegations are shown until supported by attributable evidence. Future records must include source, timestamp, chain, address, confidence and verification status.',categories:['confirmed_exploit','confirmed_rugpull','phishing','malicious_contract','suspicious_activity'],updatedAt:new Date().toISOString()});
    if (route === '/research/token') {
      const mint=String(q.mint||'').trim(); if(!validSolana(mint)||mint.length>44) return send(res,400,{error:'Enter a valid Solana mint address.'});
      const [supply,largest,account]=await Promise.all([rpc('getTokenSupply',[mint,{commitment:'confirmed'}]),rpc('getTokenLargestAccounts',[mint,{commitment:'confirmed'}]),rpc('getAccountInfo',[mint,{encoding:'base64',commitment:'confirmed'}])]);
      return send(res,200,{mint,supply,largestAccounts:largest,mintAccount:(account as any)?.value?{owner:(account as any).value.owner,executable:(account as any).value.executable,lamports:(account as any).value.lamports}:null,source:'Solana public mainnet-beta RPC',commitment:'confirmed',sampledAt:new Date().toISOString(),caveat:'Largest token accounts are not necessarily individual holders. Custodial, pooled and program-owned accounts can represent many users.'});
    }
    if (route === '/research/wallet' || route === '/tools/address') {
      const address=String(q.address||'').trim(); if(!validSolana(address)||address.length>44) return send(res,400,{error:'Enter a valid Solana address.'});
      const [balance,signatures,account,tokens]=await Promise.all([rpc('getBalance',[address,{commitment:'confirmed'}]),rpc('getSignaturesForAddress',[address,{limit:20,commitment:'confirmed'}]),rpc('getAccountInfo',[address,{encoding:'base64',commitment:'confirmed'}]),rpc('getTokenAccountsByOwner',[address,{programId:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'},{encoding:'jsonParsed',commitment:'confirmed'}])]);
      const tokenAccounts=(((tokens as any)?.value)||[]).map((row:any)=>({mint:row.account?.data?.parsed?.info?.mint,amount:row.account?.data?.parsed?.info?.tokenAmount?.uiAmountString,decimals:row.account?.data?.parsed?.info?.tokenAmount?.decimals,state:row.account?.data?.parsed?.info?.state}));
      return send(res,200,{address,balanceSol:Number((balance as any)?.value??0)/1e9,tokenAccounts,recentSignatures:signatures,account:(account as any)?.value?{owner:(account as any).value.owner,executable:(account as any).value.executable,lamports:(account as any).value.lamports}:null,source:'Solana public mainnet-beta RPC',sampledAt:new Date().toISOString(),caveat:'Bounded RPC view; an address is not necessarily one person or entity.'});
    }
    if (route === '/tools/transaction') {
      const signature=String(q.signature||'').trim(); if(!/^[1-9A-HJ-NP-Za-km-z]{80,100}$/.test(signature)) return send(res,400,{error:'Enter a valid transaction signature.'});
      const tx=await rpc('getTransaction',[signature,{encoding:'jsonParsed',commitment:'confirmed',maxSupportedTransactionVersion:0}]) as any; if(!tx)return send(res,200,{found:false,signature,source:'Solana public mainnet-beta RPC'});
      const msg=tx.transaction?.message; return send(res,200,{found:true,signature,slot:tx.slot,blockTime:tx.blockTime,feeSol:Number(tx.meta?.fee??0)/1e9,error:tx.meta?.err??null,status:tx.meta?.err==null?'success':'failed',accountKeys:(msg?.accountKeys??[]).slice(0,20).map((k:any)=>typeof k==='string'?k:k.pubkey),instructions:(msg?.instructions??[]).slice(0,20).map((ix:any)=>({program:ix.program,programId:ix.programId,parsedType:ix.parsed?.type??null,parsedInfo:ix.parsed?.info??null})),source:'Solana public mainnet-beta RPC',sampledAt:new Date().toISOString()});
    }
    return send(res,404,{error:'Unknown IndependentChain API route.'});
  } catch (e) { return send(res,502,{error:e instanceof Error?e.message:'Upstream service unavailable'}); }
}
