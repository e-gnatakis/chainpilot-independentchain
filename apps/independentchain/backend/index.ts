import { router, json, error, secrets } from '@appdeploy/sdk';

const RPC_URL = 'https://api.mainnet-beta.solana.com';
const SUPABASE_URL = 'https://xlybzptupdoyjloichhz.supabase.co';
const SUPABASE_SECRET_NAME = 'SUPABASE_SERVICE_ROLE_KEY';

async function rpc(method: string, params: unknown[] = []) {
  const response = await fetch(RPC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: method, method, params }),
  });

  if (!response.ok) {
    throw new Error('Solana RPC returned HTTP ' + response.status);
  }

  const payload = (await response.json()) as {
    result?: unknown;
    error?: { message?: string };
  };

  if (payload.error) {
    throw new Error(payload.error.message || 'RPC method failed: ' + method);
  }

  return payload.result;
}

type ValidatorMetrics = {
  status: 'available' | 'unavailable';
  currentVoteAccounts: number | null;
  delinquentVoteAccounts: number | null;
  currentActivatedStakeSol: number | null;
  top10StakeSharePct: number | null;
};

function summarizeVoteAccounts(payload: unknown): ValidatorMetrics {
  const unavailable: ValidatorMetrics = {
    status: 'unavailable',
    currentVoteAccounts: null,
    delinquentVoteAccounts: null,
    currentActivatedStakeSol: null,
    top10StakeSharePct: null,
  };

  if (!payload || typeof payload !== 'object') return unavailable;

  const data = payload as { current?: unknown; delinquent?: unknown };
  if (!Array.isArray(data.current) || !Array.isArray(data.delinquent)) {
    return unavailable;
  }

  const accounts = data.current as Array<{ activatedStake?: number | string }>;
  const stakes = accounts.map(account => Number(account.activatedStake));
  const completeStakeData = stakes.every(value => Number.isFinite(value) && value >= 0);

  if (!completeStakeData) {
    return {
      status: 'available',
      currentVoteAccounts: accounts.length,
      delinquentVoteAccounts: data.delinquent.length,
      currentActivatedStakeSol: null,
      top10StakeSharePct: null,
    };
  }

  const totalStakeLamports = stakes.reduce((total, value) => total + value, 0);
  const topTenStakeLamports = [...stakes]
    .sort((a, b) => b - a)
    .slice(0, 10)
    .reduce((total, value) => total + value, 0);

  return {
    status: 'available',
    currentVoteAccounts: accounts.length,
    delinquentVoteAccounts: data.delinquent.length,
    currentActivatedStakeSol: totalStakeLamports / 1_000_000_000,
    top10StakeSharePct:
      totalStakeLamports > 0
        ? (topTenStakeLamports / totalStakeLamports) * 100
        : null,
  };
}

async function readSupabaseSecret() {
  const names = await secrets.listSecretNames();
  if (!names.includes(SUPABASE_SECRET_NAME)) return null;
  return secrets.readSecret(SUPABASE_SECRET_NAME);
}

async function persistSnapshot(input: {
  currentSlot: number;
  epoch: number;
  slotIndex: number;
  slotsInEpoch: number;
  epochProgress: number;
  samplePeriodSeconds: number | null;
  sampledTransactions: number | null;
  sampleTps: number | null;
  healthStatus: 'healthy' | 'unhealthy' | 'unknown';
  rawResponse: unknown;
}): Promise<'stored' | 'not_configured' | 'failed'> {
  try {
    const key = await readSupabaseSecret();
    if (!key) return 'not_configured';

    const response = await fetch(
      SUPABASE_URL + '/rest/v1/rpc/record_solana_network_snapshot',
      {
        method: 'POST',
        headers: {
          apikey: key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          p_current_slot: input.currentSlot,
          p_epoch: input.epoch,
          p_slot_index: input.slotIndex,
          p_slots_in_epoch: input.slotsInEpoch,
          p_epoch_progress_pct: input.epochProgress,
          p_sample_period_seconds: input.samplePeriodSeconds,
          p_sampled_transactions: input.sampledTransactions,
          p_sample_tps: input.sampleTps,
          p_health_status: input.healthStatus,
          p_raw_response: input.rawResponse,
        }),
      }
    );

    return response.ok ? 'stored' : 'failed';
  } catch {
    return 'failed';
  }
}

