#!/usr/bin/env node
/**
 * Seeds a realistic, production-looking bank on a FRESH local stack, for the demo film. Everything goes
 * through the public APIs exactly as people would use them (verification emails from Mailpit, four-eyes staff
 * onboarding, KYC by an officer, teller floats, real ledger postings, simulated Razorpay top-ups), so every
 * rupee on screen moved through the real ledger. The people are fictional; nothing leaves this machine.
 *
 *   COMPOSE="wsl -e env STAFF_EMAIL_DOMAIN=banksphere.in docker compose -p banksphere-demo -f docker-compose.yml -f docker-compose.dev.yml" \
 *     node demo-film/seed/seed-demo.mjs
 *
 * Credentials and authenticator secrets are written to demo-film/.state/demo.json (git-ignored).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKit } from '../../backend/scripts/lib/e2e-kit.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const STATE_DIR = path.join(here, '..', '.state');
const STATE_FILE = path.join(STATE_DIR, 'demo.json');
const KIT_STATE = path.join(STATE_DIR, 'kit.json');
fs.mkdirSync(STATE_DIR, { recursive: true });

const GATEWAY = process.env.GATEWAY_URL || 'http://localhost:8080';
const MAILPIT = process.env.MAILPIT_URL || 'http://localhost:8025';
const DOMAIN = process.env.STAFF_EMAIL_DOMAIN || 'banksphere.in';
const PASSWORD = process.env.DEMO_PASSWORD || 'Sphere-Demo-2026!';
const compose = (process.env.COMPOSE || 'docker compose -p banksphere-demo -f docker-compose.yml -f docker-compose.dev.yml').split(' ');

const kit = createKit({ gateway: GATEWAY, mailpit: MAILPIT, stateFile: KIT_STATE });
const { api, waitFor, waitForEmail, tokenFrom, idem, freshTotp, enrolMfa, sleep } = kit;

const demo = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : {};
const save = () => fs.writeFileSync(STATE_FILE, JSON.stringify({ password: PASSWORD, ...demo }, null, 2), { mode: 0o600 });
const rupees = (r) => String(Math.round(r * 100));
const must = (res, what, ok = [200, 201, 202]) => {
  if (!ok.includes(res.status)) throw new Error(`${what}: ${res.status} ${JSON.stringify(res.body).slice(0, 400)}`);
  return res.body?.data;
};
const log = (s) => console.log(`• ${s}`);

async function login(email, secret) {
  const res = await api('POST', '/api/v1/auth/login', { body: { email, password: PASSWORD } });
  must(res, `login ${email}`);
  if (!res.body.data.mfaRequired) return { token: res.body.data.tokens.accessToken, id: res.body.data.user.id };
  const mfa = await api('POST', '/api/v1/auth/login/mfa', { body: { challengeToken: res.body.data.challengeToken, code: await freshTotp(secret) } });
  must(mfa, `mfa ${email}`);
  return { token: mfa.body.data.tokens.accessToken, refresh: mfa.body.data.tokens.refreshToken, id: mfa.body.data.user.id };
}

// ---------------------------------------------------------------------------- administrators
async function admins() {
  demo.admins ??= [];
  for (const [name, label] of [['meera.iyer', 'Head of Operations'], ['rohan.kapoor', 'Branch Manager']]) {
    const email = `${name}@${DOMAIN}`;
    let entry = demo.admins.find((a) => a.email === email);
    if (!entry) {
      const [cmd, ...base] = compose;
      const out = execFileSync(cmd, [...base, 'run', '--rm', '-T', '--no-deps', '-e', `ADMIN_EMAIL=${email}`, '-e', `ADMIN_PASSWORD=${PASSWORD}`, 'auth-service', 'node', 'dist/scripts/create-admin.js'], { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
      const enrolmentToken = /ENROLMENT_TOKEN=([A-Za-z0-9_-]+)/.exec(out)?.[1];
      if (!enrolmentToken) throw new Error(`no enrolment token for ${email}\n${out}`);
      const first = await api('POST', '/api/v1/auth/login', { body: { email, password: PASSWORD } });
      const enrol = await enrolMfa(must(first, 'admin login').tokens.accessToken, PASSWORD, enrolmentToken);
      if (enrol.enableStatus !== 200) throw new Error(`admin enrol ${JSON.stringify(enrol)}`);
      entry = { email, label, secret: enrol.secret };
      demo.admins.push(entry);
      save();
      log(`administrator ${email} (${label})`);
    }
  }
  return Promise.all(demo.admins.map(async (a) => ({ ...a, ...(await login(a.email, a.secret)) })));
}

// ---------------------------------------------------------------------------- staff (four-eyes)
const STAFF = [
  ['arjun.menon', 'TELLER'],
  ['rahul.verma', 'TELLER'],
  ['priya.nair', 'TELLER'], // kept without a session today: the film issues her float live
  ['kavya.reddy', 'KYC_OFFICER'],
  ['aditya.rao', 'KYC_OFFICER'],
  ['vikram.shah', 'FRAUD_ANALYST'],
  ['neha.joshi', 'FRAUD_ANALYST'],
  ['sana.khan', 'SUPPORT'],
];

async function staff(lead, second) {
  demo.staff ??= {};
  for (const [name, role] of STAFF) {
    const email = `${name}@${DOMAIN}`;
    if (demo.staff[name]) continue;
    const req = must(await api('POST', '/api/v1/auth/admin/users', { token: lead.token, body: { email, role } }), `request ${email}`);
    must(await api('POST', `/api/v1/auth/admin/requests/${req.requestId}/approve`, { token: second.token }), `approve ${email}`);
    const mail = await waitForEmail(email, /Activate your BankSphere staff account/);
    const act = must(await api('POST', '/api/v1/auth/staff/activate', { body: { token: tokenFrom(mail.text), password: PASSWORD } }), `activate ${email}`);
    const enrol = await enrolMfa(act.tokens.accessToken, PASSWORD, act.enrolmentToken);
    if (enrol.enableStatus !== 200) throw new Error(`enrol ${email}`);
    demo.staff[name] = { email, role, secret: enrol.secret };
    save();
    log(`staff ${email} (${role})`);
  }
  const out = {};
  for (const [name] of STAFF) out[name] = { ...demo.staff[name], ...(await login(demo.staff[name].email, demo.staff[name].secret)) };
  return out;
}

// ---------------------------------------------------------------------------- customers
// [first, last, email, phone, dob, address, kyc, accounts, salary (₹), employer]
const CUSTOMERS = [
  ['Aarav', 'Mehta', 'aarav.mehta@gmail.com', '+919820145377', '1990-03-14', 'Flat 1203, Lodha Bellissimo, Mahalaxmi, Mumbai 400011', 'VERIFIED', ['SAVINGS', 'CURRENT'], 185000, 'Salary credit — Zeta Fintech Pvt Ltd'],
  ['Diya', 'Kulkarni', 'diya.kulkarni@outlook.com', '+919845012764', '1994-07-02', '42 Koregaon Park Lane 6, Pune 411001', 'VERIFIED', ['SAVINGS'], 96000, 'Salary credit — Persistent Systems'],
  ['Kabir', 'Malhotra', 'kabir.malhotra@gmail.com', '+919811403320', '1987-11-23', 'C-14 Greater Kailash II, New Delhi 110048', 'VERIFIED', ['SAVINGS', 'CURRENT'], 142000, 'Consulting fees — Malhotra & Associates'],
  ['Ishita', 'Banerjee', 'ishita.banerjee@yahoo.in', '+919830077215', '1996-01-30', '18 Ballygunge Place, Kolkata 700019', 'VERIFIED', ['SAVINGS'], 78000, 'Salary credit — TCS Kolkata'],
  ['Rohan', 'Deshpande', 'rohan.deshpande@gmail.com', '+919890233418', '1991-05-09', '7 Prabhat Road, Erandwane, Pune 411004', 'VERIFIED', ['SAVINGS'], 118000, 'Salary credit — Thoughtworks'],
  ['Meenakshi', 'Sundaram', 'meenakshi.s@gmail.com', '+919840156602', '1983-09-17', '23 Besant Avenue, Adyar, Chennai 600020', 'VERIFIED', ['SAVINGS', 'CURRENT'], 164000, 'Salary credit — Apollo Hospitals'],
  ['Arjun', 'Bhatia', 'arjun.bhatia@protonmail.com', '+919873390124', '1993-12-05', '55 Sector 15A, Noida 201301', 'VERIFIED', ['SAVINGS'], 88000, 'Salary credit — Paytm'],
  ['Zara', 'Sheikh', 'zara.sheikh@gmail.com', '+919867781203', '1998-04-21', '9 Carter Road, Bandra West, Mumbai 400050', 'VERIFIED', ['SAVINGS'], 64000, 'Salary credit — Nykaa'],
  ['Vihaan', 'Agarwal', 'vihaan.agarwal@gmail.com', '+919829071144', '1989-08-11', '12 Civil Lines, Jaipur 302006', 'VERIFIED', ['SAVINGS', 'CURRENT'], 152000, 'Business receipts — Agarwal Textiles'],
  ['Ananya', 'Pillai', 'ananya.pillai@gmail.com', '+919847760321', '1995-02-27', '31 Panampilly Nagar, Kochi 682036', 'VERIFIED', ['SAVINGS'], 82000, 'Salary credit — UST Global'],
  ['Siddharth', 'Rao', 'siddharth.rao@outlook.com', '+919886540017', '1986-06-19', '402 Prestige Shantiniketan, Whitefield, Bengaluru 560048', 'VERIFIED', ['SAVINGS', 'CURRENT'], 198000, 'Salary credit — Flipkart'],
  ['Kiara', 'Fernandes', 'kiara.fernandes@gmail.com', '+919822113908', '1997-10-08', '6 Fontainhas, Panaji, Goa 403001', 'VERIFIED', ['SAVINGS'], 58000, 'Salary credit — Taj Hotels'],
  ['Aditya', 'Chauhan', 'aditya.chauhan@gmail.com', '+919815502286', '1992-03-03', '88 Sector 17, Chandigarh 160017', 'VERIFIED', ['SAVINGS'], 91000, 'Salary credit — Infosys Chandigarh'],
  ['Riya', 'Saxena', 'riya.saxena@gmail.com', '+919839904417', '1999-07-16', '21 Hazratganj, Lucknow 226001', 'VERIFIED', ['SAVINGS'], 52000, 'Stipend — IIM Lucknow'],
  ['Neel', 'Joshi', 'neel.joshi@gmail.com', '+919825036671', '1988-01-12', '14 CG Road, Navrangpura, Ahmedabad 380009', 'VERIFIED', ['SAVINGS', 'CURRENT'], 134000, 'Business receipts — Joshi Pharma'],
  ['Tara', 'Krishnan', 'tara.krishnan@gmail.com', '+919845577120', '1993-11-29', '5 Indiranagar 100 Feet Road, Bengaluru 560038', 'VERIFIED', ['SAVINGS'], 107000, 'Salary credit — Swiggy'],
  ['Farhan', 'Qureshi', 'farhan.qureshi@gmail.com', '+919849021738', '1990-09-25', '3 Banjara Hills Road 12, Hyderabad 500034', 'VERIFIED', ['SAVINGS'], 99000, 'Salary credit — Microsoft IDC'],
  ['Pooja', 'Hegde', 'pooja.hegde@gmail.com', '+919845093312', '1994-05-14', '77 Kadri Hills, Mangaluru 575004', 'REJECTED', [], 0, ''],
  ['Yash', 'Thakur', 'yash.thakur@gmail.com', '+919816650092', '2000-02-08', '19 Mall Road, Shimla 171001', 'PENDING', [], 0, ''],
  ['Sneha', 'Patil', 'sneha.patil@gmail.com', '+919822760045', '1997-08-30', '28 Gangapur Road, Nashik 422013', 'PENDING', [], 0, ''],
  ['Imran', 'Siddiqui', 'imran.siddiqui@gmail.com', '+919839012276', '1985-12-18', '10 Aminabad, Lucknow 226018', 'PENDING', [], 0, ''],
  ['Lavanya', 'Iyer', 'lavanya.iyer@gmail.com', '+919840332198', '1996-06-06', '4 T Nagar, Chennai 600017', 'PENDING', [], 0, ''],
];

async function customers(officer) {
  demo.customers ??= {};
  const people = {};
  for (const [first, last, email, phone, dob, address, kyc, types, salary, employer] of CUSTOMERS) {
    let c = demo.customers[email];
    if (!c) {
      must(await api('POST', '/api/v1/auth/register', { body: { email, password: PASSWORD } }), `register ${email}`);
      const mail = await waitForEmail(email, /Verify your BankSphere email/);
      must(await api('POST', '/api/v1/auth/email/verify', { body: { token: tokenFrom(mail.text) } }), `verify ${email}`);
      const s = await login(email);
      must(await api('POST', '/api/v1/customers/me', { token: s.token, body: { fullName: `${first} ${last}`, phoneNumber: phone, dateOfBirth: dob, address } }), `profile ${email}`);
      c = { email, name: `${first} ${last}`, id: s.id, accounts: [] };
      demo.customers[email] = c;
      save();
    }
    people[email] = { ...c, salary, employer, types, kyc, token: (await login(email, c.secret)).token };
  }
  log(`${Object.keys(people).length} customers registered with verified emails and profiles`);

  for (const p of Object.values(people)) {
    if (p.kyc === 'PENDING') continue;
    const profile = must(await api('GET', `/api/v1/customers/${p.id}`, { token: officer.token }), 'read profile');
    if (profile.kycStatus === p.kyc) continue;
    must(await api('PATCH', `/api/v1/customers/${p.id}/kyc`, { token: officer.token, body: { kycStatus: p.kyc, expectedVersion: profile.version } }), `kyc ${p.email}`);
  }
  log('KYC decided: 17 verified, 1 rejected, 4 waiting in the queue');

  for (const p of Object.values(people)) {
    if (p.accounts.length >= p.types.length) continue;
    for (const accountType of p.types.slice(p.accounts.length)) {
      const acc = must(await api('POST', '/api/v1/accounts', { token: p.token, body: { accountType } }), `open ${accountType} ${p.email}`);
      p.accounts.push({ id: acc.id, number: acc.accountNumber, type: accountType });
    }
    demo.customers[p.email].accounts = p.accounts;
    save();
  }
  log('accounts opened');
  return people;
}

// ---------------------------------------------------------------------------- money
async function openTellerDay(supervisor, teller, floatRupees) {
  const current = await api('GET', '/api/v1/transactions/teller/sessions/current', { token: teller.token });
  if (current.body?.data?.status === 'OPEN') return;
  if (!current.body?.data) must(await api('POST', '/api/v1/transactions/teller/sessions', { token: supervisor.token, body: { tellerId: teller.id, openingFloatPaise: rupees(floatRupees) } }), 'issue float');
  must(await api('POST', '/api/v1/transactions/teller/sessions/accept', { token: teller.token, body: { countedFloatPaise: rupees(floatRupees) } }), 'accept float');
}

async function money(people, desk, lead, second) {
  if (demo.moneyDone) return log('money already seeded');
  const { 'arjun.menon': arjun, 'rahul.verma': rahul } = desk;
  await openTellerDay(lead, arjun, 1500000);
  await openTellerDay(second, rahul, 800000);
  const verified = Object.values(people).filter((p) => p.accounts.length);
  let cashIn = { arjun: 0, rahul: 0 };
  const supervisorOf = (teller) => (teller === arjun ? lead : second);
  /** A counter deposit; past the teller's daily single-approval total it waits for the supervisor, who approves it */
  async function deposit(teller, accountId, amount, description) {
    const res = must(await api('POST', '/api/v1/transactions/deposit', { token: teller.token, headers: idem(), body: { accountId, amountInPaise: rupees(amount), description } }), `deposit ${description}`);
    if (res.status === 'PENDING_APPROVAL') must(await api('POST', `/api/v1/transactions/cash-operations/${res.cashOperationId}/approve`, { token: supervisorOf(teller).token, headers: idem() }), 'approve deposit');
    cashIn[teller === arjun ? 'arjun' : 'rahul'] += amount;
  }

  // Salaries and business receipts over the counter
  for (const [i, p] of verified.entries()) {
    const teller = i % 2 ? rahul : arjun;
    await deposit(teller, p.accounts[0].id, p.salary, p.employer);
    if (p.accounts[1]) await deposit(teller, p.accounts[1].id, Math.round(p.salary * 0.6), 'Cash deposit — business takings');
  }
  log('salaries and business takings deposited at the counter');

  // Large deposits: above ₹2 lakh they wait for a supervisor; approved ones raise fraud alerts
  const big = [
    [people['vihaan.agarwal@gmail.com'], 480000, 'Cash deposit — wholesale textile order'],
    [people['siddharth.rao@outlook.com'], 325000, 'Cash deposit — property advance returned'],
    [people['neel.joshi@gmail.com'], 260000, 'Cash deposit — pharmacy weekly takings'],
  ];
  const ops = [];
  for (const [p, amount, description] of big) {
    const res = must(await api('POST', '/api/v1/transactions/deposit', { token: arjun.token, headers: idem(), body: { accountId: p.accounts.at(-1).id, amountInPaise: rupees(amount), description } }), 'big deposit');
    ops.push({ id: res.cashOperationId, amount });
  }
  for (const op of ops.slice(0, 2)) {
    must(await api('POST', `/api/v1/transactions/cash-operations/${op.id}/approve`, { token: lead.token, headers: idem() }), 'approve big deposit');
    cashIn.arjun += op.amount;
  }
  log('two large deposits approved by a supervisor, one left waiting for approval');

  // Cash withdrawals with one-time codes from the customers
  let cashOut = 0;
  for (const [email, amount] of [['diya.kulkarni@outlook.com', 6000], ['kabir.malhotra@gmail.com', 15000], ['zara.sheikh@gmail.com', 4000], ['aditya.chauhan@gmail.com', 10000], ['tara.krishnan@gmail.com', 8000]]) {
    const p = people[email];
    const code = must(await api('POST', '/api/v1/transactions/withdrawal-codes', { token: p.token, body: { accountId: p.accounts[0].id, amountInPaise: rupees(amount) } }), 'code');
    must(await api('POST', '/api/v1/transactions/withdraw', { token: rahul.token, headers: idem(), body: { accountId: p.accounts[0].id, amountInPaise: rupees(amount), authorizationCode: code.authorizationCode, description: 'Cash withdrawal at counter' } }), 'withdraw');
    cashOut += amount;
  }
  log('five code-authorised cash withdrawals');

  // Rahul closes his day; a supervisor counts blind and signs off
  const rahulExpected = 800000 + cashIn.rahul - cashOut;
  const closed = must(await api('POST', '/api/v1/transactions/teller/sessions/close', { token: rahul.token, body: { countedCashPaise: rupees(rahulExpected) } }), 'close rahul');
  must(await api('POST', `/api/v1/transactions/teller/sessions/${closed.id}/sign-off`, { token: second.token, body: { countedCashPaise: rupees(rahulExpected) } }), 'sign-off rahul');
  log('one teller day closed, counted blind by a supervisor and reconciled');

  // Customers who pay others turn on their authenticator, so new payees are active at once
  const payers = ['aarav.mehta@gmail.com', 'diya.kulkarni@outlook.com', 'kabir.malhotra@gmail.com', 'rohan.deshpande@gmail.com', 'meenakshi.s@gmail.com', 'siddharth.rao@outlook.com', 'tara.krishnan@gmail.com', 'farhan.qureshi@gmail.com', 'vihaan.agarwal@gmail.com'];
  for (const email of payers) {
    const p = people[email];
    if (!demo.customers[email].secret) {
      const enrol = await enrolMfa(p.token, PASSWORD);
      if (enrol.enableStatus !== 200) throw new Error(`customer mfa ${email}`);
      demo.customers[email].secret = enrol.secret;
      p.secret = enrol.secret;
      p.token = enrol.tokens.accessToken;
      save();
    }
  }
  const payees = new Map();
  async function pay(fromEmail, toEmail, amount, description, nickname) {
    const from = people[fromEmail];
    const to = people[toEmail];
    const k = `${fromEmail}>${toEmail}`;
    if (!payees.has(k)) {
      must(await api('POST', '/api/v1/transactions/beneficiaries', { token: from.token, body: { accountNumber: to.accounts[0].number, nickname } }), `payee ${k}`);
      payees.set(k, true);
    }
    must(await api('POST', '/api/v1/transactions/transfer', { token: from.token, headers: idem(), body: { sourceAccountId: from.accounts[0].id, destinationAccountNumber: to.accounts[0].number, amountInPaise: rupees(amount), description } }), `pay ${k}`);
  }
  const A = 'aarav.mehta@gmail.com';
  await pay(A, 'kiara.fernandes@gmail.com', 32000, 'Rent — December', 'Kiara (landlord)');
  await pay(A, 'kabir.malhotra@gmail.com', 4850, 'Dinner at Bombay Canteen — split', 'Kabir');
  await pay(A, 'diya.kulkarni@outlook.com', 2200, 'Concert tickets', 'Diya');
  await pay(A, 'riya.saxena@gmail.com', 15000, 'Birthday gift for Riya', 'Riya (cousin)');
  await pay(A, 'kabir.malhotra@gmail.com', 1260, 'Cab share — airport', 'Kabir');
  await pay('diya.kulkarni@outlook.com', A, 1100, 'Concert — my half back', 'Aarav');
  await pay('kabir.malhotra@gmail.com', A, 2425, 'Dinner split', 'Aarav');
  await pay('rohan.deshpande@gmail.com', 'ishita.banerjee@yahoo.in', 18500, 'Goa trip — flights', 'Ishita');
  await pay('meenakshi.s@gmail.com', 'ananya.pillai@gmail.com', 12000, 'Tuition fees — December', 'Ananya (tutor)');
  await pay('siddharth.rao@outlook.com', 'tara.krishnan@gmail.com', 45000, 'Furniture — sofa set', 'Tara');
  await pay('tara.krishnan@gmail.com', 'farhan.qureshi@gmail.com', 3600, 'Badminton club — quarterly', 'Farhan');
  await pay('farhan.qureshi@gmail.com', 'zara.sheikh@gmail.com', 7800, 'Wedding gift', 'Zara');
  await pay('vihaan.agarwal@gmail.com', 'neel.joshi@gmail.com', 38000, 'Invoice #INV-2291 — dyes', 'Joshi Pharma');
  await pay(A, 'vihaan.agarwal@gmail.com', 9999, 'Kurta order — Diwali gifts', 'Agarwal Textiles');
  // Own-account moves
  for (const email of [A, 'kabir.malhotra@gmail.com', 'siddharth.rao@outlook.com']) {
    const p = people[email];
    must(await api('POST', '/api/v1/transactions/transfer', { token: p.token, headers: idem(), body: { sourceAccountId: p.accounts[0].id, destinationAccountId: p.accounts[1].id, amountInPaise: rupees(25000), description: 'Monthly budget — to current' } }), 'own move');
  }
  log('payees added and 17 transfers between customers and their own accounts');

  // Online top-ups through the simulated Razorpay checkout
  const topUps = [];
  for (const [email, amount, method, outcome] of [
    [A, 5000, 'upi', 'success'], [A, 12000, 'card', 'success'], ['zara.sheikh@gmail.com', 2500, 'upi', 'success'], ['riya.saxena@gmail.com', 1500, 'upi', 'success'],
    ['ishita.banerjee@yahoo.in', 7000, 'netbanking', 'success'], ['kiara.fernandes@gmail.com', 3000, 'upi', 'failure'], ['aditya.chauhan@gmail.com', 20000, 'card', 'success'],
    ['ananya.pillai@gmail.com', 4500, 'upi', 'success'], ['farhan.qureshi@gmail.com', 9000, 'card', 'failure'], ['tara.krishnan@gmail.com', 6000, 'upi', 'success'],
  ]) {
    const p = people[email];
    const created = must(await api('POST', '/api/v1/payments/top-ups', { token: p.token, headers: idem(), body: { accountId: p.accounts[0].id, amountPaise: rupees(amount) } }), 'top-up');
    const paid = must(await api('POST', `/api/v1/payments/top-ups/${created.topUp.id}/simulate`, { token: p.token, body: { outcome, method } }), 'simulate');
    if (outcome === 'success') {
      must(await api('POST', `/api/v1/payments/top-ups/${created.topUp.id}/confirm`, { token: p.token, body: { razorpayPaymentId: paid.razorpay_payment_id, razorpayOrderId: paid.razorpay_order_id, razorpaySignature: paid.razorpay_signature } }), 'confirm');
      topUps.push({ id: created.topUp.id, email });
    }
  }
  log('10 online top-ups (8 paid, 2 declined by the card network)');

  // A refund: needs an administrator with a fresh authenticator code
  await sleep(3000);
  const refundable = topUps.find((t) => t.email === 'aditya.chauhan@gmail.com');
  const fresh = must(await api('POST', '/api/v1/auth/mfa/step-up', { token: lead.token, body: { code: await freshTotp(lead.secret) } }), 'step-up');
  must(await api('POST', `/api/v1/payments/admin/top-ups/${refundable.id}/refund`, { token: fresh.accessToken, body: { reason: 'Customer paid twice by mistake' } }), 'refund', [200, 202]);
  log('one top-up refunded by an administrator after a fresh authenticator check');

  demo.moneyDone = true;
  save();
}

