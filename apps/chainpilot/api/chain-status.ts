type NextApiRequest = { method?: string };
type NextApiResponse = { setHeader(name:string,value:string):void; status(code:number):NextApiResponse; json(body:unknown):NextApiResponse };
type Target={key:string;name:string;kind:'evm'|'solana';url:string;expectedChainId?:number};
const targets:Target[]=[
 {key:'ethereum',name:'Ethereum',kind:'evm',url:'https://ethereum-rpc.publicnode.com',expectedChainId:1},
 {key:'arbitrum',name:'Arbitrum One',kind:'evm',url:'https://arbitrum-one-rpc.publicnode.com',expectedChainId:42161},
 {key:'optimism',name:'Optimism',kind:'evm',url:'https://optimism-rpc.publicnode.com',expectedChainId:10},
 {key:'bnb',name:'BNB Chain',kind:'evm',url:'https://bsc-rpc.publicnode.com',expectedChainId:56},
 {key:'base',name:'Base',kind:'evm',url:'https://base-rpc.publicnode.com',expectedChainId:8453},
 {key:'solana',name:'Solana',kind:'solana',url:process.env.SOLANA_RPC_URL||'https://api.mainnet-beta.solana.com'}
];
async function call(url:string,method:string,params:unknown[]=[]){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:method,method,params}),signal:AbortSignal.timeout(10000)});if(!r.ok)throw new Error('HTTP '+r.status);const j=await r.json() as any;if(j.error)throw new Error(j.error.message||'RPC error');return j.result;}
export default async function handler(_req:NextApiRequest,res:NextApiResponse){res.setHeader('Cache-Control','s-maxage=15, stale-while-revalidate=30');const checkedAt=new Date().toISOString();const networks=await Promise.all(targets.map(async t=>{try{if(t.kind==='solana'){const [health,slot]=await Promise.all([call(t.url,'getHealth'),call(t.url,'getSlot',[{commitment:'confirmed'}])]);return {key:t.key,name:t.name,status:health==='ok'?'healthy':'degraded',slot,checkedAt,source:'Solana JSON-RPC'};}const [id,block]=await Promise.all([call(t.url,'eth_chainId'),call(t.url,'eth_blockNumber')]);const chainId=parseInt(String(id),16);return {key:t.key,name:t.name,status:chainId===t.expectedChainId?'healthy':'chain_id_mismatch',chainId,blockNumber:parseInt(String(block),16),checkedAt,source:'PublicNode JSON-RPC'};}catch(e){return {key:t.key,name:t.name,status:'unavailable',error:e instanceof Error?e.message:'RPC unavailable',checkedAt,source:t.kind==='solana'?'Solana JSON-RPC':'PublicNode JSON-RPC'};}}));return res.status(200).json({checkedAt,networks,methodology:'One point-in-time JSON-RPC health/block query per network. Does not measure TPS, uptime SLA, decentralization, censorship resistance or security.'});}
