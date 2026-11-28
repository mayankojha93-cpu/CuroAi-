import React, { useEffect, useState } from 'react';
import {
  LayoutGrid,
  Truck,
  Phone,
  PhoneCall,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Plus,
  ChevronRight,
} from 'lucide-react';
import type { AuthUser } from '../../types';
import type {
  LogisticsCallRecord,
  LogisticsEscalation,
  LogisticsSummary,
  LogisticsTrip,
  LogisticsTripInput,
} from '../../types/logistics';
import {
  createLogisticsTrip,
  fetchLogisticsCalls,
  fetchLogisticsEscalations,
  fetchLogisticsSummary,
  fetchLogisticsTrips,
  initiateLogisticsCall,
  initiateLogisticsTestCall,
} from '../../services/logistics.service';
import { DashboardLayout, Toast } from '../../components';
import type { SidebarNavItem } from '../../components/DashboardLayout';
import { getStoredAuthToken } from '../../context/AuthContext';
import { CreateTripModal } from './CreateTripModal';
import { LogisticsCallDetailModal } from './LogisticsCallDetailModal';

interface LogisticsDashboardProps {
  user: AuthUser | null;
  onLogout: () => void;
}

type LogisticsTab = 'DASHBOARD' | 'TRIPS' | 'CALLS' | 'TEST_CALL' | 'ESCALATIONS';

