/**
 * Real Estate (My Estate Finder / Priya) Canonical Dispositions.
 * Mirrors the canonical disposition system in backend/src/utils/dispositions.ts (Airtel).
 */

export const REAL_ESTATE_CANONICAL_DISPOSITIONS = [
  'Hot Intent Confirmed',
  'Callback Requested',
  'Engaged Intent Unclear',
  'WhatsApp Info Requested',
  'Not Interested',
  'Do Not Call',
  'Wrong Number',
  'Not Connected (No Answer)',
  'Abruptly Disconnected Call',
  'Voicemail or IVR Detected',
] as const;

export type RealEstateCanonicalDisposition = typeof REAL_ESTATE_CANONICAL_DISPOSITIONS[number];

/**
 * Terminal dispositions - Lead qualification completed, customer refused, or invalid contact.
 * Lead is closed, no automatic redialing needed.
 */
export const TERMINAL_RE_DISPOSITIONS: RealEstateCanonicalDisposition[] = [
  'Hot Intent Confirmed',
  'Not Interested',
  'Do Not Call',
  'Wrong Number',
];

/**
 * Retriable / Actionable dispositions - Follow-up needed.
 */
export const ACTIONABLE_RE_DISPOSITIONS: RealEstateCanonicalDisposition[] = [
  'Callback Requested',
  'Engaged Intent Unclear',
  'WhatsApp Info Requested',
  'Not Connected (No Answer)',
  'Abruptly Disconnected Call',
  'Voicemail or IVR Detected',
];

/**
 * Only these dispositions are eligible for automatic redialing/retry in EstateFinder.
 */
export const RETRIABLE_RE_DISPOSITIONS: RealEstateCanonicalDisposition[] = [
  'Not Connected (No Answer)',
  'Abruptly Disconnected Call',
  'Voicemail or IVR Detected',
];

/**
 * Checks whether a given real estate disposition is terminal
 */
export function isTerminalRealEstateDisposition(disposition?: string | null): boolean {
  if (!disposition) return false;
  const canonical = matchRealEstateDisposition(disposition);
  return TERMINAL_RE_DISPOSITIONS.includes(canonical);
}

/**
 * Checks whether a given real estate disposition is eligible for automatic retry
 */
export function isRetriableRealEstateDisposition(disposition?: string | null): boolean {
  if (!disposition) return false;
  const canonical = matchRealEstateDisposition(disposition);
  return RETRIABLE_RE_DISPOSITIONS.includes(canonical);
}

/**
 * Maps raw agent outcome text, disposition, or call status to one of the canonical Real Estate dispositions.
 */
