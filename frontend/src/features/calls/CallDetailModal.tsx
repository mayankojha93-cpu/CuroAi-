import React, { useState, useEffect, useMemo } from 'react';
import { X, Phone, User, Bot, MessageSquare, Volume2, ShieldAlert, Download } from 'lucide-react';
import type { CallRecord } from '../../types';
import { fetchCallDetail } from '../../services/api.service';
import { cleanEnglishOnly, formatVoicePipelineLabel } from '../../utils/textUtils';
import { romanizeHindi } from '../../utils/transliteration';
import { getStoredAuthToken } from '../../context/AuthContext';

// <audio> and <a download> cannot send an Authorization header, so the (now login-protected)
// recording endpoint receives the JWT as a query parameter (internal /api/ URLs only).
const withAuthToken = (url: string, isDownload = false): string => {
  const isExternal = /^https?:\/\//i.test(url) && !url.includes('/api/calls/');
  if (isExternal) {
    return url;
  }
  const token = getStoredAuthToken();
  const sep = url.includes('?') ? '&' : '?';
  let res = token ? `${url}${sep}token=${encodeURIComponent(token)}` : url;
  if (isDownload) {
    res += `${res.includes('?') ? '&' : '?'}download=true`;
  }
  return res;
};

interface CallDetailModalProps {
  call: CallRecord | null;
  onClose: () => void;
}

interface TranscriptTurn {
  role?: string;
  speaker?: string;
  message?: string;
  text?: string;
  content?: string;
  timestamp?: number;
}

