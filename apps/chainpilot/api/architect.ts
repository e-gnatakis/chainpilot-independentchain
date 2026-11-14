type VercelRequest = { method?: string; body?: any };
type VercelResponse = { status(code:number): VercelResponse; json(body:unknown): VercelResponse };
export default async function handler(req:VercelRequest,res:VercelResponse){
 if(req.method!=='POST')return res.status(405).json({error:'Method not allowed'});
 const idea=typeof req.body?.idea==='string'?req.body.idea.trim():'';
 const chain=typeof req.body?.chain==='string'?req.body.chain:'Ethereum';
 const experience=typeof req.body?.experience==='string'?req.body.experience:'Intermediate';
 if(idea.length<12)return res.status(400).json({error:'Please provide at least 12 characters describing the product.'});
 if(idea.length>3000)return res.status(400).json({error:'Project description must be 3,000 characters or fewer.'});
 const key=process.env.OPENAI_API_KEY;
 if(!key)return res.status(503).json({error:'AI provider is not configured. Add OPENAI_API_KEY as a server-side environment variable. No AI request or charge has been made.'});
 try{
  const upstream=await fetch(process.env.OPENAI_BASE_URL||'https://api.openai.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:process.env.OPENAI_MODEL||'gpt-4.1-mini',temperature:0.2,max_tokens:2200,messages:[{role:'system',content:'You are ChainPilot, a rigorous Web3 systems architect. Be technically specific, skeptical and explicit about assumptions. Do not claim code is audited, secure, production-ready or legally compliant. Prefer the smallest viable architecture. Include contract boundaries, trust assumptions, access control, token/economic risks, tests, chain-specific constraints and deployment gates. Separate facts, assumptions and recommendations. Never request private keys or propose mainnet deployment as the first step.'},{role:'user',content:'Design an actionable engineering plan for this product. Product: '+idea+'\nTarget chain/environment: '+chain+'\nBuilder experience: '+experience+'\nReturn: scope/non-goals; architecture; contracts/state transitions; threat model; data dependencies; unit/fuzz/invariant/integration tests; staged local-to-testnet milestones; assumptions to validate. Avoid unsupported market claims.'}] }),signal:AbortSignal.timeout(45000)});
  const data=await upstream.json() as any;if(!upstream.ok)return res.status(upstream.status>=500?502:upstream.status).json({error:data?.error?.message||'AI provider request failed.'});
  const result=data?.choices?.[0]?.message?.content;if(typeof result!=='string'||!result.trim())return res.status(502).json({error:'AI provider returned no usable response.'});
  return res.status(200).json({result,provider:'OpenAI-compatible API',model:process.env.OPENAI_MODEL||'gpt-4.1-mini',generatedAt:new Date().toISOString()});
 }catch(e){return res.status(502).json({error:e instanceof Error?e.message:'AI provider unavailable.'});}
}
