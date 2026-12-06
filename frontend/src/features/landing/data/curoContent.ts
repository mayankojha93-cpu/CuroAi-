export interface ProductSpec {
  id: string;
  num: string;
  letter: string;
  shortLabel: string;
  title: string;
  tagline: string;
  bullets: string[];
  mockType: 'voice' | 'flow' | 'dealer' | 'vision' | 'guide' | 'propensity' | 'openstack';
}

export interface ProofItem {
  id: string;
  product: string;
  metric: string;
  statement: string;
  targetId: string;
}

export const CLIENT_LOGOS = [
  { name: 'SBI', category: 'BFSI', slug: 'sbi' },
  { name: 'ICICI Bank', category: 'BFSI', slug: 'icici-bank' },
  { name: 'Tata Capital', category: 'BFSI', slug: 'tata-capital' },
  { name: 'HSBC', category: 'BFSI', slug: 'hsbc' },
  { name: 'Bajaj Capital', category: 'BFSI', slug: 'bajaj-capital' },
  { name: 'Airtel', category: 'Enterprise', slug: 'airtel' },
  { name: 'Schindler', category: 'Enterprise', slug: 'schindler' },
  { name: 'Asian Paints', category: 'Enterprise', slug: 'asian-paints' },
  { name: 'Emami', category: 'Enterprise', slug: 'emami' },
  { name: 'IIM Ahmedabad', category: 'Enterprise', slug: 'iim-ahmedabad' },
  { name: 'IIT Roorkee', category: 'Enterprise', slug: 'iit-roorkee' },
  { name: 'Hero', category: 'Enterprise', slug: 'hero' },
  { name: 'Tata Realty', category: 'Enterprise', slug: 'tata-realty' },
  { name: 'Amity', category: 'Enterprise', slug: 'amity' },
  { name: 'Tecno', category: 'Enterprise', slug: 'tecno' },
];

export const HERO_STATS = [
  { label: '650K CALLS IN 4 WEEKS', target: 650, suffix: 'K', tail: ' CALLS IN 4 WEEKS' },
  { label: '<3 MIN FOR 17 DOCS', prefix: '<', target: 3, suffix: ' MIN', tail: ' FOR 17 DOCS' },
  { label: 'WEEKS TO GO LIVE', staticText: 'WEEKS TO GO LIVE' },
  { label: '7 PRODUCTS', target: 7, suffix: '', tail: ' PRODUCTS' },
];

export const PROOF_CARDS: ProofItem[] = [
  {
    id: 'proof-voice',
    product: 'Curo Voice',
    metric: '650K calls',
    statement: '650K calls in 4 weeks, in Hindi, Gujarati and Marathi — never tired, never annoyed.',
    targetId: 'product-voice',
  },
  {
    id: 'proof-vision-speed',
    product: 'Curo Vision',
    metric: '<3 min',
    statement: '17 mixed documents sorted, extracted and checked in under 3 minutes.',
    targetId: 'product-vision',
  },
  {
    id: 'proof-vision-tat',
    product: 'Curo Vision',
    metric: 'Hours → Minutes',
    statement: 'Hours to minutes onboarding turnaround. Analysts review only exceptions.',
    targetId: 'product-vision',
  },
  {
    id: 'proof-flow',
    product: 'Curo Flow',
    metric: 'Rules in code',
    statement: 'The voice agent never decides eligibility or approves anything. Rules sit in code, and disputes go to a person.',
    targetId: 'product-flow',
  },
  {
    id: 'proof-connect',
    product: 'Built to connect',
    metric: 'Weeks to live',
    statement: 'Works with your ERP, CRM, WhatsApp and telephony. First workflow live in weeks, not months.',
    targetId: 'product-dealer',
  },
];

export const PRODUCTS: ProductSpec[] = [
  {
    id: 'voice',
    num: '01',
    letter: 'V',
    shortLabel: 'VOICE',
    title: 'Curo Voice & Chat.',
    tagline: 'Voice AI that calls in every regional language.',
    bullets: [
      "Automated conversations over calls and WhatsApp in the customer's own language",
      'Collections, sales, logistics and support',
      '650K calls in 4 weeks — never tired, never annoyed',
    ],
    mockType: 'voice',
  },
  {
    id: 'flow',
    num: '02',
    letter: 'F',
    shortLabel: 'FLOW',
    title: 'Curo Flow.',
    tagline: 'Your ERP data, turned into a live workflow.',
    bullets: [
      'Rules first: contact window, opt-out and number checks run as fixed rules in code',
      "Call with context: the voice agent calls with the balance from your ERP, in the dealer's language",
      'Outcome decides: promises logged, disputes go to a person, no-answer retried automatically',
    ],
    mockType: 'flow',
  },
  {
    id: 'dealer',
    num: '03',
    letter: 'D',
    shortLabel: 'DEALER',
    title: 'Curo Dealer.',
    tagline: 'Credit control for every dealer, in one view.',
    bullets: [
      'Limits from policy: set per dealer from GST and verification data, run through your own rules',
      'Live exposure: utilisation, overdue and ageing in one view — freeze or unfreeze in one click',
      'Closed loop: overdue dealers feed straight into Curo Voice for automated follow-up',
    ],
    mockType: 'dealer',
  },
  {
    id: 'vision',
    num: '04',
    letter: 'V',
    shortLabel: 'VISION',
    title: 'Curo Vision.',
    tagline: 'Reads like a scanner. Thinks like an analyst.',
    bullets: [
      'One bundle in: 17 mixed documents uploaded together (invoices, IDs, goods receipts, loan docs)',
      'Extracted and checked: values matched against your rules and across documents',
      'Exceptions only: analysts review just what needs attention (under 3 minutes)',
    ],
    mockType: 'vision',
  },
  {
    id: 'guide',
    num: '05',
    letter: 'G',
    shortLabel: 'GUIDE',
    title: 'Curo Guide.',
    tagline: 'An expert that never logs off.',
    bullets: [
      'Grounded in your knowledge: answers from the material your teams already trust',
      'Available when people ask: supports client onboarding and navigation beyond office hours',
      'Lives where customers are: embedded in your onboarding or product page, by voice and text',
    ],
    mockType: 'guide',
  },
  {
    id: 'propensity',
    num: '06',
    letter: 'P',
    shortLabel: 'PROPENSITY',
    title: 'Curo Propensity.',
    tagline: 'Convert more of the leads you already have.',
    bullets: [
      'Your data in, every lead and customer ranked by likelihood to convert',
      'Prioritised: highest-intent customers go to the front of the queue',
      'Top-ranked leads go straight to Curo Voice, WhatsApp or your sales team',
    ],
    mockType: 'propensity',
  },
  {
    id: 'openstack',
    num: '07',
    letter: 'O',
    shortLabel: 'OPEN STACK',
    title: 'Curo Open Stack.',
    tagline: 'Open-source AI, built on your terms.',
    bullets: [
      'Assess, choose, deploy, tune — select the right model for your task, language and cost target',
      'No lock-in: swap models as better open ones arrive',
      'Your environment: deployed in your own cloud or on-premise, connected to your systems',
    ],
    mockType: 'openstack',
  },
];