export const CallDetailModal: React.FC<CallDetailModalProps> = ({ call, onClose }) => {
  const [activeCall, setActiveCall] = useState<CallRecord | null>(call);
  const [audioActualDuration, setAudioActualDuration] = useState<number | null>(null);

  // Sync activeCall when prop changes and fetch full record from DB
  useEffect(() => {
    setActiveCall(call);
    setAudioActualDuration(null);
    if (call?.id) {
      fetchCallDetail(call.id)
        .then((freshCall) => {
          if (freshCall) {
            setActiveCall(freshCall);
          }
        })
        .catch(() => {
          // If fetch fails, keep current call prop
        });
    }
  }, [call]);

  const transcriptList: TranscriptTurn[] = useMemo(() => {
    if (!activeCall) return [];
    const t = (activeCall as any).transcript;
    if (!t) return [];
    if (Array.isArray(t)) return t;
    if (typeof t === 'string') {
      try {
        const parsed = JSON.parse(t);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  }, [activeCall]);

  // Log conversation transcript to browser console
  useEffect(() => {
    if (transcriptList.length > 0) {
      const callId = activeCall?.id || (activeCall as any)?.call_id || 'N/A';
      console.log(`%c======================================================`, 'color: #06b6d4; font-weight: bold;');
      console.log(`%c📞 [Conversation Transcript] (Call ID: ${callId})`, 'color: #06b6d4; font-weight: bold; font-size: 13px;');
      transcriptList.forEach((turn) => {
        const isAgent = turn.role === 'assistant' || turn.role === 'agent';
        console.log(
          `%c${isAgent ? '🤖 Priya' : '🗣️ Customer'}:%c ${turn.text}`,
          `color: ${isAgent ? '#0ea5e9' : '#10b981'}; font-weight: bold;`,
          'color: inherit;'
        );
      });
      console.log(`%c======================================================`, 'color: #06b6d4; font-weight: bold;');
    }
  }, [transcriptList, activeCall]);

  if (!call || !activeCall) return null;

  const rawStatus = (activeCall.status || '').toLowerCase();
  const rawDisp = ((activeCall as any).final_disposition || (activeCall as any).call_result || activeCall.call_status || '').toLowerCase();

  let canonicalStatus: 'COMPLETED' | 'FAILED' | 'NO_ANSWER' = 'COMPLETED';
  if (rawStatus === 'completed') {
    canonicalStatus = 'COMPLETED';
  } else if (
    rawStatus === 'no_answer' ||
    rawStatus === 'no answer' ||
    rawDisp.includes('no answer') ||
    rawDisp.includes('timeout') ||
    rawDisp.includes('ringing')
  ) {
    canonicalStatus = 'NO_ANSWER';
  } else if (rawStatus === 'failed' || rawDisp.includes('dropped') || rawDisp.includes('barrier') || rawDisp.includes('wrong number') || rawDisp.includes('not connected')) {
    canonicalStatus = 'FAILED';
  } else {
    canonicalStatus = 'COMPLETED';
  }

  const getStatusBadge = () => {
    if (canonicalStatus === 'COMPLETED') {
      return (
        <span style={{
          background: 'rgba(16, 185, 129, 0.15)',
          border: '1px solid rgba(16, 185, 129, 0.3)',
          color: '#34D399',
          padding: '4px 10px',
          borderRadius: 6,
          fontSize: '0.74rem',
          fontWeight: 700,
          letterSpacing: '0.04em',
        }}>
          COMPLETED
        </span>
      );
    }
    if (canonicalStatus === 'NO_ANSWER') {
      return (
        <span style={{
          background: 'rgba(245, 158, 11, 0.15)',
          border: '1px solid rgba(245, 158, 11, 0.3)',
          color: '#F59E0B',
          padding: '4px 10px',
          borderRadius: 6,
          fontSize: '0.74rem',
          fontWeight: 700,
          letterSpacing: '0.04em',
        }}>
          NO ANSWER
        </span>
      );
    }
    return (
      <span style={{
        background: 'rgba(244, 63, 94, 0.15)',
        border: '1px solid rgba(244, 63, 94, 0.3)',
        color: '#FB7185',
        padding: '4px 10px',
        borderRadius: 6,
        fontSize: '0.74rem',
        fontWeight: 700,
        letterSpacing: '0.04em',
      }}>
        FAILED
      </span>
    );
  };

  const phoneDisplay = activeCall.customer_phone || (activeCall as any).phone || '—';
  const campaignName = (activeCall as any).campaign_name || 'Campaign';

  const isRealEstate = Boolean(
    (activeCall as any).re_lead_id ||
    (activeCall as any).re_category ||
    (activeCall as any).re_project_or_society ||
    (activeCall.script || '').toLowerCase().includes('estate') ||
    (activeCall.script || '').toLowerCase().includes('sagar') ||
    (activeCall.company_name || '').toLowerCase().includes('estate') ||
    (activeCall as any).pipeline === 'real_estate' ||
    ((activeCall as any).voice_pipeline || '').toLowerCase().includes('aditya') ||
    ((activeCall as any).voice_pipeline || '').toLowerCase().includes('shubh')
  );

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.8)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 100,
        padding: 20,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 780,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          background: '#0B0F19',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          borderRadius: 16,
          overflow: 'hidden',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{
          padding: '20px 24px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'rgba(255, 255, 255, 0.02)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: 'rgba(56, 189, 248, 0.12)',
              border: '1px solid rgba(56, 189, 248, 0.25)',
              color: '#38BDF8',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <Phone size={20} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#FFFFFF', margin: 0 }}>
                  Call Audit & Transcript
                </h3>
                {getStatusBadge()}
              </div>
              <p style={{ fontSize: '0.8rem', color: '#94A3B8', marginTop: 3, marginBottom: 0 }}>
                {campaignName} • Call ID: {activeCall.id ? activeCall.id.slice(0, 8) : '—'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'rgba(255, 255, 255, 0.06)',
              color: '#94A3B8',
              border: 'none',
              width: 32,
              height: 32,
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(255, 255, 255, 0.12)';
              e.currentTarget.style.color = '#FFFFFF';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)';
              e.currentTarget.style.color = '#94A3B8';
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div style={{ padding: 24, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Key Outcome Highlights */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: 12,
          }}>
            <div style={{
              background: '#0F1524',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: 10,
              padding: '12px 14px',
            }}>
              <span style={{ fontSize: '0.72rem', color: '#64748B', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>
                Final Disposition
              </span>
              <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#FFFFFF', marginTop: 4 }}>
                {(activeCall as any).final_disposition || (activeCall as any).call_result || (activeCall as any).disposition || activeCall.call_status || '—'}
              </div>
            </div>

            <div style={{
              background: '#0F1524',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: 10,
              padding: '12px 14px',
            }}>
              <span style={{ fontSize: '0.72rem', color: '#64748B', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>
                Confirmed Date
              </span>
              <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#38BDF8', marginTop: 4 }}>
                {(activeCall as any).confirmed_date || (activeCall as any).pickup_date || '—'}
              </div>
            </div>

            <div style={{
              background: '#0F1524',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: 10,
              padding: '12px 14px',
            }}>
              <span style={{ fontSize: '0.72rem', color: '#64748B', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>
                Duration & Latency
              </span>
              <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#34D399', marginTop: 4 }}>
                {activeCall.duration_seconds || 0}s {activeCall.median_latency_ms ? `| ~${activeCall.median_latency_ms}ms` : ''}
              </div>
            </div>
          </div>

          {/* Real Estate Property Intake Dossier (if real-estate call) */}
          {isRealEstate && (() => {
            const reCommType = (activeCall as any).re_commercial_type;
            const reBhk = (activeCall as any).re_bhk_config;
            const rawCategory = (activeCall as any).re_category;
            const societyStr = (activeCall as any).re_project_or_society || '';
            const locationStr = (activeCall as any).re_sector_or_location || '';
            const notesStr = (activeCall as any).customer_note || '';
            const bhkStr = (activeCall as any).re_bhk_config || '';

            const isCommercial = Boolean(
              (reCommType && String(reCommType).toLowerCase() !== 'residential') ||
              (rawCategory && String(rawCategory).toLowerCase().includes('comm')) ||
              /commercial|office|shop|retail|showroom|warehouse|godown/i.test(societyStr) ||
              /commercial|office|shop|retail|showroom|warehouse|godown/i.test(locationStr) ||
              /commercial|office|shop|retail|showroom|warehouse|godown/i.test(bhkStr) ||
              /commercial|office space|retail shop/i.test(notesStr)
            );
            const isResidential = Boolean(
              (rawCategory && String(rawCategory).toLowerCase().includes('res')) ||
              reBhk ||
              /bhk|flat|apartment|villa|house|floor/i.test(notesStr) ||
              /bhk|flat|apartment|villa|house|floor/i.test(bhkStr)
            );
            const effectiveCategory = isCommercial ? 'COMMERCIAL' : (isResidential ? 'RESIDENTIAL' : null);

            return (
              <div style={{
                background: '#0F1524',
                border: effectiveCategory === 'COMMERCIAL'
                  ? '1px solid rgba(6, 182, 212, 0.3)'
                  : effectiveCategory === 'RESIDENTIAL'
                    ? '1px solid rgba(139, 92, 246, 0.25)'
                    : '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: 12,
                padding: 16,
                boxShadow: effectiveCategory === 'COMMERCIAL'
                  ? '0 0 25px -5px rgba(6, 182, 212, 0.1)'
                  : effectiveCategory === 'RESIDENTIAL'
                    ? '0 0 25px -5px rgba(139, 92, 246, 0.1)'
                    : 'none',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <h4 style={{ fontSize: '0.78rem', color: effectiveCategory === 'COMMERCIAL' ? '#22D3EE' : effectiveCategory === 'RESIDENTIAL' ? '#A78BFA' : '#94A3B8', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em', margin: 0 }}>
                    🏡 My Estate Finder — Property Intake Dossier
                  </h4>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {effectiveCategory && (
                      <span style={{
                        background: effectiveCategory === 'COMMERCIAL' ? 'rgba(6, 182, 212, 0.2)' : 'rgba(139, 92, 246, 0.2)',
                        color: effectiveCategory === 'COMMERCIAL' ? '#22D3EE' : '#C4B5FD',
                        padding: '2px 8px',
                        borderRadius: 4,
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        border: effectiveCategory === 'COMMERCIAL' ? '1px solid rgba(6, 182, 212, 0.3)' : '1px solid rgba(139, 92, 246, 0.3)',
                      }}>
                        {effectiveCategory}
                      </span>
                    )}
                    {(activeCall as any).re_intent && (
                      <span style={{ background: 'rgba(56, 189, 248, 0.2)', color: '#7DD3FC', padding: '2px 8px', borderRadius: 4, fontSize: '0.72rem', fontWeight: 700 }}>
                        {String((activeCall as any).re_intent).toUpperCase()}
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, fontSize: '0.84rem' }}>
                  <div>
                    <span style={{ color: '#94A3B8' }}>Society / Project: </span>
                    <strong style={{ color: '#FFFFFF' }}>{(activeCall as any).re_project_or_society || '—'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#94A3B8' }}>Sector / Location: </span>
                    <span style={{ color: '#E2E8F0' }}>{(activeCall as any).re_sector_or_location || '—'}</span>
                  </div>
                  <div>
                    <span style={{ color: '#94A3B8' }}>Unit & Floor: </span>
                    <span style={{ color: '#E2E8F0' }}>
                      {[(activeCall as any).re_unit_number ? `Unit ${(activeCall as any).re_unit_number}` : '', (activeCall as any).re_floor_number ? `Floor ${(activeCall as any).re_floor_number}` : ''].filter(Boolean).join(', ') || '—'}
                    </span>
                  </div>
                  <div>
                    <span style={{ color: '#94A3B8' }}>Config / Type: </span>
                    <span style={{ color: '#38BDF8', fontWeight: 600 }}>
                      {isCommercial
                        ? ((reCommType && String(reCommType).toLowerCase() !== 'residential' ? reCommType : null)
                            || (/office/i.test(societyStr) || /office/i.test(notesStr) || /office/i.test(bhkStr) ? 'office space' : null)
                            || (/shop/i.test(societyStr) || /shop/i.test(notesStr) ? 'retail shop' : null)
                            || (/showroom/i.test(societyStr) ? 'showroom' : null)
                            || 'Commercial Unit')
                        : isResidential
                          ? (reBhk || 'Residential Property')
                          : '—'}
                    </span>
                  </div>
                  <div>
                    <span style={{ color: '#94A3B8' }}>Approx Area: </span>
                    <span style={{ color: '#E2E8F0' }}>{(activeCall as any).re_approx_area_sqft ? `${(activeCall as any).re_approx_area_sqft} sq ft` : '—'}</span>
                  </div>
                  <div>
                    <span style={{ color: '#94A3B8' }}>Furnishing: </span>
                    <span style={{ color: '#E2E8F0' }}>{(activeCall as any).re_furnishing_status || '—'}</span>
                  </div>
                  <div>
                    <span style={{ color: '#94A3B8' }}>Expected Price / Rent: </span>
                    <strong style={{ color: '#34D399' }}>
                      {(activeCall as any).re_expected_sale_price || (activeCall as any).re_expected_monthly_rent || '—'}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: '#94A3B8' }}>Immediate Occupancy: </span>
                    <span style={{ color: '#E2E8F0' }}>
                      {(activeCall as any).re_immediate_occupancy === true ? 'Yes' : ((activeCall as any).re_immediate_occupancy === false ? 'No' : '—')}
                    </span>
                  </div>
                  <div>
                    <span style={{ color: '#94A3B8' }}>Current Lease Status: </span>
                    <span style={{ color: '#E2E8F0' }}>
                      {(activeCall as any).re_is_currently_leased === true
                        ? `Leased out${(activeCall as any).re_current_rent_received ? ` (${(activeCall as any).re_current_rent_received})` : ''}`
                        : ((activeCall as any).re_is_currently_leased === false
                          ? 'Vacant'
                          : '—')}
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Customer & Address Details */}
          <div style={{
            background: '#0F1524',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            borderRadius: 12,
            padding: 16,
          }}>
            <h4 style={{ fontSize: '0.76rem', color: '#64748B', textTransform: 'uppercase', marginBottom: 12, fontWeight: 700, letterSpacing: '0.05em' }}>
              {isRealEstate ? 'Property Owner & Contact Info' : 'Customer Verification & Destination'}
            </h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12, fontSize: '0.84rem' }}>
              <div>
                <span style={{ color: '#94A3B8' }}>{isRealEstate ? 'Owner: ' : 'Customer: '}</span>
                <strong style={{ color: '#FFFFFF' }}>{cleanEnglishOnly(activeCall.customer_name) || activeCall.customer_name || '—'}</strong> ({phoneDisplay})
              </div>
              <div style={{ whiteSpace: 'nowrap', display: 'flex', alignItems: 'baseline', gap: 4 }}>
                <span style={{ color: '#94A3B8', flexShrink: 0 }}>{isRealEstate ? 'Source / Pipeline: ' : 'Contact Ref: '}</span>
                <span
                  style={{ color: '#38BDF8', fontWeight: 600, cursor: 'default', whiteSpace: 'nowrap', wordBreak: 'keep-all', display: 'inline-block' }}
                  title={isRealEstate ? formatVoicePipelineLabel((activeCall as any).voice_pipeline, true) : undefined}
                >
                  {isRealEstate
                    ? formatVoicePipelineLabel((activeCall as any).voice_pipeline, true)
                    : ((activeCall as any).subs_del_no || (activeCall as any).contact_ref || '—')}
                </span>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <span style={{ color: '#94A3B8' }}>{isRealEstate ? 'Location / Address: ' : 'Address: '}</span>
                <span style={{ color: '#E2E8F0' }}>
                  {isRealEstate
                    ? ([cleanEnglishOnly((activeCall as any).re_project_or_society), cleanEnglishOnly((activeCall as any).re_sector_or_location)].filter(Boolean).join(', ') || cleanEnglishOnly((activeCall as any).new_address || activeCall.customer_address) || '—')
                    : (cleanEnglishOnly((activeCall as any).new_address || activeCall.customer_address) || '—')}
                </span>
              </div>
              {(activeCall as any).customer_note && (
                <div style={{ gridColumn: '1 / -1', background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.2)', padding: 10, borderRadius: 8 }}>
                  <span style={{ color: '#F59E0B', fontWeight: 600 }}>Note: </span>
                  <span style={{ color: '#E2E8F0' }}>{(activeCall as any).customer_note}</span>
                </div>
              )}
            </div>
          </div>

          {/* Audio Recording Player if available, or carrier processing state */}
          {activeCall.recording_url ? (
            (() => {
              const displayDuration = audioActualDuration ?? activeCall.recording_duration_seconds;
              const audioEndpoint = activeCall.id ? `/api/calls/${activeCall.id}/audio` : activeCall.recording_url;
              return (
                <div style={{
                  background: '#0F1524',
                  border: '1px solid rgba(56, 189, 248, 0.25)',
                  borderRadius: 12,
                  padding: 16,
                  boxShadow: '0 4px 20px rgba(0, 0, 0, 0.3)',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Volume2 size={17} color="#38BDF8" />
                      <span style={{ fontSize: '0.86rem', fontWeight: 700, color: '#FFFFFF' }}>
                        Call Audio Recording
                      </span>
                      {displayDuration !== undefined && displayDuration !== null && displayDuration > 0 && (
                        <span style={{ fontSize: '0.74rem', color: '#94A3B8', background: 'rgba(255, 255, 255, 0.06)', padding: '2px 8px', borderRadius: 4 }}>
                          {Math.floor(displayDuration / 60)}:{(displayDuration % 60).toString().padStart(2, '0')}
                        </span>
                      )}
                    </div>
                    <a
                      href={withAuthToken(audioEndpoint, true)}
                      download={`call-${activeCall.id}.mp3`}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        fontSize: '0.76rem',
                        color: '#38BDF8',
                        textDecoration: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '4px 10px',
                        borderRadius: 6,
                        background: 'rgba(56, 189, 248, 0.1)',
                        border: '1px solid rgba(56, 189, 248, 0.25)',
                        fontWeight: 600,
                      }}
                    >
                      <Download size={13} />
                      Download Audio
                    </a>
                  </div>
                  <audio
                    controls
                    src={withAuthToken(audioEndpoint)}
                    onLoadedMetadata={(e) => {
                      const d = Math.round(e.currentTarget.duration);
                      if (d && !isNaN(d) && isFinite(d) && d > 0) {
                        setAudioActualDuration(d);
                      }
                    }}
                    style={{ width: '100%', height: 38, outline: 'none' }}
                  />
                </div>
              );
            })()
          ) : (
            <div style={{
              background: '#0F1524',
              border: '1px dashed rgba(255, 255, 255, 0.12)',
              borderRadius: 12,
              padding: '12px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Volume2 size={16} color="#64748B" />
                <span style={{ fontSize: '0.82rem', color: '#94A3B8' }}>
                  Call Recording:
                </span>
                <span style={{
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  color: activeCall.recording_download_status === 'downloading' ? '#F59E0B' : '#64748B',
                  background: activeCall.recording_download_status === 'downloading' ? 'rgba(245, 158, 11, 0.12)' : 'rgba(255, 255, 255, 0.05)',
                  padding: '2px 8px',
                  borderRadius: 4,
                }}>
                  {activeCall.recording_download_status === 'downloading'
                    ? 'Processing recording...'
                    : (activeCall.status === 'NO_ANSWER' || !activeCall.duration_seconds
                        ? 'Call was not answered (No audio)'
                        : 'No recording available for this call')}
                </span>
              </div>
              <span style={{ fontSize: '0.72rem', color: '#64748B' }}>
                Auto-syncs after call ends
              </span>
            </div>
          )}

          {/* Turn-by-Turn Transcript */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <MessageSquare size={16} color="#C084FC" />
                <h4 style={{ fontSize: '0.9rem', fontWeight: 700, color: '#FFFFFF', margin: 0 }}>
                  Full Turn-by-Turn Voice Transcript
                </h4>
                {transcriptList.length > 0 && (
                  <span style={{
                    fontSize: '0.72rem',
                    background: 'rgba(192, 132, 252, 0.15)',
                    color: '#C084FC',
                    border: '1px solid rgba(192, 132, 252, 0.3)',
                    padding: '2px 8px',
                    borderRadius: 12,
                    fontWeight: 600,
                  }}>
                    {transcriptList.length} turns
                  </span>
                )}
              </div>
            </div>

            <div style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              maxHeight: 380,
              overflowY: 'auto',
              padding: 14,
              background: '#090D16',
              borderRadius: 12,
              border: '1px solid rgba(255, 255, 255, 0.06)',
            }}>
              {transcriptList.length === 0 ? (
                <p style={{ textAlign: 'center', color: '#64748B', padding: '24px 0', fontSize: '0.85rem', margin: 0 }}>
                  No turn-by-turn dialogue captured for this call.
                </p>
              ) : (
                transcriptList.map((item, idx) => {
                  const roleStr = (item.role || '').toLowerCase();
                  const speakerStr = (item.speaker || '').toLowerCase();
                  const isBot = roleStr === 'assistant' || speakerStr === 'agent' || speakerStr === 'assistant';
                  const isSystem = roleStr === 'system';
                  const rawText = item.message || item.text || item.content || '';
                  const text = !isBot && !isSystem ? romanizeHindi(rawText) : rawText;

                  if (isSystem) {
                    return (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                          padding: '6px 12px',
                          background: 'rgba(255, 255, 255, 0.04)',
                          borderRadius: 6,
                          fontSize: '0.75rem',
                          color: '#94A3B8',
                          margin: '4px 0',
                        }}
                      >
                        <ShieldAlert size={12} color="#F59E0B" />
                        <span>{text}</span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: isBot ? 'flex-start' : 'flex-end',
                      }}
                    >
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: '0.72rem',
                        color: '#64748B',
                        marginBottom: 4,
                      }}>
                        {isBot ? (
                          <>
                            <Bot size={13} color={isRealEstate ? "#A78BFA" : "#38BDF8"} />
                            <span style={{ color: isRealEstate ? "#A78BFA" : "#38BDF8", fontWeight: 600 }}>
                              {isRealEstate ? 'Priya (My Estate Finder)' : 'Airtel Voice Agent'}
                            </span>
                          </>
                        ) : (
                          <>
                            <User size={13} color="#10B981" />
                            <span style={{ color: '#10B981', fontWeight: 600 }}>
                              {isRealEstate ? (activeCall.customer_name || 'Property Owner') : 'Customer'}
                            </span>
                          </>
                        )}
                      </div>

                      <div style={{
                        maxWidth: '82%',
                        padding: '10px 14px',
                        borderRadius: isBot ? '4px 14px 14px 14px' : '14px 4px 14px 14px',
                        background: isBot ? 'rgba(56, 189, 248, 0.1)' : 'rgba(16, 185, 129, 0.1)',
                        border: isBot ? '1px solid rgba(56, 189, 248, 0.22)' : '1px solid rgba(16, 185, 129, 0.22)',
                        color: '#FFFFFF',
                        fontSize: '0.85rem',
                        lineHeight: 1.45,
                      }}>
                        {text}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div style={{
          padding: '14px 24px',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          justifyContent: 'flex-end',
          background: 'rgba(255, 255, 255, 0.02)',
        }}>
          <button
            onClick={onClose}
            style={{
              padding: '8px 20px',
              borderRadius: 8,
              background: '#1E293B',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              color: '#FFFFFF',
              fontWeight: 600,
              fontSize: '0.84rem',
              cursor: 'pointer',
              transition: 'background 0.15s ease',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = '#334155')}
            onMouseLeave={(e) => (e.currentTarget.style.background = '#1E293B')}
          >
            Close Details
          </button>
        </div>
      </div>
    </div>
  );
};
