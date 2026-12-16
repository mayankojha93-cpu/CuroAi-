import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { providerAlertService } from './providerAlertService.js';

export interface ExotelWssCallParams {
  callId: string;
  phone: string;
  callerId?: string;
  streamUrl?: string;
  ringTimeoutSeconds?: number;
}

export interface ExotelCallResult {
  sid: string;
  status: string;
  streamSid?: string;
}

/**
 * Initiates an outbound voice AI call via Exotel's Connect API using bidirectional WSS streaming.
 * Exotel dials the target phone number, and upon answer, immediately opens a bidirectional
 * WebSocket stream to our Exotel WSS Audio Bridge.
 */
const EXOTEL_POST_MIN_INTERVAL_MS = 3500;
const EXOTEL_429_MAX_RETRIES = 4;
let exotelPostQueue: Promise<void> = Promise.resolve();
let lastExotelPostAt = 0;
let exotelRateLimitUntil = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runPacedExotelPost<T>(fn: () => Promise<T>): Promise<T> {
  const previous = exotelPostQueue;
  let release!: () => void;
  exotelPostQueue = new Promise<void>((resolve) => {
    release = resolve;
  });

  await previous;
  try {
    const now = Date.now();
    const waitForRateLimit = Math.max(0, exotelRateLimitUntil - now);
    const waitForPace = Math.max(0, EXOTEL_POST_MIN_INTERVAL_MS - (now - lastExotelPostAt));
    const waitMs = Math.max(waitForRateLimit, waitForPace);
    if (waitMs > 0) {
      await sleep(waitMs);
    }
    lastExotelPostAt = Date.now();
    return await fn();
  } finally {
    release();
  }
}

