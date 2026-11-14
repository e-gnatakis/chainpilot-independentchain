export type SecurityFinding = { ruleId: string; severity: 'critical'|'high'|'medium'; line: number; title: string; description: string; evidence: string; remediation: string };
export function scanSolidity(source: string): SecurityFinding[] {
  const lines = source.split(/\r?\n/);
  const findings: SecurityFinding[] = [];
  const add = (ruleId:string,severity:SecurityFinding['severity'],line:number,title:string,description:string,remediation:string) => findings.push({ruleId,severity,line,title,description,evidence:lines[line-1]?.trim().slice(0,240)||'',remediation});
  lines.forEach((line,index)=>{
    const n=index+1;
    if(/tx\s*\.\s*origin/.test(line)) add('CP-SOL-001','high',n,'tx.origin used','tx.origin is unsafe as an authorization primitive because intermediary contracts can change the call context.','Use msg.sender with explicit role checks; review the complete call flow.');
    if(/\.delegatecall\s*\(/.test(line)) add('CP-SOL-002','high',n,'delegatecall detected','delegatecall executes foreign code in the caller storage context and can enable storage corruption or takeover.','Restrict targets, validate implementation addresses and review upgrade/storage layout controls.');
    if(/\bselfdestruct\s*\(/.test(line)) add('CP-SOL-003','medium',n,'selfdestruct detected','Destruction semantics changed after Cancun (EIP-6780); behavior and assumptions require chain/fork-aware review.','Confirm target-chain semantics and whether destruction is necessary; do not rely on it for access control.');
    if(/block\.timestamp/.test(line) && /(random|lottery|winner|raffle)/i.test(lines.slice(Math.max(0,index-3),Math.min(lines.length,index+4)).join(' '))) add('CP-SOL-004','high',n,'Timestamp may influence randomness','Block timestamps are not a secure source of randomness and can be influenced within protocol constraints.','Use a suitable verifiable randomness design and model callback/failure behavior.');
    if(/\.call\s*(\{|\()/.test(line) && !/(require|assert|if\s*\(|success\s*&&|success\s*\?)/.test(lines.slice(index,Math.min(lines.length,index+4)).join(' '))) add('CP-SOL-005','medium',n,'Low-level call needs return-value review','A low-level call returns a success flag; ignoring it can silently break accounting or state assumptions.','Capture and check the success flag; use checks-effects-interactions and consider reentrancy protections.');
    if(/\bunchecked\s*\{/.test(line)) add('CP-SOL-006','medium',n,'Unchecked arithmetic block','Arithmetic overflow/underflow checks are disabled inside unchecked blocks.','Prove bounds with invariants and tests; keep unchecked scopes as small as possible.');
  });
  return findings;
}