// ---------------------------------------------------------------------------- operations
async function operations(people, desk, lead, second) {
  if (demo.opsDone) return log('operations already seeded');
  const analyst = desk['vikram.shah'];
  const alerts = await waitFor(async () => {
    const res = await api('GET', '/api/v1/fraud/alerts?limit=100', { token: analyst.token });
    return (res.body?.data?.length ?? 0) >= 2 ? res.body.data : null;
  }, { timeoutMs: 120000 });
  if (alerts?.length) {
    must(await api('PATCH', `/api/v1/fraud/alerts/${alerts[0].id}`, { token: analyst.token, body: { status: 'UNDER_REVIEW', note: 'Calling the customer to confirm the source of cash' } }), 'review alert');
    log(`${alerts.length} fraud alerts raised by the large deposits; one under review`);
  }

  // A security hold on an account, by an administrator
  const held = people['arjun.bhatia@protonmail.com'];
  must(await api('PATCH', `/api/v1/accounts/${held.accounts[0].id}/status`, { token: second.token, body: { status: 'FROZEN' } }), 'freeze');
  log('one account frozen by an administrator (security hold)');

  // Gateway IP rule: a credential-stuffing network
  await api('POST', '/api/v1/auth/admin/ip-rules', { token: lead.token, body: { cidr: '198.51.100.0/24', reason: 'Credential-stuffing source seen by the WAF', expiresInMinutes: 1440 } });
  log('a network blocked at the gateway');

  // A staff request waiting for a second administrator
  await api('POST', '/api/v1/auth/admin/users', { token: lead.token, body: { email: `harsh.vardhan@${DOMAIN}`, role: 'SUPPORT' } });
  log('a staff request waiting for second approval');

  // A few mistyped passwords show up as sign-in activity
  for (let i = 0; i < 2; i++) await api('POST', '/api/v1/auth/login', { body: { email: 'zara.sheikh@gmail.com', password: 'zara1998wrong' } });

  // Sphere has already answered a couple of Aarav's questions
  const aarav = people['aarav.mehta@gmail.com'];
  const conv = must(await api('POST', '/api/v1/assistant/conversations', { token: aarav.token, body: {} }), 'conversation');
  for (const q of ['How much did I spend this month?']) {
    await fetch(`${GATEWAY}/api/v1/assistant/conversations/${conv.id}/messages`, { method: 'POST', headers: { authorization: `Bearer ${aarav.token}`, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ content: q }) });
  }
  demo.opsDone = true;
  save();
}

// ---------------------------------------------------------------------------- run
const [lead, second] = await admins();
const desk = await staff(lead, second);
const people = await customers(desk['kavya.reddy']);
await money(people, desk, lead, second);
await operations(people, desk, lead, second);
if (kit.serverErrors.length) console.log('\nServer errors seen:\n' + kit.serverErrors.join('\n'));
console.log(`\nDemo bank seeded. Credentials: ${path.relative(process.cwd(), STATE_FILE)}`);