export async function initiateExotelWssCall(params: ExotelWssCallParams): Promise<ExotelCallResult> {
  const accountSid = env.EXOTEL_ACCOUNT_SID || env.EXOTEL_SID || 'curoai1m';
  const apiKey = env.EXOTEL_API_KEY || '';
  const apiToken = env.EXOTEL_API_TOKEN || env.EXOTEL_TOKEN || '';
  const subdomain = env.EXOTEL_SUBDOMAIN || 'api.in.exotel.com';

  if (!apiKey || !apiToken) {
    throw new Error('Missing EXOTEL_API_KEY or EXOTEL_API_TOKEN in environment config');
  }

  // Format recipient phone number for Indian carriers (must start with 0 or +91)
  let rawPhone = params.phone.replace(/[^0-9+]/g, '');
  let dialable = rawPhone;
  if (dialable.startsWith('+91') && dialable.length === 13) {
    dialable = `0${dialable.slice(3)}`;
  } else if (!dialable.startsWith('0') && !dialable.startsWith('+')) {
    dialable = `0${dialable}`;
  }

  // Caller ID ExoPhone
  let callerId = params.callerId || env.SIP_CALLER_ID || env.EXOTEL_CALLER_ID || '07948514615';
  if (callerId.startsWith('+91') && callerId.length === 13) {
    callerId = `0${callerId.slice(3)}`;
  }

  // Determine WebSocket Stream URL
  let streamBase = env.EXOTEL_STREAM_URL || '';
  if (!streamBase) {
    if (env.PUBLIC_WEBHOOK_URL) {
      streamBase = env.PUBLIC_WEBHOOK_URL.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:');
    } else if (env.NODE_ENV === 'production') {
      // A stale hard-coded tunnel meant Exotel answered the callee and then could not reach the agent.
      throw new Error('EXOTEL_STREAM_URL or PUBLIC_WEBHOOK_URL must be set in production');
    } else {
      logger.warn('No EXOTEL_STREAM_URL / PUBLIC_WEBHOOK_URL set; falling back to the dev tunnel URL');
      streamBase = 'wss://zoo-gig-voluntary-marina.trycloudflare.com';
    }
  }
  // Trim trailing slash
  streamBase = streamBase.replace(/\/+$/, '');

  const streamUrl =
    params.streamUrl ||
    `${streamBase}/api/exotel/media-stream/${encodeURIComponent(params.callId)}?callId=${encodeURIComponent(params.callId)}&phone=${encodeURIComponent(dialable)}&sample-rate=16000`;

  const httpBase = streamBase.replace(/^ws:/, 'http:').replace(/^wss:/, 'https:');
  const callbackUrl = `${httpBase}/api/exotel/recording-callback`;

  const parsedRingTimeout = Number(params.ringTimeoutSeconds ?? env.EXOTEL_RING_TIMEOUT_SECONDS ?? 30);
  const ringTimeoutSeconds = Number.isFinite(parsedRingTimeout) && parsedRingTimeout > 0
    ? Math.round(parsedRingTimeout)
    : 30;

  logger.info(
    { callId: params.callId, dialable, callerId, streamUrl, ringTimeoutSeconds },
    `📞 [EXOTEL-WSS] Initiating outbound voice stream call to ${dialable}`
  );

  const authHeader = `Basic ${Buffer.from(`${apiKey}:${apiToken}`).toString('base64')}`;
  const apiUrl = `https://${subdomain}/v1/Accounts/${accountSid}/Calls/connect.json`;

  const formData = new URLSearchParams({
    From: dialable,
    CallerId: callerId,
    StreamUrl: streamUrl,
    StreamType: 'bidirectional',
    CallType: 'trans',
    TimeOut: String(ringTimeoutSeconds),
    Record: 'true',
    CustomField: params.callId,
  });

  let response!: Response;
  let resText = '';
  let json: any = {};

  for (let attempt = 0; attempt <= EXOTEL_429_MAX_RETRIES; attempt++) {
    response = await runPacedExotelPost(() =>
      fetch(apiUrl, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: formData.toString(),
      })
    );

    resText = await response.text();
    try {
      json = JSON.parse(resText);
    } catch {
      throw new Error(`Exotel API returned non-JSON HTTP ${response.status}: ${resText.slice(0, 300)}`);
    }

    const errorMsg = json?.RestException?.Message || json?.message || `HTTP ${response.status}`;
    const isRateLimited = response.status === 429 || /too many post requests/i.test(String(errorMsg));

    if (response.ok) {
      break;
    }

    if (isRateLimited && attempt < EXOTEL_429_MAX_RETRIES) {
      const backoffMs = 5000 * (attempt + 1);
      exotelRateLimitUntil = Math.max(exotelRateLimitUntil, Date.now() + backoffMs);
      logger.warn(
        { callId: params.callId, attempt: attempt + 1, backoffMs, errorMsg },
        'Exotel rate-limited POST request; pausing global POST queue and retrying'
      );
      await sleep(backoffMs);
      continue;
    }

    logger.error({ callId: params.callId, errorMsg, json }, 'Exotel WSS call initiation rejected');
    const isPerNumberRejection = /isd|dnd|ndnc|trai|invalid.*number|unallocated|blacklisted|blocked/i.test(String(errorMsg));
    if (
      !isPerNumberRejection &&
      (
        response.status === 401 ||
        response.status === 402 ||
        response.status === 403 ||
        /insufficient|balance|credit|unauthorized|invalid.*sid/i.test(String(errorMsg))
      )
    ) {
      void providerAlertService.reportAlert({
        provider: 'exotel',
        severity: 'critical',
        code: `HTTP_${response.status}`,
        message: `Exotel API error: ${errorMsg}`,
        autoPause: true,
      });
    }
    throw new Error(`Exotel error: ${errorMsg}`);
  }

  const callData = json.Call || {};
  const sid = callData.Sid || callData.sid;
  const status = callData.Status || callData.status || 'in-progress';
  const streamUri = callData.SubResourceUris?.Stream || '';
  const streamSidMatch = streamUri.match(/Stream\/([^.]+)/);
  const streamSid = streamSidMatch ? streamSidMatch[1] : undefined;

  logger.info(
    { callId: params.callId, exotelCallSid: sid, status, streamSid },
    `🎉 [EXOTEL-WSS] Call placed successfully | Carrier SID: ${sid}`
  );

  return {
    sid,
    status,
    streamSid,
  };
}

/**
 * Fetches call details and audio recording from Exotel REST API.
 */
export async function fetchExotelCallDetails(
  exotelCallSid: string
): Promise<{ recordingUrl?: string; duration?: number; status?: string }> {
  const accountSid = env.EXOTEL_ACCOUNT_SID || env.EXOTEL_SID || 'curoai1m';
  const apiKey = env.EXOTEL_API_KEY || '';
  const apiToken = env.EXOTEL_API_TOKEN || env.EXOTEL_TOKEN || '';
  const subdomain = env.EXOTEL_SUBDOMAIN || 'api.in.exotel.com';

  if (!apiKey || !apiToken || !exotelCallSid) return {};

  const authHeader = `Basic ${Buffer.from(`${apiKey}:${apiToken}`).toString('base64')}`;
  const apiUrl = `https://${subdomain}/v1/Accounts/${accountSid}/Calls/${exotelCallSid}.json`;

  try {
    const res = await fetch(apiUrl, {
      method: 'GET',
      headers: { Authorization: authHeader },
    });
    if (!res.ok) return {};
    const data = (await res.json()) as any;
    const call = data?.Call || {};
    return {
      recordingUrl: call.RecordingUrl || undefined,
      duration: call.Duration ? Number(call.Duration) : undefined,
      status: call.Status || undefined,
    };
  } catch (e: any) {
    logger.debug({ exotelCallSid, err: e?.message }, 'Failed to fetch Exotel call details');
    return {};
  }
}
