/**
 * The film, beat by beat. One beat = one line of narration and the on-screen action that goes with it.
 * The voice is generated per beat (tts/), the recorder plays each screen scene beat by beat and waits for the
 * line to finish (record/), and the editor (studio/) lays the clips, voice, captions and music on one timeline.
 *
 * kind: 'title'  — full-screen chapter card (no recording)
 *       'screen' — recorded from the real app
 *       'motion' — motion graphics built in the editor
 * Narration is written for the ear: numbers in words, no symbols. `tag` is the on-screen caption for the beat.
 */
export const scenes = [
  // ------------------------------------------------------------------ cold open
  {
    id: 'open', kind: 'motion', chapter: null,
    beats: [
      { id: 'open-1', say: 'Your salary. Your rent. Your savings. Your family’s plans.' },
      { id: 'open-2', say: 'All of it, in one place. So that place had better be two things at once.' },
      { id: 'open-3', say: 'Easy enough for anyone to use. And impossible to fool.' },
      { id: 'open-4', say: 'This is BankSphere.' },
      { id: 'open-5', say: 'A complete digital bank, for customers, for branch staff, and for the team that keeps every rupee safe.' },
      { id: 'open-6', say: 'In the next few minutes, we will walk through every screen, one step at a time. No jargon. Just what it does, and why you can trust it.' },
    ],
  },

  // ------------------------------------------------------------------ 1. getting in
  { id: 'ch1', kind: 'title', number: 1, title: 'Getting in', subtitle: 'Sign up, verify, sign in' },
  {
    id: 'register', kind: 'screen', persona: 'ananya',
    beats: [
      { id: 'register-1', say: 'Meet Ananya. She wants a bank account, so she opens BankSphere and taps, open an account.', tag: 'Open an account' },
      { id: 'register-2', say: 'She enters her email and chooses a password. It has to be a strong one, and she types it twice, so a typo can never lock her out.', tag: 'Strong passwords only' },
      { id: 'register-3', say: 'One tap, and BankSphere sends her a verification email.', tag: 'Verification email sent' },
    ],
  },
  {
    id: 'verify', kind: 'screen', persona: 'inbox',
    beats: [
      { id: 'verify-1', say: 'Here is her inbox. The email has one simple link.', tag: 'Her inbox' },
      { id: 'verify-2', say: 'She taps it, and her email is confirmed. Nobody can open an account with an address they do not own.', tag: 'Email confirmed' },
    ],
  },
  {
    id: 'signin', kind: 'screen', persona: 'ananya',
    beats: [
      { id: 'signin-1', say: 'Now she signs in, with the email and password she just chose.', tag: 'Sign in' },
      { id: 'signin-2', say: 'And if someone else tries to guess her password? After five wrong tries, BankSphere locks the door for fifteen minutes.', tag: '5 wrong tries = 15 minute lock' },
    ],
  },

  // ------------------------------------------------------------------ 2. becoming a customer
  { id: 'ch2', kind: 'title', number: 2, title: 'Becoming a customer', subtitle: 'Profile and identity check' },
  {
    id: 'profile', kind: 'screen', persona: 'ananya',
    beats: [
      { id: 'profile-1', say: 'The first time she signs in, BankSphere asks for just one thing. Her profile.', tag: 'Complete your profile' },
      { id: 'profile-2', say: 'Her full name, mobile number, date of birth, and address.', tag: 'Four simple details' },
      { id: 'profile-3', say: 'She sends it, and her details go to a real person at the bank for an identity check. Banks call it K Y C. Know your customer.', tag: 'KYC: know your customer' },
    ],
  },
  {
    id: 'kyc', kind: 'screen', persona: 'kavya',
    beats: [
      { id: 'kyc-1', say: 'This is Kavya, a K Y C officer. Ananya is already waiting in her queue.', tag: 'Kavya · KYC officer' },
      { id: 'kyc-2', say: 'Kavya opens Ananya’s file, and checks every detail.', tag: 'Customer file' },
      { id: 'kyc-3', say: 'If Ananya changed anything after Kavya looked, the decision would simply be refused. Nobody can approve something they did not see.', tag: 'No approving unseen changes' },
      { id: 'kyc-4', say: 'Everything checks out. Kavya verifies her identity.', tag: 'Identity verified' },
    ],
  },
  {
    id: 'accounts', kind: 'screen', persona: 'ananya',
    beats: [
      { id: 'accounts-1', say: 'Back on Ananya’s side, she is verified, and she can open her first account.', tag: 'Verified' },
      { id: 'accounts-2', say: 'A savings account takes one tap.', tag: 'Open a savings account' },
      { id: 'accounts-3', say: 'It comes with its own twelve digit account number, ready to receive money.', tag: 'Your account number' },
    ],
  },

  // ------------------------------------------------------------------ 3. the branch
  { id: 'ch3', kind: 'title', number: 3, title: 'The branch', subtitle: 'Cash, done carefully' },
  {
    id: 'float', kind: 'screen', persona: 'meera',
    beats: [
      { id: 'float-1', say: 'Ananya wants to deposit some cash, so she visits her branch. Before the counter opens, Meera, the branch head, gives the teller her cash for the day. The opening float.', tag: 'Meera · Head of operations' },
      { id: 'float-2', say: 'Here is a clever part. Priya, the teller, has to count it herself. Her screen never shows her the amount, so she cannot just click okay. She has to really count it.', tag: 'Blind count' },
    ],
  },
  {
    id: 'deposit', kind: 'screen', persona: 'priya',
    beats: [
      { id: 'deposit-1', say: 'Ananya hands over twenty five thousand rupees. Priya finds her account by its number.', tag: 'Priya · Teller' },
      { id: 'deposit-2', say: 'She enters the amount and a note, checks the summary, and confirms.', tag: 'Review, then confirm' },
      { id: 'deposit-3', say: 'Done. The money is in Ananya’s account, and she gets an email receipt.', tag: 'Deposit completed' },
    ],
  },
  {
    id: 'balance', kind: 'screen', persona: 'ananya',
    beats: [
      { id: 'balance-1', say: 'And on Ananya’s dashboard, the balance has already updated. No refresh needed. It is live.', tag: 'Live balance' },
    ],
  },

  // ------------------------------------------------------------------ 4. everyday banking
  { id: 'ch4', kind: 'title', number: 4, title: 'Everyday banking', subtitle: 'Add money, pay people, get cash' },
  {
    id: 'aarav', kind: 'screen', persona: 'aarav',
    beats: [
      { id: 'aarav-1', say: 'Here is what BankSphere looks like once you have lived with it for a while. This is Aarav.', tag: 'Aarav · Customer' },
      { id: 'aarav-2', say: 'His balances are front and centre. Below them, every rupee in and out, in plain language.', tag: 'Everything at a glance' },
      { id: 'aarav-3', say: 'Tap an account for the full statement. Every credit, every debit, and the balance after each one.', tag: 'Full statement' },
    ],
  },
  {
    id: 'addmoney', kind: 'screen', persona: 'aarav',
    beats: [
      { id: 'addmoney-1', say: 'Need to add money? Aarav picks an amount,', tag: 'Add money' },
      { id: 'addmoney-2', say: 'and pays the way he likes. U P I, card, or net banking, through Razorpay.', tag: 'UPI · Card · Net banking' },
      { id: 'addmoney-3', say: 'In this demo the checkout runs in test mode, so no real money moves.', tag: 'Test mode' },
      { id: 'addmoney-4', say: 'The money is credited exactly once. Even if the payment network sends the same message twice, Aarav is never credited twice.', tag: 'Credited exactly once' },
    ],
  },
  {
    id: 'payees', kind: 'screen', persona: 'aarav',
    beats: [
      { id: 'payees-1', say: 'To send money to someone new, Aarav first adds them as a payee.', tag: 'Add a payee' },
      { id: 'payees-2', say: 'New payees are protected. Unless he has just confirmed with his authenticator code, a new payee only works after a one hour cooling off period. And for its first day, no more than fifty thousand rupees can go to it. So even a thief could not empty the account in one go.', tag: 'Cooling-off · ₹50,000 first-day cap' },
    ],
  },
  {
    id: 'transfer', kind: 'screen', persona: 'aarav',
    beats: [
      { id: 'transfer-1', say: 'Now the transfer. From his savings, to Ananya, two thousand rupees, with a note.', tag: 'Send money' },
      { id: 'transfer-2', say: 'BankSphere always shows a clear review, before anything moves.', tag: 'Review first' },
      { id: 'transfer-3', say: 'He confirms, and the money is sent. And here is the receipt.', tag: 'Money sent' },
      { id: 'transfer-4', say: 'Big transfers, one lakh rupees and above, need a fresh code from his authenticator app. A stolen session alone can never move serious money.', tag: '₹1 lakh+ needs a fresh code' },
    ],
  },
  {
    id: 'cashcode', kind: 'screen', persona: 'aarav',
    beats: [
      { id: 'cashcode-1', say: 'Need cash? Aarav creates a one time withdrawal code, for the exact amount.', tag: 'Cash withdrawal code' },
      { id: 'cashcode-2', say: 'The code has eight digits. It works once, only for that amount, and expires in fifteen minutes.', tag: 'One use · exact amount · 15 minutes' },
    ],
  },
  {
    id: 'withdraw', kind: 'screen', persona: 'priya',
    beats: [
      { id: 'withdraw-1', say: 'At the counter, Priya enters the code. The teller cannot take a rupee more than Aarav approved.', tag: 'Code checked at the counter' },
      { id: 'withdraw-2', say: 'And the cash is paid out.', tag: 'Withdrawal completed' },
    ],
  },

  // ------------------------------------------------------------------ 5. sphere
  { id: 'ch5', kind: 'title', number: 5, title: 'Meet Sphere', subtitle: 'An assistant that knows its limits' },
  {
    id: 'sphere', kind: 'screen', persona: 'aarav',
    beats: [
      { id: 'sphere-1', say: 'Every customer has Sphere, a built in assistant. Aarav simply asks, in his own words.', tag: 'Ask Sphere' },
      { id: 'sphere-2', say: 'Sphere answers from his real accounts, in seconds.', tag: 'Answers from your data' },
      { id: 'sphere-3', say: 'Now he asks it to send money.', tag: '“Send 5000 to Kabir”' },
      { id: 'sphere-4', say: 'Sphere can read, explain and help. But it can never move money on its own. Not even if someone tries to trick it.', tag: 'Never moves money' },
    ],
  },

  // ------------------------------------------------------------------ 6. security you can see
  { id: 'ch6', kind: 'title', number: 6, title: 'Security you can see', subtitle: 'Two-factor, devices, recovery' },
  {
    id: 'twofactor', kind: 'screen', persona: 'ananya',
    beats: [
      { id: 'twofactor-1', say: 'Ananya turns on two factor authentication. She confirms her password, and scans the code with any authenticator app.', tag: 'Two-factor authentication' },
      { id: 'twofactor-2', say: 'She types the six digit code it shows. From now on, a password alone is not enough to get in.', tag: 'Password + code' },
    ],
  },
  {
    id: 'sessions', kind: 'screen', persona: 'ananya',
    beats: [
      { id: 'sessions-1', say: 'She can see every device signed in to her account, with this one clearly marked.', tag: 'Your devices' },
      { id: 'sessions-2', say: 'Lost a phone? One tap signs out every other device. Instantly.', tag: 'Sign out everywhere else' },
    ],
  },
  {
    id: 'forgot', kind: 'screen', persona: 'ananya',
    beats: [
      { id: 'forgot-1', say: 'And if she ever forgets her password, that is fine too.', tag: 'Forgot password' },
      { id: 'forgot-2', say: 'She enters her email, and a reset link arrives in her inbox.', tag: 'Reset link by email' },
      { id: 'forgot-3', say: 'The link works once, and expires in thirty minutes.', tag: 'One use · 30 minutes' },
      { id: 'forgot-4', say: 'She chooses a new password, and every other session is signed out on the spot. If anyone knew her old password, they are locked out now.', tag: 'Everyone else signed out' },
    ],
  },

  // ------------------------------------------------------------------ 7. behind the counter
  { id: 'ch7', kind: 'title', number: 7, title: 'Behind the counter', subtitle: 'Two people for anything big' },
  {
    id: 'bigdeposit', kind: 'screen', persona: 'priya',
    beats: [
      { id: 'bigdeposit-1', say: 'Some things need two people. When Priya takes a deposit over two lakh rupees, it does not go through on her word alone.', tag: 'Over ₹2 lakh' },
      { id: 'bigdeposit-2', say: 'It waits for a supervisor.', tag: 'Sent for approval' },
    ],
  },
  {
    id: 'approve', kind: 'screen', persona: 'meera',
    beats: [
      { id: 'approve-1', say: 'Meera reviews it, and approves. Maker, and checker. Never the same person.', tag: 'Maker–checker' },
    ],
  },
  {
    id: 'fraud', kind: 'screen', persona: 'vikram',
    beats: [
      { id: 'fraud-1', say: 'Large movements are also flagged automatically. Vikram, a fraud analyst, sees the alert within seconds.', tag: 'Vikram · Fraud analyst' },
      { id: 'fraud-2', say: 'He opens it, sees the whole picture, and starts a review. Closing a high risk alert takes two analysts. One proposes, and a second one confirms.', tag: 'Four-eyes review' },
    ],
  },
  {
    id: 'closeout', kind: 'screen', persona: 'priya',
    beats: [
      { id: 'closeout-1', say: 'At the end of the day, Priya counts her drawer and declares the total. Again, her screen does not tell her what it should be.', tag: 'Blind close-out' },
    ],
  },
  {
    id: 'signoff', kind: 'screen', persona: 'meera',
    beats: [
      { id: 'signoff-1', say: 'Meera counts it again, on her own. Only when both counts match is the day signed off.', tag: 'Independent recount' },
      { id: 'signoff-2', say: 'And if even five rupees go missing, it is recorded. Never hidden.', tag: 'Reconciled' },
    ],
  },

  // ------------------------------------------------------------------ 8. running the bank
  { id: 'ch8', kind: 'title', number: 8, title: 'Running the bank', subtitle: 'The back office' },
  {
    id: 'overview', kind: 'screen', persona: 'meera',
    beats: [
      { id: 'overview-1', say: 'Meera starts her day on the overview. Everything that needs her attention, in one place.', tag: 'Overview' },
    ],
  },
  {
    id: 'staffreq', kind: 'screen', persona: 'meera',
    beats: [
      { id: 'staffreq-1', say: 'Adding a member of staff takes two administrators. Meera requests a new teller,', tag: 'Request new staff' },
    ],
  },
  {
    id: 'staffok', kind: 'screen', persona: 'rohan',
    beats: [
      { id: 'staffok-1', say: 'and Rohan, a second administrator, has to approve it. No single person can quietly give someone the keys to the bank.', tag: 'Rohan · Second approval' },
      { id: 'staffok-2', say: 'The new teller sets their own password from an email, and must turn on two factor authentication before they can see anything at all.', tag: 'Invite → password → 2FA' },
    ],
  },
  {
    id: 'backoffice', kind: 'screen', persona: 'meera',
    beats: [
      { id: 'backoffice-1', say: 'The staff directory shows everyone, their role, and their status.', tag: 'Staff directory' },
      { id: 'backoffice-2', say: 'The payments console shows every online payment, with its full history. Refunds are for administrators only, and need a fresh authenticator code.', tag: 'Payments console' },
      { id: 'backoffice-3', say: 'And the security centre shows sign in activity across the bank, automatic bans, and blocked networks.', tag: 'Security centre' },
    ],
  },

  // ------------------------------------------------------------------ 9. anywhere
  { id: 'ch9', kind: 'title', number: 9, title: 'Anywhere', subtitle: 'Phone, desktop, day or night' },
  {
    id: 'mobile', kind: 'screen', persona: 'aarav-mobile',
    beats: [
      { id: 'mobile-1', say: 'BankSphere works just as well on a phone,', tag: 'On your phone' },
      { id: 'mobile-2', say: 'and in dark mode, for late nights.', tag: 'Dark mode' },
    ],
  },

  // ------------------------------------------------------------------ 10. under the hood
  { id: 'ch10', kind: 'title', number: 10, title: 'Under the hood', subtitle: 'For the engineers in the room' },
  {
    id: 'dev', kind: 'motion',
    beats: [
      { id: 'dev-1', say: 'Now, for the engineers in the room. Here is why BankSphere is built differently.' },
      { id: 'dev-2', say: 'It is ten independent services. Identity, customers, accounts, the ledger, payments, the assistant, live updates, notifications and fraud, with a hardened gateway in front of them all.' },
      { id: 'dev-3', say: 'Money lives in a double entry ledger. Every rupee that leaves one account enters another, and the books are reconciled continuously. A balance is never just a number someone can edit.' },
      { id: 'dev-4', say: 'Every money request carries an idempotency key. A retry, a double tap, or a flaky network can never move money twice. We fired ten identical transfers at the same instant. Exactly one went through.' },
      { id: 'dev-5', say: 'Services talk through Kafka, with a transactional outbox. We switched Kafka off in the middle of banking. Transfers kept working, and every delayed email arrived once it came back.' },
      { id: 'dev-6', say: 'Security is layered. Two factor and step up codes, four eyes approvals, blind counts, payee cooling off, rate limits and automatic bans at the edge, and an audit trail that is hash chained, so tampering shows.' },
      { id: 'dev-7', say: 'And it is tested the way a bank should be. More than two thousand automated checks. Unit tests, end to end journeys, forty seven attack scenarios, and an outage drill. Every single one, passing.' },
      { id: 'dev-8', say: 'It runs on one server with Docker, or on Kubernetes with autoscaling, disruption budgets and network policies. Metrics, dashboards, alerts and tracing come built in.' },
      { id: 'dev-9', say: 'Most banking demos stop at a pretty screen. BankSphere goes all the way down. A real ledger, real controls, and real proof.' },
    ],
  },

  // ------------------------------------------------------------------ close
  {
    id: 'close', kind: 'motion',
    beats: [
      { id: 'close-1', say: 'BankSphere. Simple on the surface. Serious underneath.' },
      { id: 'close-2', say: 'Banking, without the worry.' },
    ],
  },
];

export const beatsOf = (sceneId) => scenes.find((s) => s.id === sceneId)?.beats ?? [];
export const allBeats = () => scenes.flatMap((s) => s.beats ?? []);
