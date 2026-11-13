import { ai, db, router, json, error } from '@appdeploy/sdk';

type CreditEvent = { id: string; label: string; amount: number; status: string; time: string };
type CreditAccount = { balance: number; spent: number; events: CreditEvent[] };
const INITIAL_BALANCE = 250;
const ACCOUNT_TABLE = 'credit_ledgers';

function validAccountId(value: string) {
  return /^[a-f0-9-]{36}$/i.test(value);
}

async function readOrCreateAccount(accountId: string): Promise<CreditAccount> {
  const [existing] = await db.get<CreditAccount>(ACCOUNT_TABLE, [accountId], { consistent: true });
  if (existing) return existing;
  const initial: CreditAccount = {
    balance: INITIAL_BALANCE,
    spent: 0,
    events: [{ id: 'CP-0001', label: 'Demo account funded', amount: INITIAL_BALANCE, status: 'SANDBOX', time: 'Initial setup' }],
  };
  const [createdId] = await db.tx.add(ACCOUNT_TABLE, [{ id: accountId, ...initial }]);
  if (createdId) return initial;
  const [afterRace] = await db.get<CreditAccount>(ACCOUNT_TABLE, [accountId], { consistent: true });
  if (!afterRace) throw new Error('Credit account could not be initialized');
  return afterRace;
}

export const handler = router({
  'GET /api/health': [async () => json({ ok: true, service: 'chainpilot-architect', mode: 'prototype' })],
  'GET /api/credits/:accountId': [async ({ params }) => {
    if (!validAccountId(params.accountId)) return error('Invalid sandbox account ID.', 400);
    try {
      return json({ ...(await readOrCreateAccount(params.accountId)), sandboxOnly: true });
    } catch (err) {
      console.error('Credit ledger read failed', err);
      return error('The sandbox ledger is temporarily unavailable.', 503);
    }
  }],
  'POST /api/credits/:accountId': [async ({ params, body }) => {
    if (!validAccountId(params.accountId)) return error('Invalid sandbox account ID.', 400);
    const input = body as { action?: string; amount?: number; label?: string; requestId?: string };
    const action = input?.action;
    const requestId = typeof input?.requestId === 'string' ? input.requestId : '';
    const amount = Number(input?.amount);
    if (!/^[a-f0-9-]{36}$/i.test(requestId)) return error('A valid request ID is required.', 400);
    if (!['purchase', 'consume', 'reset'].includes(String(action))) return error('Unsupported sandbox ledger action.', 400);
    if (action !== 'reset' && (!Number.isSafeInteger(amount) || amount <= 0 || amount > 100000)) return error('Credit amount must be a positive whole number.', 400);

    try {
      const current = await readOrCreateAccount(params.accountId);
      if (current.events.some(event => event.id === requestId)) return json({ ...current, sandboxOnly: true, replayed: true });
      let next: CreditAccount;
      const now = new Date().toISOString();
      if (action === 'reset') {
        next = { balance: INITIAL_BALANCE, spent: 0, events: [{ id: requestId, label: 'Sandbox reset', amount: INITIAL_BALANCE - current.balance, status: 'SANDBOX', time: now }, ...current.events].slice(0, 50) };
      } else if (action === 'purchase') {
        next = { balance: current.balance + amount, spent: current.spent, events: [{ id: requestId, label: input.label || 'Demo credit package', amount, status: 'SIMULATED', time: now }, ...current.events].slice(0, 50) };
      } else {
        if (current.balance < amount) return error('Insufficient sandbox credits.', 409);
        next = { balance: current.balance - amount, spent: current.spent + amount, events: [{ id: requestId, label: input.label || 'Demo credit usage', amount: -amount, status: 'CONSUMED', time: now }, ...current.events].slice(0, 50) };
      }
      const [updated] = await db.tx.update(ACCOUNT_TABLE, [{
        id: params.accountId,
        record: next,
        if: { balance: current.balance, spent: current.spent },
      }]);
      if (!updated) {
        const latest = await readOrCreateAccount(params.accountId);
        if (latest.events.some(event => event.id === requestId)) return json({ ...latest, sandboxOnly: true, replayed: true });
        return error('Ledger changed concurrently. Refresh and retry.', 409);
      }
      return json({ ...next, sandboxOnly: true });
    } catch (err) {
      console.error('Credit ledger write failed', err);
      return error('The sandbox ledger could not be updated. Please retry.', 503);
    }
  }],
  'POST /api/architect': [async ({ body }) => {
    const input = body as { idea?: string; chain?: string; experience?: string };
    const idea = typeof input?.idea === 'string' ? input.idea.trim() : '';
    const chain = typeof input?.chain === 'string' ? input.chain : 'Local EVM (Anvil)';
    const experience = typeof input?.experience === 'string' ? input.experience : 'Intermediate';
    if (idea.length < 12) return error('Please provide at least 12 characters describing the product.', 400);
    if (idea.length > 3000) return error('Project description must be 3,000 characters or fewer.', 400);
    try {
      const result = await ai.generate({
        system: [
          'You are ChainPilot, a rigorous Web3 systems architect.',
          'Be technically specific, skeptical and explicit about assumptions.',
          'Do not claim code is audited, secure, production-ready or legally compliant.',
          'Prefer the smallest viable architecture and avoid unnecessary infrastructure.',
          'For an EVM project, include contract boundaries, trust assumptions, access control, token/economic risks, test strategy and deployment gates.',
          'Separate facts, assumptions and recommendations. Flag legal questions for qualified counsel.',
          'Never request private keys or propose mainnet deployment as the first step.',
        ].join(' '),
        prompt: [
          'Design an initial engineering plan for this Web3 product.',
          'Product idea: ' + idea,
          'Target environment: ' + chain,
          'Builder experience: ' + experience,
          '',
          'Return these sections:',
          '1. Product scope and explicit non-goals',
          '2. Proposed architecture and components',
          '3. Smart-contract boundaries and state transitions',
          '4. Threat model and economic failure modes',
          '5. Data and external dependencies',
          '6. Test plan (unit, fuzz, invariant, integration)',
          '7. Staged milestones from local development to testnet',
          '8. Open questions and assumptions to validate',
          'Keep it actionable. Avoid invented performance claims or unsupported market statistics.',
        ].join('\n'),
        maxTokens: 2200,
        thinkingMode: 'DEEP',
      });
      return json({ result: result.text });
    } catch (err) {
      console.error('Architecture generation failed', err);
      return error('Architecture generation is temporarily unavailable. Please try again.', 503);
    }
  }],
});