export const LogisticsDashboard: React.FC<LogisticsDashboardProps> = ({ user, onLogout }) => {
  const [activeTab, setActiveTab] = useState<LogisticsTab>('DASHBOARD');
  const [summary, setSummary] = useState<LogisticsSummary | null>(null);
  const [trips, setTrips] = useState<LogisticsTrip[]>([]);
  const [calls, setCalls] = useState<LogisticsCallRecord[]>([]);
  const [escalations, setEscalations] = useState<LogisticsEscalation[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialingTripId, setDialingTripId] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedCall, setSelectedCall] = useState<LogisticsCallRecord | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [ttsProvider, setTtsProvider] = useState<string>('sarvam');
  const [testForm, setTestForm] = useState<LogisticsTripInput>({
    driver_name: 'Ramesh',
    driver_phone: '+919811122233',
    vehicle_number: 'RJ14GA4521',
    lr_number: 'LR-88421',
    origin: 'Kota Plant',
    destination: 'Ahmedabad',
    consignee: 'Shreeji Chemicals',
    material: 'Pigment powder bags / drums',
    expected_unload_date: new Date().toISOString().slice(0, 10),
    current_call_round: 1,
    next_assignment: 'Jammu ke manufacturing plant (Mittal Pigments, Bari Brahmana industrial area) se agla maal uthana hai. Plant contact: Sharma ji, 9811100022. Kal subah 10 baje tak pahunchna hai.',
    plant_contact_number: '9811100022',
    ops_number: '9800011122',
    tts_provider: 'sarvam',
  });
  const [testSubmitting, setTestSubmitting] = useState(false);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    if (!message) {
      setToast(null);
      return;
    }
    setToast({ message, type });
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [sumRes, tripsRes, callsRes, escRes] = await Promise.all([
        fetchLogisticsSummary(),
        fetchLogisticsTrips(),
        fetchLogisticsCalls(),
        fetchLogisticsEscalations(),
      ]);
      setSummary(sumRes);
      setTrips(tripsRes);
      setCalls(callsRes);
      setEscalations(escRes);
    } catch (err: any) {
      showToast(err.message || 'Failed to load logistics data', 'error');
    } finally {
      setLoading(false);
    }
  };

  const isLogisticsUser = user?.assigned_pipeline === 'logistics';

  useEffect(() => {
    if (!isLogisticsUser) return;
    loadData();
    const timer = setInterval(loadData, 15000);
    return () => clearInterval(timer);
  }, [isLogisticsUser]);

  if (!isLogisticsUser) {
    return (
      <div className="min-h-screen bg-[#080C0A] text-white flex flex-col items-center justify-center p-6 text-center">
        <AlertTriangle className="w-10 h-10 text-rose-400 mb-3" />
        <h2 className="text-lg font-semibold mb-1">Access Denied</h2>
        <p className="text-sm text-gray-400 mb-5">
          Only authorized Mittal Pigments Logistics accounts can access this dashboard.
        </p>
        <button
          onClick={onLogout}
          className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-sm font-medium border border-white/10"
        >
          Sign Out
        </button>
      </div>
    );
  }

  const handleSaveTrip = async (data: LogisticsTripInput, callImmediately: boolean) => {
    if (callImmediately) {
      await initiateLogisticsTestCall(data);
      showToast(`Calling ${data.driver_name} (${data.vehicle_number})...`, 'success');
    } else {
      await createLogisticsTrip(data);
      showToast(`Trip ${data.vehicle_number} (${data.lr_number}) saved.`, 'success');
    }
    await loadData();
  };

  const handleCallTrip = async (tripId: string, round: number) => {
    setDialingTripId(tripId);
    try {
      await initiateLogisticsCall(tripId, round, ttsProvider);
      showToast(`Round ${round} call initiated (${ttsProvider}).`, 'success');
      await loadData();
    } catch (err: any) {
      showToast(err.message || 'Failed to initiate call', 'error');
    } finally {
      setDialingTripId(null);
    }
  };

  const priorityBadge = (priority?: string | null) => {
    if (priority === 'urgent') {
      return (
        <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: 'rgba(239,68,68,0.2)', color: '#f87171' }}>
          URGENT
        </span>
      );
    }
    if (priority === 'high') {
      return (
        <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: 'rgba(245,158,11,0.2)', color: '#fbbf24' }}>
          HIGH
        </span>
      );
    }
    return (
      <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, background: 'rgba(148,163,184,0.15)', color: '#cbd5e1' }}>
        NORMAL
      </span>
    );
  };

  const navItems: SidebarNavItem[] = [
    {
      id: 'DASHBOARD',
      label: 'Dashboard',
      icon: <LayoutGrid size={18} />,
    },
    {
      id: 'CALLS',
      label: 'Calls',
      icon: <Phone size={18} />,
      badge: calls.length > 0 ? { count: calls.length, color: 'badge-blue' } : null,
    },
    {
      id: 'TEST_CALL',
      label: 'Test AI Call',
      icon: <PhoneCall size={18} />,
    },
  ];

  const getBreadcrumb = (tab: LogisticsTab) => {
    switch (tab) {
      case 'DASHBOARD': return 'Dashboard';
      case 'TRIPS': return 'Trips & Dispatch';
      case 'CALLS': return 'Calls';
      case 'TEST_CALL': return 'Test AI Call';
      case 'ESCALATIONS': return 'Ops Escalations';
      default: return 'Dashboard';
    }
  };

  const adminName = user?.name || 'Logistics Ops';

  const inputStyle: React.CSSProperties = {
    width: '100%',
    background: '#070A12',
    border: '1px solid rgba(255, 255, 255, 0.09)',
    borderRadius: 8,
    color: '#FFFFFF',
    fontSize: '0.88rem',
    padding: '10px 13px',
    outline: 'none',
    boxSizing: 'border-box',
  };

  const labelStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    fontSize: '0.8rem',
    color: '#94A3B8',
    fontWeight: 600,
  };

  const primaryBtnStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    background: '#2563EB',
    border: '1px solid rgba(59, 130, 246, 0.4)',
    color: '#FFFFFF',
    padding: '9px 16px',
    borderRadius: 8,
    fontSize: '0.84rem',
    fontWeight: 600,
    cursor: 'pointer',
    boxShadow: '0 4px 14px rgba(37, 99, 235, 0.3)',
  };

  const secondaryBtnStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    background: 'rgba(255, 255, 255, 0.04)',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    color: '#E2E8F0',
    padding: '9px 16px',
    borderRadius: 8,
    fontSize: '0.84rem',
    fontWeight: 600,
    cursor: 'pointer',
  };

  const getAudioUrl = (callId: string) => {
    const token = getStoredAuthToken();
    const base = `/api/calls/${callId}/audio`;
    return token ? `${base}?token=${encodeURIComponent(token)}` : base;
  };

  const renderTripsTable = (rows: LogisticsTrip[]) => (
    <div
      style={{
        background: '#0E121B',
        border: '1px solid rgba(255, 255, 255, 0.07)',
        borderRadius: 14,
        overflowX: 'auto',
      }}
    >
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255, 255, 255, 0.07)', color: '#94A3B8' }}>
            <th style={{ padding: '14px 16px', fontWeight: 600 }}>Driver</th>
            <th style={{ padding: '14px 16px', fontWeight: 600 }}>Vehicle / LR</th>
            <th style={{ padding: '14px 16px', fontWeight: 600 }}>Route & Party</th>
            <th style={{ padding: '14px 16px', fontWeight: 600 }}>Status</th>
            <th style={{ padding: '14px 16px', fontWeight: 600 }}>Priority</th>
            <th style={{ padding: '14px 16px', fontWeight: 600 }}>Last Summary</th>
            <th style={{ padding: '14px 16px', fontWeight: 600 }}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
              <td style={{ padding: '14px 16px' }}>
                <div style={{ fontWeight: 600, color: '#FFFFFF' }}>{t.driver_name}</div>
                <div style={{ fontSize: 12, color: '#94A3B8' }}>{t.driver_phone}</div>
              </td>
              <td style={{ padding: '14px 16px' }}>
                <div style={{ fontWeight: 600, color: '#FFFFFF' }}>{t.vehicle_number}</div>
                <div style={{ fontSize: 12, color: '#94A3B8' }}>{t.lr_number}</div>
              </td>
              <td style={{ padding: '14px 16px' }}>
                <div style={{ color: '#E2E8F0' }}>{t.origin || '-'} → {t.destination || '-'}</div>
                <div style={{ fontSize: 12, color: '#94A3B8' }}>{t.consignee || '-'}</div>
              </td>
              <td style={{ padding: '14px 16px' }}>
                <span style={{ fontWeight: 600, color: '#FFFFFF' }}>{t.trip_status}</span>
                {t.last_departure_eta && <div style={{ fontSize: 11, color: '#94A3B8' }}>ETA: {t.last_departure_eta}</div>}
              </td>
              <td style={{ padding: '14px 16px' }}>{priorityBadge(t.last_priority)}</td>
              <td style={{ padding: '14px 16px', maxWidth: 260 }}>
                <div style={{ fontSize: 12, color: '#CBD5E1' }}>{t.last_summary || 'Not called yet'}</div>
              </td>
              <td style={{ padding: '14px 16px' }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    style={{ ...primaryBtnStyle, padding: '6px 10px', fontSize: 12 }}
                    disabled={dialingTripId === t.id}
                    onClick={() => handleCallTrip(t.id, 1)}
                  >
                    <PhoneCall size={13} /> R1
                  </button>
                  <button
                    style={{ ...secondaryBtnStyle, padding: '6px 10px', fontSize: 12 }}
                    disabled={dialingTripId === t.id}
                    onClick={() => handleCallTrip(t.id, 2)}
                  >
                    <PhoneCall size={13} /> R2
                  </button>
                </div>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} style={{ padding: 28, textAlign: 'center', color: '#64748B' }}>
                No trips found. Click "New Trip / Call Driver" to add one.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );

  const renderCallsTable = (rows: LogisticsCallRecord[]) => (
    <div
      style={{
        background: '#0E121B',
        border: '1px solid rgba(255, 255, 255, 0.07)',
        borderRadius: 14,
        overflowX: 'auto',
      }}
    >
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255, 255, 255, 0.07)', color: '#94A3B8' }}>
            <th style={{ padding: '14px 16px', fontWeight: 600 }}>Driver / Vehicle</th>
            <th style={{ padding: '14px 16px', fontWeight: 600 }}>Call Status</th>
            <th style={{ padding: '14px 16px', fontWeight: 600 }}>Unloaded</th>
            <th style={{ padding: '14px 16px', fontWeight: 600 }}>Delay Reason</th>
            <th style={{ padding: '14px 16px', fontWeight: 600 }}>Priority</th>
            <th style={{ padding: '14px 16px', fontWeight: 600 }}>Summary</th>
            <th style={{ padding: '14px 16px', fontWeight: 600 }}>Audio</th>
            <th style={{ padding: '14px 16px', fontWeight: 600 }}>Transcript</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
              <td style={{ padding: '14px 16px' }}>
                <div style={{ fontWeight: 600, color: '#FFFFFF' }}>{c.driver_name || 'Driver'}</div>
                <div style={{ fontSize: 12, color: '#94A3B8' }}>{c.vehicle_number} · {c.lr_number}</div>
              </td>
              <td style={{ padding: '14px 16px', color: '#E2E8F0' }}>{c.logistics_call_status || c.status}</td>
              <td style={{ padding: '14px 16px', color: '#E2E8F0' }}>{c.unloaded || 'unknown'}</td>
              <td style={{ padding: '14px 16px', color: '#CBD5E1' }}>{c.unloading_delay_reason || 'none'}</td>
              <td style={{ padding: '14px 16px' }}>{priorityBadge(c.priority)}</td>
              <td style={{ padding: '14px 16px', maxWidth: 260, color: '#CBD5E1' }}>
                {c.summary_in_english || c.final_disposition || '-'}
              </td>
              <td style={{ padding: '14px 16px' }}>
                {c.recording_url ? (
                  <audio controls preload="none" src={getAudioUrl(c.id)} style={{ height: 30, width: 170 }} />
                ) : (
                  <span style={{ fontSize: 12, color: '#64748B' }}>—</span>
                )}
              </td>
              <td style={{ padding: '14px 16px' }}>
                <button style={{ ...secondaryBtnStyle, padding: '6px 11px', fontSize: 12 }} onClick={() => setSelectedCall(c)}>
                  Audio & Transcript
                </button>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={8} style={{ padding: 28, textAlign: 'center', color: '#64748B' }}>
                No logistics calls recorded yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );

  return (
    <DashboardLayout
      activeTab={activeTab}
      onTabChange={(tab: LogisticsTab) => setActiveTab(tab)}
      callsCount={calls.length}
      loading={loading}
      onRefresh={loadData}
      user={user}
      onLogout={onLogout}
      navItems={navItems}
      breadcrumbTitle={getBreadcrumb(activeTab)}
    >
      <div className="tab-content" style={{ display: 'flex', flexDirection: 'column', gap: 28, paddingBottom: 32 }}>
        {/* Top Header matching DashboardHome */}
        <div style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 16,
        }}>
          <div>
            <h1 style={{
              fontSize: '1.95rem',
              fontWeight: 700,
              color: '#FFFFFF',
              letterSpacing: '-0.025em',
              lineHeight: 1.2,
              margin: 0,
            }}>
              {activeTab === 'DASHBOARD' ? (
                <>
                  Welcome back,{' '}
                  <span style={{
                    background: 'linear-gradient(135deg, #A855F7 0%, #C084FC 100%)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                  }}>
                    {adminName}
                  </span>
                </>
              ) : (
                getBreadcrumb(activeTab)
              )}
            </h1>
            <p style={{ fontSize: '0.9rem', color: '#94A3B8', marginTop: 6, marginBottom: 0 }}>
              Mittal Pigments — Driver Trip & Unloading Status Console
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <select
              value={ttsProvider}
              onChange={(e) => setTtsProvider(e.target.value)}
              title="Select TTS Provider for driver calls"
              style={{ ...inputStyle, width: 'auto', minWidth: 185, padding: '9px 13px' }}
            >
              <option value="sarvam">TTS: Sarvam AI (Default)</option>
              <option value="elevenlabs">TTS: ElevenLabs</option>
              <option value="smallest">TTS: Smallest AI</option>
              <option value="soniox">TTS: Soniox</option>
              <option value="indic_tiny">TTS: Indic Tiny TTS</option>
            </select>

            <button
              onClick={() => setIsCreateModalOpen(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                background: '#2563EB',
                border: '1px solid rgba(59, 130, 246, 0.4)',
                color: '#FFFFFF',
                padding: '10px 20px',
                borderRadius: 10,
                fontSize: '0.88rem',
                fontWeight: 600,
                cursor: 'pointer',
                boxShadow: '0 4px 16px rgba(37, 99, 235, 0.35)',
              }}
            >
              <Plus size={16} strokeWidth={2.5} />
              New Trip / Call Driver
            </button>
          </div>
        </div>

        {/* DASHBOARD OVERVIEW TAB */}
        {activeTab === 'DASHBOARD' && (
          <>
            {/* 4 Stat Cards Row matching DashboardHome */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
              gap: 16,
            }}>
              <div
                onClick={() => setActiveTab('TRIPS')}
                style={{
                  background: '#0E121B',
                  border: '1px solid rgba(255, 255, 255, 0.07)',
                  borderRadius: 14,
                  padding: '20px 22px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 18,
                  cursor: 'pointer',
                }}
              >
                <div style={{
                  width: 46,
                  height: 46,
                  borderRadius: 10,
                  background: 'rgba(37, 99, 235, 0.16)',
                  border: '1px solid rgba(37, 99, 235, 0.28)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#3B82F6',
                  flexShrink: 0,
                }}>
                  <Truck size={22} />
                </div>
                <div>
                  <div style={{ fontSize: '0.78rem', color: '#94A3B8' }}>Total Active Trips</div>
                  <div style={{ fontSize: '1.65rem', fontWeight: 700, color: '#FFFFFF', lineHeight: 1.2, marginTop: 2 }}>
                    {summary?.total_trips ?? 0}
                  </div>
                </div>
              </div>

              <div
                onClick={() => setActiveTab('TRIPS')}
                style={{
                  background: '#0E121B',
                  border: '1px solid rgba(255, 255, 255, 0.07)',
                  borderRadius: 14,
                  padding: '20px 22px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 18,
                  cursor: 'pointer',
                }}
              >
                <div style={{
                  width: 46,
                  height: 46,
                  borderRadius: 10,
                  background: 'rgba(16, 185, 129, 0.14)',
                  border: '1px solid rgba(16, 185, 129, 0.28)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#34D399',
                  flexShrink: 0,
                }}>
                  <CheckCircle2 size={22} />
                </div>
                <div>
                  <div style={{ fontSize: '0.78rem', color: '#94A3B8' }}>Unloaded</div>
                  <div style={{ fontSize: '1.65rem', fontWeight: 700, color: '#34D399', lineHeight: 1.2, marginTop: 2 }}>
                    {summary?.unloaded_count ?? 0}
                  </div>
                </div>
              </div>

              <div
                onClick={() => setActiveTab('TRIPS')}
                style={{
                  background: '#0E121B',
                  border: '1px solid rgba(255, 255, 255, 0.07)',
                  borderRadius: 14,
                  padding: '20px 22px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 18,
                  cursor: 'pointer',
                }}
              >
                <div style={{
                  width: 46,
                  height: 46,
                  borderRadius: 10,
                  background: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid rgba(245, 158, 11, 0.28)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FBBF24',
                  flexShrink: 0,
                }}>
                  <Clock size={22} />
                </div>
                <div>
                  <div style={{ fontSize: '0.78rem', color: '#94A3B8' }}>Waiting / In Transit</div>
                  <div style={{ fontSize: '1.65rem', fontWeight: 700, color: '#FBBF24', lineHeight: 1.2, marginTop: 2 }}>
                    {summary?.in_progress_count ?? 0}
                  </div>
                </div>
              </div>

              <div
                onClick={() => setActiveTab('ESCALATIONS')}
                style={{
                  background: '#0E121B',
                  border: '1px solid rgba(255, 255, 255, 0.07)',
                  borderRadius: 14,
                  padding: '20px 22px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 18,
                  cursor: 'pointer',
                }}
              >
                <div style={{
                  width: 46,
                  height: 46,
                  borderRadius: 10,
                  background: 'rgba(239, 68, 68, 0.14)',
                  border: '1px solid rgba(239, 68, 68, 0.28)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#F87171',
                  flexShrink: 0,
                }}>
                  <AlertTriangle size={22} />
                </div>
                <div>
                  <div style={{ fontSize: '0.78rem', color: '#94A3B8' }}>Escalations (Urgent/High)</div>
                  <div style={{ fontSize: '1.65rem', fontWeight: 700, color: '#F87171', lineHeight: 1.2, marginTop: 2 }}>
                    {summary?.escalated_count ?? 0}
                  </div>
                </div>
              </div>
            </div>

            {/* Active Trips Preview */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h2 style={{ fontSize: '1.05rem', fontWeight: 600, color: '#FFFFFF', margin: 0 }}>
                  Active Trips & Dispatch
                </h2>
                <button
                  onClick={() => setActiveTab('TRIPS')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#3B82F6',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  View all <ChevronRight size={14} />
                </button>
              </div>
              {renderTripsTable(trips.slice(0, 6))}
            </div>

            {/* Recent Calls Preview */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h2 style={{ fontSize: '1.05rem', fontWeight: 600, color: '#FFFFFF', margin: 0 }}>
                  Recent Driver Calls
                </h2>
                <button
                  onClick={() => setActiveTab('CALLS')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#3B82F6',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  View all <ChevronRight size={14} />
                </button>
              </div>
              {renderCallsTable(calls.slice(0, 6))}
            </div>
          </>
        )}

        {/* TRIPS TAB */}
        {activeTab === 'TRIPS' && renderTripsTable(trips)}

        {/* CALLS TAB */}
        {activeTab === 'CALLS' && renderCallsTable(calls)}

        {/* TEST AI CALL TAB */}
        {activeTab === 'TEST_CALL' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            <div
              style={{
                background: '#0E121B',
                border: '1px solid rgba(255, 255, 255, 0.07)',
                borderRadius: 14,
                padding: 24,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
                <div style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: 'rgba(37, 99, 235, 0.16)',
                  border: '1px solid rgba(37, 99, 235, 0.28)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#3B82F6',
                }}>
                  <PhoneCall size={18} />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600, color: '#FFFFFF' }}>
                    Initiate Test Driver AI Call
                  </h2>
                  <div style={{ fontSize: '0.8rem', color: '#94A3B8' }}>
                    Enter driver and trip details to place a live Mittal Pigments AI status call.
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
                <label style={labelStyle}>
                  Driver Name *
                  <input style={inputStyle} value={testForm.driver_name} onChange={(e) => setTestForm({ ...testForm, driver_name: e.target.value })} placeholder="e.g. Ramesh" />
                </label>
                <label style={labelStyle}>
                  Driver Phone *
                  <input style={inputStyle} value={testForm.driver_phone} onChange={(e) => setTestForm({ ...testForm, driver_phone: e.target.value })} placeholder="+919811122233" />
                </label>
                <label style={labelStyle}>
                  Vehicle Number *
                  <input style={inputStyle} value={testForm.vehicle_number} onChange={(e) => setTestForm({ ...testForm, vehicle_number: e.target.value })} placeholder="RJ14GA4521" />
                </label>
                <label style={labelStyle}>
                  LR / Trip Number *
                  <input style={inputStyle} value={testForm.lr_number} onChange={(e) => setTestForm({ ...testForm, lr_number: e.target.value })} placeholder="LR-88421" />
                </label>
                <label style={labelStyle}>
                  Loaded From (Origin)
                  <input style={inputStyle} value={testForm.origin} onChange={(e) => setTestForm({ ...testForm, origin: e.target.value })} />
                </label>
                <label style={labelStyle}>
                  Delivery Destination
                  <input style={inputStyle} value={testForm.destination} onChange={(e) => setTestForm({ ...testForm, destination: e.target.value })} placeholder="Ahmedabad" />
                </label>
                <label style={labelStyle}>
                  Consignee (Party)
                  <input style={inputStyle} value={testForm.consignee} onChange={(e) => setTestForm({ ...testForm, consignee: e.target.value })} placeholder="Shreeji Chemicals" />
                </label>
                <label style={labelStyle}>
                  Call Round
                  <select style={inputStyle} value={testForm.current_call_round} onChange={(e) => setTestForm({ ...testForm, current_call_round: Number(e.target.value) })}>
                    <option value={1}>Round 1 (Morning)</option>
                    <option value={2}>Round 2 (Evening)</option>
                  </select>
                </label>
                <label style={labelStyle}>
                  TTS Provider
                  <select style={inputStyle} value={testForm.tts_provider || 'sarvam'} onChange={(e) => setTestForm({ ...testForm, tts_provider: e.target.value })}>
                    <option value="sarvam">Sarvam AI (Default)</option>
                    <option value="elevenlabs">ElevenLabs</option>
                    <option value="smallest">Smallest AI</option>
                    <option value="soniox">Soniox</option>
                    <option value="indic_tiny">Indic Tiny TTS</option>
                  </select>
                </label>
              </div>

              <label style={{ ...labelStyle, marginTop: 16 }}>
                Next Assignment (if unloaded)
                <textarea
                  style={{ ...inputStyle, resize: 'vertical', minHeight: 68 }}
                  rows={2}
                  value={testForm.next_assignment}
                  onChange={(e) => setTestForm({ ...testForm, next_assignment: e.target.value })}
                  placeholder="Optional next pickup assignment instructions..."
                />
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <button
                  style={secondaryBtnStyle}
                  disabled={testSubmitting}
                  onClick={async () => {
                    if (!testForm.driver_name.trim() || !testForm.driver_phone.trim() || !testForm.vehicle_number.trim() || !testForm.lr_number.trim()) {
                      showToast('Driver name, phone, vehicle number, and LR number are required.', 'error');
                      return;
                    }
                    setTestSubmitting(true);
                    try {
                      await handleSaveTrip(testForm, false);
                    } catch (err: any) {
                      showToast(err.message || 'Failed to save trip', 'error');
                    } finally {
                      setTestSubmitting(false);
                    }
                  }}
                >
                  Save Trip Only
                </button>
                <button
                  style={primaryBtnStyle}
                  disabled={testSubmitting}
                  onClick={async () => {
                    if (!testForm.driver_name.trim() || !testForm.driver_phone.trim() || !testForm.vehicle_number.trim() || !testForm.lr_number.trim()) {
                      showToast('Driver name, phone, vehicle number, and LR number are required.', 'error');
                      return;
                    }
                    setTestSubmitting(true);
                    try {
                      await handleSaveTrip(testForm, true);
                    } catch (err: any) {
                      showToast(err.message || 'Failed to initiate test call', 'error');
                    } finally {
                      setTestSubmitting(false);
                    }
                  }}
                >
                  <PhoneCall size={15} />
                  {testSubmitting ? 'Dialing...' : 'Place Test AI Call'}
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 600, color: '#FFFFFF', margin: 0 }}>
                Recent Driver Calls
              </h3>
              {renderCallsTable(calls.slice(0, 6))}
            </div>
          </div>
        )}

        {/* ESCALATIONS TAB */}
        {activeTab === 'ESCALATIONS' && (
          <div
            style={{
              background: '#0E121B',
              border: '1px solid rgba(255, 255, 255, 0.07)',
              borderRadius: 14,
              overflowX: 'auto',
            }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255, 255, 255, 0.07)', color: '#94A3B8' }}>
                  <th style={{ padding: '14px 16px', fontWeight: 600 }}>Priority</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600 }}>Driver / Vehicle</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600 }}>Issue / Breakdown / Shortage</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600 }}>Money Demanded</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600 }}>Driver Questions for Ops</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600 }}>Summary</th>
                </tr>
              </thead>
              <tbody>
                {escalations.map((e) => (
                  <tr key={e.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                    <td style={{ padding: '14px 16px' }}>{priorityBadge(e.priority)}</td>
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ fontWeight: 600, color: '#FFFFFF' }}>{e.driver_name} ({e.driver_phone})</div>
                      <div style={{ fontSize: 12, color: '#94A3B8' }}>{e.vehicle_number} · {e.lr_number}</div>
                    </td>
                    <td style={{ padding: '14px 16px', color: '#E2E8F0' }}>{e.issue_details || '-'}</td>
                    <td style={{ padding: '14px 16px', color: '#E2E8F0' }}>{e.money_demanded_amount || '-'}</td>
                    <td style={{ padding: '14px 16px', color: '#CBD5E1' }}>{e.driver_questions_for_ops || '-'}</td>
                    <td style={{ padding: '14px 16px', maxWidth: 260, color: '#CBD5E1' }}>{e.summary_in_english || '-'}</td>
                  </tr>
                ))}
                {escalations.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ padding: 28, textAlign: 'center', color: '#64748B' }}>
                      No active escalations.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <CreateTripModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSaveTrip={handleSaveTrip}
      />

      <LogisticsCallDetailModal
        call={selectedCall}
        onClose={() => setSelectedCall(null)}
      />

      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => showToast('', 'success')}
        />
      )}
    </DashboardLayout>
  );
};
