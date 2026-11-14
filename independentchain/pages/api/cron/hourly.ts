import type { NextApiRequest, NextApiResponse } from 'next';
const RPC=process.env.SOLANA_RPC_URL||'https://api.mainnet-beta.solana.com';
export default async function handler(req:NextApiRequest,res:NextApiResponse){
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const secret=process.env.CRON_SECRET;
 if(secret && req.headers.authorization!=='Bearer '+secret)return res.status(401).json({error:'Unauthorized'});
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!key)return res.status(503).json({status:'not_configured',error:'Missing server-side Supabase service key'});
 try{
  const call=async(method:string,params:any[]=[])=>{const r=await fetch(RPC,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:method,method,params})});if(!r.ok)throw new Error('RPC HTTP '+r.status);const j=await r.json();if(j.error)throw new Error(j.error.message);return j.result;};
  const [health,slot,epochInfo,samples]=await Promise.all([call('getHealth'),call('getSlot',[{commitment:'confirmed'}]),call('getEpochInfo',[{commitment:'confirmed'}]),call('getRecentPerformanceSamples',[1])]);
  const sample=Array.isArray(samples)?samples[0]:null,epoch=epochInfo;
  const body={p_current_slot:Number(slot),p_epoch:epoch.epoch,p_slot_index:epoch.slotIndex,p_slots_in_epoch:epoch.slotsInEpoch,p_epoch_progress_pct:epoch.slotsInEpoch?epoch.slotIndex/epoch.slotsInEpoch*100:0,p_sample_period_seconds:sample?.samplePeriodSecs??null,p_sampled_transactions:sample?.numTransactions??null,p_sample_tps:sample?.samplePeriodSecs?sample.numTransactions/sample.samplePeriodSecs:null,p_health_status:health==='ok'?'healthy':'unknown',p_raw_response:{health,slot,epochInfo,performanceSample:sample??null,collection:{type:'scheduled_hourly',timestamp:new Date().toISOString()}}};
  const saved=await fetch((process.env.SUPABASE_URL||'https://xlybzptupdoyjloichhz.supabase.co')+'/rest/v1/rpc/record_solana_network_snapshot',{method:'POST',headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(body)});
  if(!saved.ok)throw new Error('Supabase persistence HTTP '+saved.status);
  return res.status(200).json({status:'stored',slot,observedAt:new Date().toISOString()});
 }catch(e){return res.status(502).json({status:'failed',error:e instanceof Error?e.message:'Sampler failed'});}
}