export function matchRealEstateDisposition(
  rawInput?: string | null,
  durationSeconds?: number | null,
  callStatus?: string | null,
  isInterested?: boolean | null,
  agentSummary?: string | null
): RealEstateCanonicalDisposition {
  const text = (rawInput || '').trim();
  const upper = text.toUpperCase().replace(/[-_]/g, ' ');
  const statusUpper = (callStatus || '').toUpperCase().replace(/[-_]/g, ' ');
  const summaryUpper = (agentSummary || '').toUpperCase().replace(/[-_]/g, ' ');
  const duration = Number(durationSeconds) || 0;

  if (upper.includes('PENDING') || (!text && !callStatus)) {
    return 'Pending Outreach' as any;
  }

  // 0. Voicemail / IVR / carrier announcement / hold timeout (no human on the line)
  // Check this BEFORE checking duration or exact matches to prevent IVR calls with duration from becoming Abruptly Disconnected Call
  if (
    upper.includes('VOICEMAIL') ||
    upper.includes('VOICE MAIL') ||
    /\bIVR\b/.test(upper) ||
    upper.includes('ANSWERING MACHINE') ||
    upper.includes('CARRIER ANNOUNCEMENT') ||
    upper.includes('CARRIER MESSAGE') ||
    upper.includes('AUTOMATED MESSAGE') ||
    upper.includes('RECORD YOUR MESSAGE') ||
    upper.includes('AT THE TONE') ||
    upper.includes('AFTER THE BEEP') ||
    upper.includes('AFTER THE TONE') ||
    upper.includes('FINISHED RECORDING') ||
    upper.includes('WAITING FOR HUMAN') ||
    summaryUpper.includes('WAITING FOR HUMAN') ||
    summaryUpper.includes('VOICEMAIL') ||
    /\bIVR\b/.test(summaryUpper) ||
    summaryUpper.includes('CARRIER ANNOUNCEMENT') ||
    summaryUpper.includes('RECORD YOUR MESSAGE') ||
    summaryUpper.includes('AT THE TONE') ||
    summaryUpper.includes('AFTER THE BEEP') ||
    summaryUpper.includes('AFTER THE TONE') ||
    summaryUpper.includes('FINISHED RECORDING') ||
    (upper.includes('HOLD') && (upper.includes('CALLEE') || upper.includes('SUBSCRIBER') || upper.includes('TIMED OUT'))) ||
    (summaryUpper.includes('HOLD') && (summaryUpper.includes('CALLEE') || summaryUpper.includes('SUBSCRIBER') || summaryUpper.includes('TIMED OUT')))
  ) {
    return 'Voicemail or IVR Detected';
  }

  // If call connected and lasted > 0 seconds, it is not "No Answer" even if caller hung up silently
  if (duration > 0 && (upper === 'NOT CONNECTED (NO ANSWER)' || upper.includes('NO ANSWER') || upper.includes('NOT CONNECTED'))) {
    return 'Abruptly Disconnected Call';
  }

  // If call duration is 0 and status indicates failed, busy, cancelled, or no-answer, it cannot be a connected disposition
  if (
    duration === 0 && (
      statusUpper === 'NO ANSWER' ||
      statusUpper === 'NO_ANSWER' ||
      statusUpper === 'BUSY' ||
      statusUpper === 'FAILED' ||
      statusUpper === 'CANCELED' ||
      statusUpper === 'CANCELLED' ||
      statusUpper.includes('FAIL') ||
      statusUpper.includes('REJECT') ||
      upper.includes('LINE BUSY')
    )
  ) {
    return 'Not Connected (No Answer)';
  }

  // Exact canonical match check
  const exact = REAL_ESTATE_CANONICAL_DISPOSITIONS.find(
    (c) => c.toLowerCase() === text.toLowerCase() || c.toUpperCase() === upper
  );
  if (exact) return exact;

  // 1. Do Not Call (DNC) - Highest priority suppression check
  if (
    upper.includes('DO NOT CALL') ||
    upper.includes('DONT CALL') ||
    upper.includes('CALL MAT KARNA') ||
    upper.includes('MAT KARNA') ||
    upper.includes('NUMBER HATA') ||
    upper.includes('NUMBER DELETE') ||
    upper.includes('DNC') ||
    upper.includes('DND') ||
    upper.includes('STOP CALLING') ||
    upper.includes('REMOVE NUMBER') ||
    upper.includes('SUPPRESS')
  ) {
    return 'Do Not Call';
  }

  // 2. Wrong Number / Wrong Person / Invalid Number
  if (
    upper.includes('WRONG NUMBER') ||
    upper.includes('WRONG PERSON') ||
    upper.includes('NOT OWNER') ||
    upper.includes('INVALID NUMBER') ||
    upper.includes('NOT ME')
  ) {
    return 'Wrong Number';
  }

  // 3. WhatsApp Info Requested
  if (
    upper.includes('WHATSAPP') ||
    upper.includes('WA INFO') ||
    upper.includes('BROCHURE')
  ) {
    return 'WhatsApp Info Requested';
  }

  // 4. Not Interested (Must take precedence over partial mentions, but after DNC & Wrong Number)
  // An explicit 'Not Interested' disposition always wins; otherwise only mark Not Interested when caller did not confirm interest
  if (
    upper.includes('NOT INTERESTED') ||
    (isInterested !== true && (
      isInterested === false ||
      upper.includes('DECLINED') ||
      upper.includes('REFUSED') ||
      upper.includes('NAHI BECHNI') ||
      upper.includes('NO INTENT') ||
      upper.includes('ALREADY SOLD') ||
      upper.includes('ALREADY RENTED') ||
      summaryUpper.includes('NOT INTERESTED') ||
      summaryUpper.includes('REFUSED') ||
      summaryUpper.includes('ALREADY SOLD') ||
      summaryUpper.includes('ALREADY RENTED') ||
      summaryUpper.includes('NO PROPERTY') ||
      summaryUpper.includes("DON'T HAVE")
    ))
  ) {
    return 'Not Interested';
  }

  // 5. Engaged Intent Unclear (Engaged: asked price/valuation or gave details without stating sell/rent)
  if (
    upper.includes('ENGAGED') ||
    upper.includes('INTENT UNCLEAR') ||
    upper.includes('ADVISOR') ||
    upper.includes('HANDOFF') ||
    upper.includes('HUMAN') ||
    upper.includes('VALUATION') ||
    upper.includes('IMPATIENT') ||
    upper.includes('PRICING') ||
    upper.includes('PARTIAL') ||
    (
      !upper.includes('DISCONNECT') &&
      !upper.includes('ABRUPT') &&
      (
        summaryUpper.includes('ADVISOR') ||
        summaryUpper.includes('VALUATION') ||
        summaryUpper.includes('PRICING')
      )
    )
  ) {
    return 'Engaged Intent Unclear';
  }

  // 6. Callback Requested
  if (
    upper.includes('CALLBACK') ||
    upper.includes('CALL BACK') ||
    upper.includes('CALL LATER') ||
    upper.includes('CALL ME LATER') ||
    upper.includes('CALL AGAIN') ||
    upper.includes('BAAD MEIN') ||
    upper.includes('TOMORROW') ||
    upper.includes('BUSY') ||
    upper.includes('SCHEDULE')
  ) {
    return 'Callback Requested';
  }

  // 7. Abrupt Disconnect (Early hang-up with no interest or property details captured)
  if (
    upper.includes('DISCONNECT') ||
    upper.includes('ABRUPT') ||
    upper.includes('DROPPED') ||
    upper.includes('HANGUP') ||
    upper.includes('HUNG UP') ||
    upper.includes('CUT')
  ) {
    return 'Abruptly Disconnected Call';
  }

  // 8. Hot Intent Confirmed: owner said sell or rent in their own words (or Yes/No) / completed intake
  if (
    upper === 'HOT INTENT CONFIRMED' ||
    upper.includes('HOT INTENT') ||
    upper === 'QUALIFIED LEAD' ||
    upper === 'QUALIFIED' ||
    upper.includes('INTAKE COMPLETE') ||
    upper === 'ALL DETAILS CAPTURED' ||
    (!upper.includes('NOT INTERESTED') && upper.includes('INTERESTED'))
  ) {
    return 'Hot Intent Confirmed';
  }

  // 9. Technical: Not Connected / No Answer (only when call duration is 0s)
  if (
    duration === 0 && (
      statusUpper === 'NO ANSWER' ||
      statusUpper === 'NO_ANSWER' ||
      statusUpper === 'FAILED' ||
      upper.includes('NOT CONNECTED') ||
      upper.includes('NO ANSWER') ||
      upper.includes('TIMEOUT') ||
      statusUpper.includes('FAIL') ||
      statusUpper.includes('REJECT')
    )
  ) {
    return 'Not Connected (No Answer)';
  }

  // Safe fallback based on call duration:
  // Calls that connect and disconnect without full qualification are Abruptly Disconnected
  if (duration >= 5) {
    return 'Abruptly Disconnected Call';
  }

  return 'Not Connected (No Answer)';
}