export const HOW_WE_WORK = [
  {
    num: '01',
    letter: 'D',
    title: 'Discover',
    desc: 'Pick one workflow with a clear cost or cash impact. Map the data, rules and owners.',
  },
  {
    num: '02',
    letter: 'D',
    title: 'Deploy',
    desc: 'Connect your systems, configure rules and scripts, and go live with a limited group.',
  },
  {
    num: '03',
    letter: 'O',
    title: 'Optimize',
    desc: 'Review outcomes weekly, tune scripts and rules, then scale to more teams.',
  },
];

export const DEPARTMENTS = [
  { name: 'Finance', action: 'Reconcile' },
  { name: 'HR', action: 'Onboard' },
  { name: 'Operations', action: 'Automate' },
  { name: 'Sales', action: 'Qualify' },
  { name: 'Legal', action: 'Review' },
  { name: 'Support', action: 'Resolve' },
];

export const AUDIT_CHIPS = [
  'dealer credit lives in spreadsheets',
  'my leads go cold',
  'customers ask the same questions at 2am',
  'our ERP data never reaches the field',
  "we're locked into one AI vendor",
  'our pilot never went live',
];

export const AUDIT_PLACEHOLDERS = [
  "my collections calls don't scale",
  '17 documents take hours to verify',
  'my leads go cold',
  'dealer credit lives in spreadsheets',
  'our ERP data never reaches the field',
];

export function matchCuroProduct(query: string): { product: string; reason: string; targetId: string } {
  const q = query.toLowerCase();
  if (q.includes('doc') || q.includes('invoice') || q.includes('kyc') || q.includes('grn') || q.includes('verify')) {
    return {
      product: 'Curo Vision',
      reason: 'Sorts, extracts, and cross-checks 17 mixed documents against your rules in under 3 minutes—routing only exceptions to analysts.',
      targetId: 'product-vision',
    };
  }
  if (q.includes('credit') || q.includes('dealer') || q.includes('spreadsheet') || q.includes('overdue') || q.includes('freeze')) {
    return {
      product: 'Curo Dealer',
      reason: 'Sets dealer credit limits from GST & KYC policy, tracks live exposure, enables one-click freeze, and feeds overdue dealers into Curo Voice.',
      targetId: 'product-dealer',
    };
  }
  if (q.includes('erp') || q.includes('workflow') || q.includes('rule') || q.includes('po') || q.includes('field')) {
    return {
      product: 'Curo Flow',
      reason: 'Connects directly to your ERP, enforces contact & policy rules in code, and runs follow-up chains with human escalation for disputes.',
      targetId: 'product-flow',
    };
  }
  if (q.includes('lead') || q.includes('cold') || q.includes('sales') || q.includes('funnel') || q.includes('rank')) {
    return {
      product: 'Curo Propensity',
      reason: 'Scores every lead from enquiries and CRM history so top-intent prospects go straight to Curo Voice, WhatsApp, or your sales team.',
      targetId: 'product-propensity',
    };
  }
  if (q.includes('2am') || q.includes('question') || q.includes('onboard') || q.includes('avatar') || q.includes('support')) {
    return {
      product: 'Curo Guide',
      reason: 'Embeds a 24/7 voice & text AI expert grounded in your own knowledge base right inside your onboarding or product page.',
      targetId: 'product-guide',
    };
  }
  if (q.includes('vendor') || q.includes('lock') || q.includes('open') || q.includes('on-prem') || q.includes('vpc')) {
    return {
      product: 'Curo Open Stack',
      reason: 'Deploys open-source models inside your own cloud or on-premise environment with zero vendor lock-in.',
      targetId: 'product-openstack',
    };
  }
  return {
    product: 'Curo Voice & Chat',
    reason: 'Automates outbound & inbound calls and WhatsApp in Hindi, English & regional languages—proven at 650K calls in 4 weeks.',
    targetId: 'product-voice',
  };
}
