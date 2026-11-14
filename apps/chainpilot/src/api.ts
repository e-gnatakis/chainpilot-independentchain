type ApiResult<T> = { data: T };
type CreditEvent = { id:string; label:string; amount:number; status:string; time:string };
type CreditAccount = { balance:number; spent:number; events:CreditEvent[]; sandboxOnly:true };
const STORAGE_KEY = 'chainpilot-sandbox-ledger-v1';
function readLedger(): CreditAccount {
  if (typeof window === 'undefined') return { balance:250,spent:0,events:[],sandboxOnly:true };
  try { const raw=window.localStorage.getItem(STORAGE_KEY); if(raw){const value=JSON.parse(raw);if(typeof value.balance==='number'&&typeof value.spent==='number'&&Array.isArray(value.events))return {...value,sandboxOnly:true};} } catch {}
  const initial:CreditAccount={balance:250,spent:0,events:[{id:'CP-0001',label:'Demo account funded',amount:250,status:'SIMULATED',time:new Date().toISOString()}],sandboxOnly:true};
  window.localStorage.setItem(STORAGE_KEY,JSON.stringify(initial));return initial;
}
function saveLedger(value:CreditAccount){if(typeof window!=='undefined')window.localStorage.setItem(STORAGE_KEY,JSON.stringify(value));}
async function request<T>(path:string,init?:RequestInit):Promise<ApiResult<T>>{
  const creditPath=path.startsWith('/api/credits/');
  if(creditPath&&(!init||init.method==='GET'))return {data:readLedger() as T};
  if(creditPath&&init?.method==='POST'){
    const input=JSON.parse(String(init.body||'{}')) as {action?:string;amount?:number;label?:string;requestId?:string};
    const current=readLedger();
    if(!input.requestId)throw new Error('A request ID is required.');
    if(current.events.some(e=>e.id===input.requestId))return {data:current as T};
    const amount=Number(input.amount||0);let next:CreditAccount;
    if(input.action==='reset')next={balance:250,spent:0,events:[{id:input.requestId,label:'Sandbox reset',amount:250-current.balance,status:'SIMULATED',time:new Date().toISOString()},...current.events].slice(0,50),sandboxOnly:true};
    else if(input.action==='purchase'&&Number.isSafeInteger(amount)&&amount>0&&amount<=100000)next={...current,balance:current.balance+amount,events:[{id:input.requestId,label:input.label||'Demo credit package',amount,status:'SIMULATED',time:new Date().toISOString()},...current.events].slice(0,50)};
    else if(input.action==='consume'&&Number.isSafeInteger(amount)&&amount>0&&amount<=current.balance)next={...current,balance:current.balance-amount,spent:current.spent+amount,events:[{id:input.requestId,label:input.label||'Demo credit usage',amount:-amount,status:'SIMULATED',time:new Date().toISOString()},...current.events].slice(0,50)};
    else throw new Error(input.action==='consume'?'Insufficient sandbox credits or invalid amount.':'Unsupported sandbox ledger action.');
    saveLedger(next);return {data:next as T};
  }
  const response=await fetch(path,{...init,headers:{'Content-Type':'application/json',...(init?.headers||{})}});
  const body=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(body?.error||body?.message||`Request failed (${response.status})`);
  return {data:body as T};
}
export const api={get:<T=any>(path:string)=>request<T>(path),post:<T=any>(path:string,body?:unknown)=>request<T>(path,{method:'POST',body:JSON.stringify(body??{})})};
