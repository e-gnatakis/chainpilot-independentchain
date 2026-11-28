type VercelRequest = { method?: string; body?: any };
type VercelResponse = { status(code:number): VercelResponse; json(body:unknown): VercelResponse };

const supportedEnvironments = new Set([
  'Base Sepolia',
  'Ethereum Sepolia',
  'Local EVM (Anvil)',
  'Polygon Amoy',
  'Optimism Sepolia',
]);

function offlineBlueprint(idea:string, chain:string, experience:string) {
  const isLocal = chain === 'Local EVM (Anvil)';
  const isEvm = chain !== 'Solana Devnet';
  const testing = isLocal
    ? 'Run unit, fuzz and invariant tests against a local Anvil chain. Keep fork tests read-only until their scope is reviewed.'
    : 'Build and test locally first, then deploy only to the selected testnet. Verify chain ID and explorer links before any wallet interaction.';
  return [
    'OFFLINE STARTER BLUEPRINT — TEMPLATE OUTPUT, NOT AI-GENERATED',
    'This result was produced locally because OPENAI_API_KEY is not configured. It is a structured starting point, not a validated architecture or security review.',
    '',
    '1. PRODUCT SCOPE',
    'Product brief: ' + idea,
    'Builder experience: ' + experience,
    'Target environment: ' + chain,
    'Initial scope: one end-to-end user journey, one primary on-chain state transition, a minimal read-only interface and reproducible tests.',
    'Non-goals: mainnet deployment, custody of user assets, token launch, production payment processing and claims of audit or regulatory compliance.',
    '',
    '2. PROPOSED COMPONENTS',
    '- Frontend: wallet-optional read-only experience first; request wallet connection only for a clearly explained transaction.',
    '- Contract layer: keep business rules and asset custody boundaries explicit; minimize privileged roles and external calls.',
    '- Data layer: read chain state from a configurable RPC; label provider, chain ID, block number and observation time.',
    '- Operations: separate local, testnet and production configuration; never put secrets or private keys in browser code.',
    '',
    '3. CONTRACT AND STATE DESIGN',
    '- List each state variable and the function allowed to change it before writing Solidity.',
    '- Define authorization, pause/emergency behavior, upgrade policy (or explicitly choose immutable contracts), and event schema.',
    '- Use checks-effects-interactions, validate external-call results and account for fee-on-transfer or non-standard tokens where relevant.',
    '- Avoid adding a token or staking mechanism unless it is essential to the user problem.',
    '',
    '4. INITIAL THREAT MODEL',
    '- Unauthorized access and privilege escalation.',
    '- Reentrancy and unsafe external-call assumptions.',
    '- Incorrect accounting, rounding, token compatibility and unexpected state transitions.',
    '- Oracle/RPC/provider failure, stale data and chain/network misconfiguration.',
    '- Frontend spoofing, malicious dependencies and leaked deployment credentials.',
    'These are review prompts, not findings about code that has not yet been written.',
    '',
    '5. DATA AND DEPENDENCIES',
    '- Pin the target chain ID and document the RPC provider and its limitations.',
    '- Record source, block number, timestamp and freshness for every displayed on-chain metric.',
    '- Keep API credentials server-side; use public RPC only for non-sensitive reads and respect rate limits.',
    '',
    '6. VERIFICATION PLAN',
    '- Unit tests for every state transition, authorization boundary and revert condition.',
    '- Fuzz tests for amounts, addresses, boundaries and sequences of operations.',
    '- Invariant tests for supply/accounting conservation and access-control properties.',
    '- Integration tests against a local chain; repeat a smaller smoke suite on testnet.',
    '- Static analysis is a signal only; review findings manually and do not call the result an audit.',
    '',
    '7. DELIVERY GATES',
    'Gate A: confirm user journey, trust assumptions and non-goals.',
    'Gate B: implement the smallest contract/interface slice and unit tests.',
    'Gate C: pass local build, unit, fuzz and invariant tests.',
    'Gate D: deploy to testnet with a disposable test wallet and verify emitted events/state.',
    'Gate E: review threat model, dependencies, monitoring and recovery before considering production.',
    '',
    '8. OPEN QUESTIONS',
    '- What exact user action must the first release make possible?',
    '- Who can pause, upgrade or withdraw assets, and why?',
    '- Does the product genuinely require a token, staking, oracle or bridge?',
    '- What data must be on-chain versus off-chain?',
    '- What measurable acceptance test proves the MVP works?',
    '',
    'NEXT STEP: replace this template with a project-specific AI plan when a server-side model provider is configured, then validate every assumption with tests.'
  ].join('\n');
}

export default async function handler(req:VercelRequest,res:VercelResponse){
 if(req.method!=='POST')return res.status(405).json({error:'Method not allowed'});
 const idea=typeof req.body?.idea==='string'?req.body.idea.trim():'';
 const chain=typeof req.body?.chain==='string'?req.body.chain:'Ethereum Sepolia';
 const experience=typeof req.body?.experience==='string'?req.body.experience:'Intermediate';
 if(idea.length<12)return res.status(400).json({error:'Please provide at least 12 characters describing the product.'});
 if(idea.length>3000)return res.status(400).json({error:'Project description must be 3,000 characters or fewer.'});
 if(!supportedEnvironments.has(chain))return res.status(400).json({error:'Unsupported target environment. Select one of the listed environments.'});
 const key=process.env.OPENAI_API_KEY;
 if(!key)return res.status(200).json({result:offlineBlueprint(idea,chain,experience),provider:'Local deterministic template',mode:'offline-template',generatedAt:new Date().toISOString(),aiGenerated:false});
 try{
  const upstream=await fetch(process.env.OPENAI_BASE_URL||'https://api.openai.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:process.env.OPENAI_MODEL||'gpt-4.1-mini',temperature:0.2,max_tokens:2200,messages:[{role:'system',content:'You are ChainPilot, a rigorous Web3 systems architect. Be technically specific, skeptical and explicit about assumptions. Do not claim code is audited, secure, production-ready or legally compliant. Prefer the smallest viable architecture. Include contract boundaries, trust assumptions, access control, token/economic risks, tests, chain-specific constraints and deployment gates. Separate facts, assumptions and recommendations. Never request private keys or propose mainnet deployment as the first step.'},{role:'user',content:'Design an actionable engineering plan for this product. Product: '+idea+'\nTarget chain/environment: '+chain+'\nBuilder experience: '+experience+'\nReturn: scope/non-goals; architecture; contracts/state transitions; threat model; data dependencies; unit/fuzz/invariant/integration tests; staged local-to-testnet milestones; assumptions to validate. Avoid unsupported market claims.'}] }),signal:AbortSignal.timeout(45000)});
  const data=await upstream.json() as any;if(!upstream.ok)return res.status(upstream.status>=500?502:upstream.status).json({error:data?.error?.message||'AI provider request failed.'});
  const result=data?.choices?.[0]?.message?.content;if(typeof result!=='string'||!result.trim())return res.status(502).json({error:'AI provider returned no usable response.'});
  return res.status(200).json({result,provider:'OpenAI-compatible API',model:process.env.OPENAI_MODEL||'gpt-4.1-mini',mode:'ai',generatedAt:new Date().toISOString(),aiGenerated:true});
 }catch(e){return res.status(502).json({error:e instanceof Error?e.message:'AI provider unavailable.'});}
}