export const handler = router({
  'GET /api/_healthcheck': [async () => json({ message: 'Success' })],

  'GET /api/solana/network': [
    async () => {
      try {
        const [health, slot, epochInfo, samples, voteAccounts] = await Promise.all([
          rpc('getHealth'),
          rpc('getSlot', [{ commitment: 'confirmed' }]),
          rpc('getEpochInfo', [{ commitment: 'confirmed' }]),
          rpc('getRecentPerformanceSamples', [1]),
          rpc('getVoteAccounts', [{ commitment: 'confirmed' }]).catch(() => null),
        ]);

        const sample = Array.isArray(samples)
          ? (samples[0] as
              | {
                  numTransactions?: number;
                  samplePeriodSecs?: number;
                }
              | undefined)
          : undefined;

        const sampleTps =
          sample &&
          sample.samplePeriodSecs &&
          sample.numTransactions !== undefined
            ? sample.numTransactions / sample.samplePeriodSecs
            : null;

        const validatorMetrics = summarizeVoteAccounts(voteAccounts);

        const epoch = epochInfo as {
          epoch: number;
          slotIndex: number;
          slotsInEpoch: number;
        };

        const epochProgress = epoch.slotsInEpoch
          ? (epoch.slotIndex / epoch.slotsInEpoch) * 100
          : 0;

        const healthStatus =
          health === 'ok' ? 'healthy' : 'unknown';

        const persistenceStatus = await persistSnapshot({
          currentSlot: Number(slot),
          epoch: epoch.epoch,
          slotIndex: epoch.slotIndex,
          slotsInEpoch: epoch.slotsInEpoch,
          epochProgress,
          sampleTps,
          samplePeriodSeconds: sample?.samplePeriodSecs ?? null,
          sampledTransactions: sample?.numTransactions ?? null,
          healthStatus,
          rawResponse: {
            health,
            slot,
            epochInfo,
            performanceSample: sample ?? null,
            validatorSummary: validatorMetrics,
          },
        });
        return json({
          status: healthStatus === 'healthy' ? 'healthy' : 'unavailable',
          currentSlot: slot,
          epoch: epoch.epoch,
          slotIndex: epoch.slotIndex,
          slotsInEpoch: epoch.slotsInEpoch,
          epochProgress,
          sampleTps,
          samplePeriodSeconds: sample?.samplePeriodSecs ?? null,
          sampledTransactions: sample?.numTransactions ?? null,
          persistenceStatus,
          validatorMetrics,
          updatedAt: new Date().toISOString(),
          source: 'Solana public mainnet-beta RPC',
        });
      } catch (cause) {
        const message =
          cause instanceof Error ? cause.message : 'Unknown RPC error';

        return error(
          'Unable to retrieve Solana network telemetry: ' + message,
          502
        );
      }
    },
  ],

  'GET /api/solana/history': [
    async ({ query }) => {
      try {
        const key = await readSupabaseSecret();

        if (!key) {
          return json({
            status: 'not_configured',
            points: [],
            totalObservations: 0,
            windowHours: 24,
          });
        }

        const requestedHours = Number(query.hours ?? 24);
        const hours = [1, 24, 168].includes(requestedHours)
          ? requestedHours
          : 24;

        const response = await fetch(
          SUPABASE_URL + '/rest/v1/rpc/get_solana_network_history',
          {
            method: 'POST',
            headers: {
              apikey: key,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              p_hours: hours,
              p_limit: 240,
            }),
          }
        );

        if (!response.ok) {
          return json({
            status: 'unavailable',
            points: [],
            totalObservations: 0,
            windowHours: hours,
          });
        }

        const history = (await response.json()) as {
          points?: unknown[];
          totalObservations?: number;
          firstObservation?: string | null;
          lastObservation?: string | null;
          windowHours?: number;
        };

        return json({
          status: 'available',
          points: history.points ?? [],
          totalObservations: history.totalObservations ?? 0,
          firstObservation: history.firstObservation ?? null,
          lastObservation: history.lastObservation ?? null,
          windowHours: history.windowHours ?? hours,
        });
      } catch {
        return json({
          status: 'unavailable',
          points: [],
          totalObservations: 0,
          windowHours: 24,
        });
      }
    },
  ],

  'GET /api/research/dapps': [
    async () => {
      const programs = [
        { name: 'Jupiter v6', category: 'DEX aggregator', id: 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4' },
        { name: 'Orca Whirlpool', category: 'AMM / liquidity', id: 'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc' },
      ];
      const results = await Promise.all(programs.map(async (program) => {
        try {
          const [account, signatures] = await Promise.all([
            rpc('getAccountInfo', [program.id, { encoding: 'base64', commitment: 'confirmed' }]),
            rpc('getSignaturesForAddress', [program.id, { limit: 20, commitment: 'confirmed' }]),
          ]);
          const info = (account as any)?.value;
          return { ...program, executable: info?.executable === true, owner: info?.owner ?? null,
            observedSignatures: Array.isArray(signatures) ? signatures.length : 0,
            latestObserved: Array.isArray(signatures) && signatures[0] ? signatures[0].blockTime : null,
            status: info?.executable ? 'verified_on_chain' : 'not_verified' };
        } catch (e) {
          return { ...program, executable: null, owner: null, observedSignatures: null, latestObserved: null,
            status: 'rpc_unavailable', error: e instanceof Error ? e.message : 'RPC error' };
        }
      }));
      return json({ source: 'Solana public mainnet-beta RPC', sampledAt: new Date().toISOString(),
        sampleLimit: 20, programs: results,
        methodology: 'Observed signatures returned for each program address. This is a bounded sample, not complete protocol transaction volume or unique users.' });
    },
  ],

  'GET /api/research/token': [
    async ({ query }) => {
      const mint = String(query.mint ?? '').trim();
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return error('Enter a valid Solana mint address.', 400);
      try {
        const [supply, largest, account] = await Promise.all([
          rpc('getTokenSupply', [mint, { commitment: 'confirmed' }]),
          rpc('getTokenLargestAccounts', [mint, { commitment: 'confirmed' }]),
          rpc('getAccountInfo', [mint, { encoding: 'base64', commitment: 'confirmed' }]),
        ]);
        const s = (supply as any)?.value ?? null;
        return json({ mint, supply: s, largestAccounts: (largest as any) ?? [],
          mintAccount: (account as any)?.value ? { owner: (account as any).value.owner, executable: (account as any).value.executable, lamports: (account as any).value.lamports } : null,
          source: 'Solana public mainnet-beta RPC', commitment: 'confirmed', sampledAt: new Date().toISOString(),
          caveat: 'Largest token accounts are not necessarily individual holders. Custodial, pooled and program-owned accounts can represent many users.' });
      } catch (e) { return error('Token lookup failed: ' + (e instanceof Error ? e.message : 'RPC error'), 502); }
    },
  ],

  'GET /api/research/wallet': [
    async ({ query }) => {
      const address = String(query.address ?? '').trim();
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return error('Enter a valid Solana address.', 400);
      try {
        const [balance, tokens, signatures, account] = await Promise.all([
          rpc('getBalance', [address, { commitment: 'confirmed' }]),
          rpc('getTokenAccountsByOwner', [address, { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' }, { encoding: 'jsonParsed', commitment: 'confirmed' }]),
          rpc('getSignaturesForAddress', [address, { limit: 20, commitment: 'confirmed' }]),
          rpc('getAccountInfo', [address, { encoding: 'base64', commitment: 'confirmed' }]),
        ]);
        const tokenRows = ((tokens as any)?.value ?? []).map((row: any) => ({
          mint: row.account?.data?.parsed?.info?.mint,
          amount: row.account?.data?.parsed?.info?.tokenAmount?.uiAmountString,
          decimals: row.account?.data?.parsed?.info?.tokenAmount?.decimals,
          state: row.account?.data?.parsed?.info?.state,
        }));
        return json({ address, balanceSol: Number((balance as any)?.value ?? 0) / 1e9,
          tokenAccounts: tokenRows, recentSignatures: signatures ?? [],
          account: (account as any)?.value ? { owner: (account as any).value.owner, executable: (account as any).value.executable, lamports: (account as any).value.lamports } : null,
          source: 'Solana public mainnet-beta RPC', commitment: 'confirmed', sampledAt: new Date().toISOString(),
          caveat: 'Token accounts and recent signatures are a bounded RPC view. An address is not necessarily one person or entity.' });
      } catch (e) { return error('Wallet lookup failed: ' + (e instanceof Error ? e.message : 'RPC error'), 502); }
    },
  ],

  'GET /api/research/protocols': [
    async () => {
      const programs = [
        { name: 'Jupiter v6', category: 'DEX aggregator', id: 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4' },
        { name: 'Orca Whirlpool', category: 'AMM / liquidity', id: 'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc' },
        { name: 'Solana Stake Program', category: 'Staking infrastructure', id: 'Stake11111111111111111111111111111111111111' },
      ];
      const results = await Promise.all(programs.map(async (program) => {
        try {
          const sigs = await rpc('getSignaturesForAddress', [program.id, { limit: 12, commitment: 'confirmed' }]) as any[];
          const sample = Array.isArray(sigs) ? sigs.slice(0, 6) : [];
          const txs = await Promise.all(sample.map((s: any) => rpc('getTransaction', [s.signature, { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }]).catch(() => null)));
          const valid = txs.filter(Boolean) as any[];
          const payers = new Set(valid.map((tx: any) => {
            const key = tx?.transaction?.message?.accountKeys?.[0];
            return typeof key === 'string' ? key : key?.pubkey;
          }).filter(Boolean));
          const fees = valid.reduce((sum: number, tx: any) => sum + Number(tx?.meta?.fee ?? 0), 0);
          return { ...program, observedSignatures: sigs?.length ?? 0, inspectedTransactions: valid.length,
            successfulTransactions: valid.filter((tx: any) => tx?.meta?.err == null).length,
            distinctSampledFeePayers: payers.size, sampledFeesSol: fees / 1e9,
            latestObserved: sigs?.[0]?.blockTime ?? null, status: 'available' };
        } catch (e) { return { ...program, status: 'unavailable', error: e instanceof Error ? e.message : 'RPC error' }; }
      }));
      return json({ programs: results, sampledAt: new Date().toISOString(), source: 'Solana public mainnet-beta RPC',
        methodology: 'At most 12 recent address signatures and up to 6 fetched transactions per program. Fees and fee-payer counts apply only to fetched transactions; program-address signatures can include transactions that merely reference the program. Not total protocol fees, revenue, TVL or users.' });
    },
  ],

  'GET /api/tools/address': [    async ({ query }) => {
      const address = String(query.address ?? '').trim();
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return error('Enter a valid Solana address.', 400);
      try {
        const [account, signatures, balance] = await Promise.all([
          rpc('getAccountInfo', [address, { encoding: 'base64', commitment: 'confirmed' }]),
          rpc('getSignaturesForAddress', [address, { limit: 15, commitment: 'confirmed' }]),
          rpc('getBalance', [address, { commitment: 'confirmed' }]),
        ]);
        const value = (account as any)?.value;
        return json({ address, exists: !!value, owner: value?.owner ?? null, executable: value?.executable ?? null,
          lamports: value?.lamports ?? null, balanceSol: Number((balance as any)?.value ?? 0) / 1e9,
          recentSignatures: signatures ?? [], source: 'Solana public mainnet-beta RPC',
          sampledAt: new Date().toISOString(), caveat: 'Only the latest 15 signatures are requested. Absence of returned history does not prove an address was never used.' });
      } catch (e) { return error('Address inspection failed: ' + (e instanceof Error ? e.message : 'RPC error'), 502); }
    },
  ],

  'GET /api/tools/transaction': [
    async ({ query }) => {
      const signature = String(query.signature ?? '').trim();
      if (!/^[1-9A-HJ-NP-Za-km-z]{80,100}$/.test(signature)) return error('Enter a valid transaction signature.', 400);
      try {
        const tx = await rpc('getTransaction', [signature, { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }]) as any;
        if (!tx) return json({ found: false, signature, source: 'Solana public mainnet-beta RPC' });
        const message = tx.transaction?.message;
        return json({ found: true, signature, slot: tx.slot, blockTime: tx.blockTime,
          feeSol: Number(tx.meta?.fee ?? 0) / 1e9, error: tx.meta?.err ?? null,
          status: tx.meta?.err == null ? 'success' : 'failed',
          accountKeys: (message?.accountKeys ?? []).slice(0, 20).map((k: any) => typeof k === 'string' ? k : k.pubkey),
          instructions: (message?.instructions ?? []).slice(0, 20).map((ix: any) => ({ program: ix.program, programId: ix.programId, parsedType: ix.parsed?.type ?? null, parsedInfo: ix.parsed?.info ?? null })),
          source: 'Solana public mainnet-beta RPC', sampledAt: new Date().toISOString() });
      } catch (e) { return error('Transaction lookup failed: ' + (e instanceof Error ? e.message : 'RPC error'), 502); }
    },
  ],
});

// Runs independently of dashboard traffic. Only genuine RPC responses are persisted.
export const hourlySolanaSampler = async (event: {
  type: 'cron';
  name: string;
  invocationId: string;
  payload: Record<string, never>;
  scheduledTime: string;
  invokedTime: string;
}) => {
  try {
    const [health, slot, epochInfo, samples, voteAccounts] = await Promise.all([
      rpc('getHealth'),
      rpc('getSlot', [{ commitment: 'confirmed' }]),
      rpc('getEpochInfo', [{ commitment: 'confirmed' }]),
      rpc('getRecentPerformanceSamples', [1]),
      rpc('getVoteAccounts', [{ commitment: 'confirmed' }]).catch(() => null),
    ]);

    const sample = Array.isArray(samples)
      ? (samples[0] as
          | { numTransactions?: number; samplePeriodSecs?: number }
          | undefined)
      : undefined;

    const sampleTps =
      sample?.samplePeriodSecs && sample.numTransactions !== undefined
        ? sample.numTransactions / sample.samplePeriodSecs
        : null;

    const validatorMetrics = summarizeVoteAccounts(voteAccounts);

    const epoch = epochInfo as {
      epoch: number;
      slotIndex: number;
      slotsInEpoch: number;
    };

    const epochProgress = epoch.slotsInEpoch
      ? (epoch.slotIndex / epoch.slotsInEpoch) * 100
      : 0;

    const persistenceStatus = await persistSnapshot({
      currentSlot: Number(slot),
      epoch: epoch.epoch,
      slotIndex: epoch.slotIndex,
      slotsInEpoch: epoch.slotsInEpoch,
      epochProgress,
      sampleTps,
      samplePeriodSeconds: sample?.samplePeriodSecs ?? null,
      sampledTransactions: sample?.numTransactions ?? null,
      healthStatus: health === 'ok' ? 'healthy' : 'unknown',
      rawResponse: {
        health,
        slot,
        epochInfo,
        performanceSample: sample ?? null,
        validatorSummary: validatorMetrics,
        collection: {
          type: 'scheduled_hourly',
          scheduledTime: event.scheduledTime,
          invokedTime: event.invokedTime,
        },
      },
    });

    if (persistenceStatus !== 'stored') {
      console.warn('Hourly Solana sampler did not persist snapshot:', persistenceStatus);
    }
  } catch (cause) {
    console.warn(
      'Hourly Solana sampler failed:',
      cause instanceof Error ? cause.message : 'Unknown error'
    );
  }

  // Return success so transient RPC/Supabase failures do not trigger endless retries.
  return { statusCode: 200 };
};
