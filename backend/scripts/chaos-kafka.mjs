#!/usr/bin/env node
/**
 * Outage drill: Kafka goes down in the middle of banking. Money must keep moving correctly (the ledger does not
 * wait for Kafka), nothing may answer 5xx, and the events written during the outage must be delivered (emails
 * arrive) once Kafka is back. Needs the dev stack and the two enrolled administrators, like scripts/e2e-abuse.mjs.
 *
 *   COMPOSE="docker compose" ADMIN_EMAIL=... ADMIN_PASSWORD=... ADMIN2_EMAIL=... ADMIN2_PASSWORD=... \
 *     GATEWAY_URL=http://localhost:8080 node scripts/chaos-kafka.mjs
 * COMPOSE is the command that controls the stack (for Docker inside WSL: "wsl -e docker").
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKit } from './lib/e2e-kit.mjs';

const GATEWAY = process.env.GATEWAY_URL || 'http://localhost:8080';
const MAILPIT = process.env.MAILPIT_URL || 'http://localhost:8025';
const STATE_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '.e2e-state.json');
const KAFKA = process.env.KAFKA_CONTAINER || 'banksphere-kafka-1';
const [cmd, ...base] = (process.env.COMPOSE || 'docker').split(' ');
const docker = (...args) => execFileSync(cmd, [...base, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN2_EMAIL, ADMIN2_PASSWORD } = process.env;

const kit = createKit({ gateway: GATEWAY, mailpit: MAILPIT, stateFile: STATE_FILE });
const { check, section, sleep, api, waitFor, idem, runId, registerVerified, kycVerified, balance, bootstrapAdmin } = kit;

async function mailCount(to) {
  const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}&limit=200`);
  return ((await res.json()).messages ?? []).length;
}

console.log(`BankSphere Kafka outage drill against ${GATEWAY} (run ${runId})`);
section('Setup');
const admin = await bootstrapAdmin('admin', ADMIN_EMAIL, ADMIN_PASSWORD);
const admin2 = await bootstrapAdmin('admin2', ADMIN2_EMAIL, ADMIN2_PASSWORD);
const kyc = await kit.onboardStaff(admin, admin2, 'KYC_OFFICER', 'ckyc');
const user = await registerVerified('chaos');
await kycVerified(user, kyc);
const a = (await api('POST', '/api/v1/accounts', { token: user.token, body: { accountType: 'SAVINGS' } })).body?.data;
const b = (await api('POST', '/api/v1/accounts', { token: user.token, body: { accountType: 'CURRENT' } })).body?.data;
const t = await api('POST', '/api/v1/payments/top-ups', { token: user.token, headers: idem(), body: { accountId: a.id, amountPaise: '100000' } });
const paid = await api('POST', `/api/v1/payments/top-ups/${t.body?.data?.topUp?.id}/simulate`, { token: user.token, body: { outcome: 'success', method: 'upi' } });
await api('POST', `/api/v1/payments/top-ups/${t.body?.data?.topUp?.id}/confirm`, { token: user.token, body: { razorpayPaymentId: paid.body?.data?.razorpay_payment_id, razorpayOrderId: paid.body?.data?.razorpay_order_id, razorpaySignature: paid.body?.data?.razorpay_signature } });
check('a customer with ₹1,000 in a savings account', Boolean(await waitFor(async () => ((await balance(user.token, a.id)) === '100000' ? true : null), { timeoutMs: 30_000 })));
await sleep(5000); // let the set-up emails settle
const mailsBefore = await mailCount(user.email);

section('Kafka is switched off');
docker('stop', KAFKA);
try {
  const moves = [];
  for (let i = 0; i < 5; i++) moves.push(await api('POST', '/api/v1/transactions/transfer', { token: user.token, headers: idem(), body: { sourceAccountId: a.id, destinationAccountId: b.id, amountInPaise: '1000' } }));
  check('5 transfers during the outage all succeed (201): the ledger does not wait for Kafka', moves.every((r) => r.status === 201), moves.map((r) => r.status));
  check('...the balances are exactly right', (await balance(user.token, a.id)) === '95000' && (await balance(user.token, b.id)) === '5000');
  check('...sign-in, profile and account pages still answer', (await api('GET', '/api/v1/auth/me', { token: user.token })).status === 200 && (await api('GET', '/api/v1/accounts', { token: user.token })).status === 200);
} finally {
  docker('start', KAFKA);
}

section('Kafka is back');
const healthy = await waitFor(async () => (docker('inspect', '-f', '{{.State.Health.Status}}', KAFKA).trim() === 'healthy' ? true : null), { timeoutMs: 180_000, intervalMs: 3000 });
check('Kafka is healthy again', Boolean(healthy));
const caughtUp = await waitFor(async () => ((await mailCount(user.email)) > mailsBefore ? true : null), { timeoutMs: 180_000, intervalMs: 3000 });
check('the notifications held back during the outage are delivered afterwards', Boolean(caughtUp), { before: mailsBefore, after: await mailCount(user.email) });
const after = await api('POST', '/api/v1/transactions/transfer', { token: user.token, headers: idem(), body: { sourceAccountId: b.id, destinationAccountId: a.id, amountInPaise: '5000' } });
check('banking carries on normally after the outage', after.status === 201 && (await balance(user.token, a.id)) === '100000', after.body);

section('Global');
check('not a single 5xx in the whole drill', kit.serverErrors.length === 0, kit.serverErrors);
process.exit(kit.summary());
