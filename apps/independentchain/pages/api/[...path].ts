import type { NextApiRequest, NextApiResponse } from 'next';

const RPC_URL = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://xlybzptupdoyjloichhz.supabase.co';
const key = () => process.env.SUPABASE_SERVICE_ROLE_KEY;

async function rpc(method: string, params: unknown[] = []) {
  const r = await fetch(RPC_URL, { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({jsonrpc:'2.0',id:method,method,params}) });
  if (!r.ok) throw new Error('Solana RPC HTTP '+r.status);
  const j = await r.json();
  if (j.error) throw new Error(j.error.message || 'RPC error');
  return j.result;
}
const validAddress = (v:string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v);
async function history(hours:number) {
  if (!key()) return {status:'not_configured',points:[],totalObservations:0,windowHours:hours};
  const r = await fetch(SUPABASE_URL+'/rest/v1/rpc/get_solana_network_history',{method:'POST',headers:{apikey:key()!,'content-type':'application/json'},body:JSON.stringify({p_hours:hours,p_limit:240})});
  if (!r.ok) throw new Error('Supabase history query failed ('+r.status+')');
  const j=await r.json(); return {status:'available',points:j.points||[],totalObservations:j.totalObservations||0,firstObservation:j.firstObservation||null,lastObservation:j.lastObservation||null,windowHours:j.windowHours||hours};
}
async function network() {
  const [health,slot,epochInfo,samples,votes]=await Promise.all([rpc('getHealth'),rpc('getSlot',[{commitment:'confirmed'}]),rpc('getEpochInfo',[{commitment:'confirmed'}]),rpc('getRecentPerformanceSamples',[1]),rpc('getVoteAccounts',[{commitment:'confirmed'}]).catch(()=>null)]);
  const sample=Array.isArray(samples)?samples[0]:null, epoch:any=epochInfo, current:any[]=votes?.current||[], delinquent:any[]=votes?.delinquent||[];
  const stakes=current.map(x=>Number(x.activatedStake)); const complete=stakes.every(x=>Number.isFinite(x)&&x>=0); const total=complete?stakes.reduce((a,b)=>a+b,0):0;
  return {status:health==='ok'?'healthy':'unavailable',currentSlot:slot,epoch:epoch.epoch,slotIndex:epoch.slotIndex,slotsInEpoch:epoch.slotsInEpoch,epochProgress:epoch.slotsInEpoch?epoch.slotIndex/epoch.slotsInEpoch*100:0,sampleTps:sample?.samplePeriodSecs?sample.numTransactions/sample.samplePeriodSecs:null,samplePeriodSeconds:sample?.samplePeriodSecs??null,sampledTransactions:sample?.numTransactions??null,persistenceStatus:'read_only_no_write',validatorMetrics:{status:votes?'available':'unavailable',currentVoteAccounts:votes?current.length:null,delinquentVoteAccounts:votes?delinquent.length:null,currentActivatedStakeSol:complete?total/1e9:null,top10StakeSharePct:complete&&total>0?stakes.sort((a,b)=>b-a).slice(0,10).reduce((a,b)=>a+b,0)/total*100:null},updatedAt:new Date().toISOString(),source:'Solana public mainnet-beta RPC'};
}
async function dapps() {
 const programs=[{name:'Jupiter v6',category:'DEX aggregator',id:'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'},{name:'Orca Whirlpool',category:'AMM / liquidity',id:'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc'}];
 const results=await Promise.all(programs.map(async p=>{try{const [a,s]=await Promise.all([rpc('getAccountInfo',[p.id,{encoding:'base64',commitment:'confirmed'}]),rpc('getSignaturesForAddress',[p.id,{limit:20,commitment:'confirmed'}])]);const info=a?.value;return {...p,executable:info?.executable===true,owner:info?.owner??null,observedSignatures:Array.isArray(s)?s.length:0,latestObserved:s?.[0]?.blockTime??null,status:info?.executable?'verified_on_chain':'not_verified'};}catch(e){return {...p,executable:null,owner:null,observedSignatures:null,latestObserved:null,status:'rpc_unavailable',error:e instanceof Error?e.message:'RPC error'};}}));
 return {source:'Solana public mainnet-beta RPC',sampledAt:new Date().toISOString(),sampleLimit:20,programs:results,methodology:'Bounded address-signature sample; not total protocol transaction volume or unique users.'};
}
async function protocols() {
 const programs=[{name:'Jupiter v6',category:'DEX aggregator',id:'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'},{name:'Orca Whirlpool',category:'AMM / liquidity',id:'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc'},{name:'Solana Stake Program',category:'Staking infrastructure',id:'Stake11111111111111111111111111111111111111'}];
 const results=await Promise.all(programs.map(async p=>{try{const sigs:any[]=await rpc('getSignaturesForAddress',[p.id,{limit:12,commitment:'confirmed'}]);const txs=await Promise.all((sigs||[]).slice(0,6).map(s=>rpc('getTransaction',[s.signature,{encoding:'jsonParsed',commitment:'confirmed',maxSupportedTransactionVersion:0}]).catch(()=>null)));const valid=txs.filter(Boolean);const payers=new Set(valid.map((t:any)=>{const k=t?.transaction?.message?.accountKeys?.[0];return typeof k==='string'?k:k?.pubkey;}).filter(Boolean));return {...p,observedSignatures:sigs?.length||0,inspectedTransactions:valid.length,successfulTransactions:valid.filter((t:any)=>t?.meta?.err==null).length,distinctSampledFeePayers:payers.size,sampledFeesSol:valid.reduce((s:number,t:any)=>s+Number(t?.meta?.fee||0),0)/1e9,latestObserved:sigs?.[0]?.blockTime??null,status:'available'};}catch(e){return {...p,status:'unavailable',error:e instanceof Error?e.message:'RPC error'};}}));
 return {programs:results,sampledAt:new Date().toISOString(),source:'Solana public mainnet-beta RPC',methodology:'At most 12 signatures and 6 fetched transactions per program. Sample fees are network fees, not protocol revenue.'};
}
export default async function handler(req:NextApiRequest,res:NextApiResponse) {
 res.setHeader('Cache-Control','s-maxage=10, stale-while-revalidate=30');
 try {
  const path='/'+(Array.isArray(req.query.path)?req.query.path.join('/'):req.query.path||'');
  if(req.method!=='GET') return res.status(405).json({error:'Method not allowed'});
  if(path==='/_healthcheck') return res.status(200).json({status:'ok',service:'independentchain-api',timestamp:new Date().toISOString()});
  if(path==='/solana/network') return res.status(200).json(await network());
  if(path==='/solana/history') return res.status(200).json(await history([1,24,168].includes(Number(req.query.hours))?Number(req.query.hours):24));
  if(path==='/research/dapps') return res.status(200).json(await dapps());
  if(path==='/research/protocols') return res.status(200).json(await protocols());
  if(path==='/research/token') {
   const mint=String(req.query.mint||'').trim(); if(!validAddress(mint)) return res.status(400).json({error:'Enter a valid Solana mint address.'});
   const [supply,largest,account]=await Promise.all([rpc('getTokenSupply',[mint,{commitment:'confirmed'}]),rpc('getTokenLargestAccounts',[mint,{commitment:'confirmed'}]),rpc('getAccountInfo',[mint,{encoding:'base64',commitment:'confirmed'}])]);
   return res.status(200).json({mint,supply:supply?.value??null,largestAccounts:largest??{value:[]},mintAccount:account?.value?{owner:account.value.owner,executable:account.value.executable,lamports:account.value.lamports}:null,source:'Solana public mainnet-beta RPC',commitment:'confirmed',sampledAt:new Date().toISOString(),caveat:'Largest token accounts are not necessarily individual holders.'});
  }
  if(path==='/research/wallet'||path==='/tools/address') {
   const address=String(req.query.address||'').trim();if(!validAddress(address))return res.status(400).json({error:'Enter a valid Solana address.'});
   const [balance,tokens,sigs,account]=await Promise.all([rpc('getBalance',[address,{commitment:'confirmed'}]),rpc('getTokenAccountsByOwner',[address,{programId:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'},{encoding:'jsonParsed',commitment:'confirmed'}]),rpc('getSignaturesForAddress',[address,{limit:20,commitment:'confirmed'}]),rpc('getAccountInfo',[address,{encoding:'base64',commitment:'confirmed'}])]);
   const tokenAccounts=(tokens?.value||[]).map((row:any)=>({mint:row.account?.data?.parsed?.info?.mint,amount:row.account?.data?.parsed?.info?.tokenAmount?.uiAmountString,decimals:row.account?.data?.parsed?.info?.tokenAmount?.decimals,state:row.account?.data?.parsed?.info?.state}));
   const base={address,balanceSol:Number(balance?.value||0)/1e9,tokenAccounts,recentSignatures:sigs||[],account:account?.value?{owner:account.value.owner,executable:account.value.executable,lamports:account.value.lamports}:null,source:'Solana public mainnet-beta RPC',commitment:'confirmed',sampledAt:new Date().toISOString(),caveat:'Bounded RPC view; an address is not necessarily one person or entity.'};
   if(path==='/tools/address')return res.status(200).json({...base,exists:!!account?.value,owner:account?.value?.owner??null,executable:account?.value?.executable??null,lamports:account?.value?.lamports??null});
   return res.status(200).json(base);
  }
  if(path==='/tools/transaction') {
   const signature=String(req.query.signature||'').trim();if(!/^[1-9A-HJ-NP-Za-km-z]{80,100}$/.test(signature))return res.status(400).json({error:'Enter a valid transaction signature.'});
   const tx=await rpc('getTransaction',[signature,{encoding:'jsonParsed',commitment:'confirmed',maxSupportedTransactionVersion:0}]);if(!tx)return res.status(200).json({found:false,signature,source:'Solana public mainnet-beta RPC'});
   const message=tx.transaction?.message;return res.status(200).json({found:true,signature,slot:tx.slot,blockTime:tx.blockTime,feeSol:Number(tx.meta?.fee||0)/1e9,error:tx.meta?.err??null,status:tx.meta?.err==null?'success':'failed',accountKeys:(message?.accountKeys||[]).slice(0,20).map((k:any)=>typeof k==='string'?k:k.pubkey),instructions:(message?.instructions||[]).slice(0,20).map((ix:any)=>({program:ix.program,programId:ix.programId,parsedType:ix.parsed?.type??null,parsedInfo:ix.parsed?.info??null})),source:'Solana public mainnet-beta RPC',sampledAt:new Date().toISOString()});
  }
  return res.status(404).json({error:'Unknown API route',path});
 } catch(e) { return res.status(502).json({error:e instanceof Error?e.message:'Upstream request failed'}); }
}
