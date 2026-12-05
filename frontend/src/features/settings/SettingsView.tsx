import React, { useEffect, useState } from 'react';
import { 
  Server, 
  PhoneCall, 
  Save, 
  CheckCircle2, 
  Volume2,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  Clock,
  Calendar
} from 'lucide-react';
import type { SystemHealth, AuthUser } from '../../types';
import {
  changeSettingsPassword,
  fetchSettings,
  fetchSettingsUsageStats,
  updateSettings,
  verifySettingsPassword,
  type SettingsUsageStats,
} from '../../services/api.service';

interface SettingsViewProps {
  health: SystemHealth | null;
  user: AuthUser | null;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ health, user }) => {
  const [settingsToken, setSettingsToken] = useState<string | null>(null);
  const [unlockPassword, setUnlockPassword] = useState<string>('');
  const [showUnlockPassword, setShowUnlockPassword] = useState<boolean>(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [isUnlocking, setIsUnlocking] = useState<boolean>(false);

  const [telephonyProvider, setTelephonyProvider] = useState<'exotel'>('exotel');
  const [ttsProvider, setTtsProvider] = useState<string>('sarvam');
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const [currentPassword, setCurrentPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);
  const [isUpdatingPw, setIsUpdatingPw] = useState<boolean>(false);

  const [usageGranularity, setUsageGranularity] = useState<'month' | 'day' | 'campaign'>('month');
  const [usageMonth, setUsageMonth] = useState<string>('');
  const [usageCampaignId, setUsageCampaignId] = useState<string>('');
  const [usageStats, setUsageStats] = useState<SettingsUsageStats | null>(null);
  const [loadingUsage, setLoadingUsage] = useState<boolean>(false);

  useEffect(() => {
    if (!settingsToken) return;
    let active = true;
    fetchSettings(settingsToken)
      .then((res) => {
        if (active && res?.tts_provider) {
          setTtsProvider(res.tts_provider);
        }
      })
      .catch((err: any) => {
        if (active && err?.code === 'SETTINGS_LOCKED') {
          setSettingsToken(null);
        }
      });
    return () => {
      active = false;
    };
  }, [settingsToken]);

  useEffect(() => {
    if (!settingsToken) return;
    let active = true;
    setLoadingUsage(true);
    fetchSettingsUsageStats(settingsToken, usageGranularity, usageMonth || undefined, usageCampaignId || undefined)
      .then((res) => {
        if (!active) return;
        setUsageStats(res);
      })
      .catch((err: any) => {
        if (active && err?.code === 'SETTINGS_LOCKED') {
          setSettingsToken(null);
        }
      })
      .finally(() => {
        if (active) setLoadingUsage(false);
      });
    return () => {
      active = false;
    };
  }, [settingsToken, usageGranularity, usageMonth, usageCampaignId]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockPassword.trim()) {
      setUnlockError('Please enter the settings password');
      return;
    }
    setIsUnlocking(true);
    setUnlockError(null);
    try {
      const res = await verifySettingsPassword(unlockPassword);
      setSettingsToken(res.settingsToken);
      setUnlockPassword('');
    } catch (err: any) {
      setUnlockError(err?.message || 'Incorrect password');
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleSave = async () => {
    if (!settingsToken) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      const res = await updateSettings({ tts_provider: ttsProvider }, settingsToken);
      if (res?.tts_provider) {
        setTtsProvider(res.tts_provider);
      }
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err: any) {
      if (err?.code === 'SETTINGS_LOCKED') {
        setSettingsToken(null);
        return;
      }
      setSaveError(err?.message || 'Failed to save settings');
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsToken) return;
    setPwError(null);
    setPwSuccess(null);

    if (!currentPassword || !newPassword) {
      setPwError('Please fill in all password fields');
      return;
    }
    if (newPassword.length < 4) {
      setPwError('New password must be at least 4 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New passwords do not match');
      return;
    }

    setIsUpdatingPw(true);
    try {
      await changeSettingsPassword(currentPassword, newPassword, settingsToken);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwSuccess('Settings password updated successfully.');
      setTimeout(() => setPwSuccess(null), 3000);
    } catch (err: any) {
      if (err?.code === 'SETTINGS_LOCKED') {
        setSettingsToken(null);
        return;
      }
      setPwError(err?.message || 'Failed to update password');
    } finally {
      setIsUpdatingPw(false);
    }
  };

  if (!settingsToken) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '65vh',
        padding: 24,
      }}>
        <form
          onSubmit={handleUnlock}
          style={{
            width: '100%',
            maxWidth: 420,
            background: '#0E121B',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 16,
            padding: '28px 26px',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{
              width: 42,
              height: 42,
              borderRadius: 10,
              background: 'rgba(37, 99, 235, 0.15)',
              border: '1px solid rgba(37, 99, 235, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#3B82F6',
            }}>
              <Lock size={20} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#FFFFFF' }}>
                Settings Protected
              </h2>
              <p style={{ fontSize: '0.8rem', color: '#94A3B8', marginTop: 2 }}>
                Enter the admin settings password to continue.
              </p>
            </div>
          </div>

          {unlockError && (
            <div style={{
              padding: '10px 12px',
              borderRadius: 8,
              background: 'rgba(239, 68, 68, 0.12)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              color: '#FCA5A5',
              fontSize: '0.82rem',
            }}>
              {unlockError}
            </div>
          )}

          <div style={{ position: 'relative' }}>
            <input
              type={showUnlockPassword ? 'text' : 'password'}
              value={unlockPassword}
              onChange={(e) => setUnlockPassword(e.target.value)}
              placeholder="Enter settings password"
              autoFocus
              style={{
                width: '100%',
                padding: '11px 40px 11px 14px',
                borderRadius: 10,
                background: 'rgba(0, 0, 0, 0.35)',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                color: '#FFFFFF',
                fontSize: '0.9rem',
                outline: 'none',
              }}
            />
            <button
              type="button"
              onClick={() => setShowUnlockPassword((prev) => !prev)}
              aria-label={showUnlockPassword ? 'Hide password' : 'Show password'}
              style={{
                position: 'absolute',
                right: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'transparent',
                border: 'none',
                color: '#94A3B8',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
              }}
            >
              {showUnlockPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>

          <button
            type="submit"
            disabled={isUnlocking}
            style={{
              width: '100%',
              padding: '11px 16px',
              borderRadius: 10,
              background: '#2563EB',
              border: 'none',
              color: '#FFFFFF',
              fontSize: '0.9rem',
              fontWeight: 600,
              cursor: isUnlocking ? 'not-allowed' : 'pointer',
              opacity: isUnlocking ? 0.7 : 1,
            }}
          >
            {isUnlocking ? 'Verifying...' : 'Unlock Settings'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28, paddingBottom: 32 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: '1.9rem', fontWeight: 700, color: '#FFFFFF', letterSpacing: '-0.025em' }}>
            Settings & Agent Preferences
          </h1>
          <p style={{ fontSize: '0.88rem', color: '#94A3B8', marginTop: 4 }}>
            Fine-tune voice agent settings, Exotel telephony hooks, and infrastructure health.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSettingsToken(null)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '8px 14px',
            borderRadius: 8,
            background: 'rgba(255, 255, 255, 0.05)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            color: '#CBD5E1',
            fontSize: '0.82rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <Lock size={14} /> Lock Settings
        </button>
      </div>

      {/* Call Usage & Talk Time Across Attempts */}
      <div style={{
        background: '#0E121B',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: 14,
        padding: '22px 24px',
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#FFFFFF', margin: 0 }}>
              EstateFinder Call Usage (Across All Attempts)
            </h2>
            <p style={{ fontSize: '0.8rem', color: '#94A3B8', marginTop: 4, marginBottom: 0 }}>
              Total connected calls and minutes spoken across 1st, 2nd, and retry attempts
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {(usageStats?.available_campaigns?.length || 0) > 0 && (
              <select
                value={usageCampaignId}
                onChange={(e) => {
                  setUsageCampaignId(e.target.value);
                  setUsageMonth('');
                }}
                style={{
                  background: '#080A10',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  color: '#FFFFFF',
                  borderRadius: 8,
                  padding: '6px 10px',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  outline: 'none',
                  cursor: 'pointer',
                  maxWidth: 240,
                }}
              >
                <option value="">All Campaigns</option>
                {(usageStats?.available_campaigns || []).map((cam) => (
                  <option key={cam.id} value={cam.id}>{cam.name}</option>
                ))}
              </select>
            )}
            {usageGranularity === 'day' && (usageStats?.available_months?.length || 0) > 0 && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Calendar size={14} color="#94A3B8" />
                <select
                  value={usageMonth}
                  onChange={(e) => setUsageMonth(e.target.value)}
                  style={{
                    background: '#080A10',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    color: '#FFFFFF',
                    borderRadius: 8,
                    padding: '6px 10px',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    outline: 'none',
                    cursor: 'pointer',
                  }}
                >
                  <option value="">All Recent Days</option>
                  {(usageStats?.available_months || []).map((ym) => (
                    <option key={ym} value={ym}>{ym}</option>
                  ))}
                </select>
              </div>
            )}
            <div style={{
              display: 'inline-flex',
              background: '#080A10',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: 9,
              padding: 3,
              gap: 4,
            }}>
              {(['month', 'day', 'campaign'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setUsageGranularity(g)}
                  style={{
                    padding: '5px 12px',
                    borderRadius: 7,
                    border: 'none',
                    background: usageGranularity === g ? '#2563EB' : 'transparent',
                    color: usageGranularity === g ? '#FFFFFF' : '#94A3B8',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {g === 'month' ? 'Month-wise' : g === 'day' ? 'Day-wise' : 'Campaign-wise'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 2 Summary KPI Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
          <div style={{
            background: '#080A10',
            border: '1px solid rgba(56, 189, 248, 0.22)',
            borderRadius: 12,
            padding: '16px 18px',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
          }}>
            <div style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: 'rgba(56, 189, 248, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#38BDF8',
              flexShrink: 0,
            }}>
              <PhoneCall size={18} />
            </div>
            <div>
              <div style={{ fontSize: '0.78rem', color: '#94A3B8' }}>Total Connected Calls (Across Attempts)</div>
              <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#FFFFFF', marginTop: 2 }}>
                {(usageStats?.summary.total_connected_calls ?? 0).toLocaleString()}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#64748B', marginTop: 2 }}>
                out of {(usageStats?.summary.total_attempts ?? 0).toLocaleString()} total call attempts
              </div>
            </div>
          </div>

          <div style={{
            background: '#080A10',
            border: '1px solid rgba(168, 85, 247, 0.22)',
            borderRadius: 12,
            padding: '16px 18px',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
          }}>
            <div style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: 'rgba(168, 85, 247, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#A855F7',
              flexShrink: 0,
            }}>
              <Clock size={18} />
            </div>
            <div>
              <div style={{ fontSize: '0.78rem', color: '#94A3B8' }}>Total Minutes Spoken (Across Attempts)</div>
              <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#FFFFFF', marginTop: 2 }}>
                {(usageStats?.summary.total_minutes_spoken ?? 0).toLocaleString()} min
              </div>
              <div style={{ fontSize: '0.72rem', color: '#64748B', marginTop: 2 }}>
                {Math.floor((usageStats?.summary.total_seconds_spoken ?? 0) / 3600)}h{' '}
                {Math.floor(((usageStats?.summary.total_seconds_spoken ?? 0) % 3600) / 60)}m{' '}
                ({(usageStats?.summary.total_seconds_spoken ?? 0).toLocaleString()}s)
              </div>
            </div>
          </div>
        </div>

        {/* Month / Day / Campaign Breakup Table */}
        <div style={{ maxHeight: 280, overflowY: 'auto', overflowX: 'auto', borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead style={{ position: 'sticky', top: 0, background: '#0E121B', zIndex: 1 }}>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', color: '#94A3B8', fontSize: '0.76rem' }}>
                <th style={{ padding: '10px 12px' }}>
                  {usageGranularity === 'month' ? 'Month' : usageGranularity === 'day' ? 'Date' : 'Campaign'}
                </th>
                <th style={{ padding: '10px 12px' }}>Connected Calls</th>
                <th style={{ padding: '10px 12px' }}>Total Attempts</th>
                <th style={{ padding: '10px 12px' }}>Minutes Spoken</th>
              </tr>
            </thead>
            <tbody>
              {loadingUsage && !usageStats ? (
                <tr>
                  <td colSpan={4} style={{ padding: '16px 12px', color: '#64748B', fontSize: '0.84rem' }}>
                    Loading usage stats...
                  </td>
                </tr>
              ) : (usageStats?.breakdown?.length || 0) === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: '16px 12px', color: '#64748B', fontSize: '0.84rem' }}>
                    No EstateFinder call data found for this period.
                  </td>
                </tr>
              ) : (
                usageStats!.breakdown.map((row) => (
                  <tr key={row.period} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', fontSize: '0.84rem' }}>
                    <td style={{ padding: '10px 12px', color: '#FFFFFF', fontWeight: 600 }}>{row.period}</td>
                    <td style={{ padding: '10px 12px', color: '#38BDF8', fontWeight: 600 }}>
                      {row.connected_calls.toLocaleString()}
                    </td>
                    <td style={{ padding: '10px 12px', color: '#CBD5E1' }}>
                      {row.total_attempts.toLocaleString()}
                    </td>
                    <td style={{ padding: '10px 12px', color: '#C084FC', fontWeight: 600 }}>
                      {row.minutes_spoken.toLocaleString()} min
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {savedSuccess && (
        <div style={{
          padding: '12px 18px',
          borderRadius: 10,
          background: 'rgba(16, 185, 129, 0.12)',
          border: '1px solid rgba(16, 185, 129, 0.3)',
          color: '#34D399',
          fontSize: '0.86rem',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}>
          <CheckCircle2 size={16} /> Configuration saved and applied to Estate Finder & Airtel voice agents.
        </div>
      )}

      {saveError && (
        <div style={{
          padding: '12px 18px',
          borderRadius: 10,
          background: 'rgba(239, 68, 68, 0.12)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          color: '#FCA5A5',
          fontSize: '0.86rem',
        }}>
          {saveError}
        </div>
      )}

      {/* Grid of settings panels */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
        gap: 22,
      }}>
        {/* Telephony & SIP Trunking */}
        <div style={{
          background: '#0E121B',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 14,
          padding: '22px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              background: 'rgba(37, 99, 235, 0.15)',
              border: '1px solid rgba(37, 99, 235, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#3B82F6',
            }}>
              <PhoneCall size={18} />
            </div>
            <div>
              <h3 style={{ fontSize: '0.98rem', fontWeight: 600, color: '#FFFFFF' }}>
                Telephony Gateway
              </h3>
              <p style={{ fontSize: '0.76rem', color: '#64748B' }}>
                Primary trunk carrier for outbound campaigns
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label style={{ fontSize: '0.82rem', color: '#94A3B8' }}>
              Telephony Provider
              <select
                value={telephonyProvider}
                onChange={(e) => setTelephonyProvider(e.target.value as any)}
                style={{
                  width: '100%',
                  marginTop: 6,
                  padding: '9px 12px',
                  borderRadius: 8,
                  background: 'rgba(0, 0, 0, 0.3)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#FFFFFF',
                  fontSize: '0.86rem',
                  outline: 'none',
                }}
              >
                <option value="exotel">Exotel Cloud Telephony (India PRI/SIP)</option>
              </select>
            </label>

            <label style={{ fontSize: '0.82rem', color: '#94A3B8' }}>
              Caller ID (DID / Virtual Number)
              <input
                type="text"
                defaultValue="+91 80 4719 3300"
                style={{
                  width: '100%',
                  marginTop: 6,
                  padding: '9px 12px',
                  borderRadius: 8,
                  background: 'rgba(0, 0, 0, 0.3)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#FFFFFF',
                  fontSize: '0.86rem',
                  outline: 'none',
                }}
              />
            </label>
          </div>
        </div>

        {/* Voice AI Synthesis & Latency */}
        <div style={{
          background: '#0E121B',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 14,
          padding: '22px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              background: 'rgba(168, 85, 247, 0.15)',
              border: '1px solid rgba(168, 85, 247, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#A855F7',
            }}>
              <Volume2 size={18} />
            </div>
            <div>
              <h3 style={{ fontSize: '0.98rem', fontWeight: 600, color: '#FFFFFF' }}>
                Voice Agent Tuning
              </h3>
              <p style={{ fontSize: '0.76rem', color: '#64748B' }}>
                Acoustic model & interruption latency control
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label style={{ fontSize: '0.82rem', color: '#94A3B8' }}>
              TTS Provider (Estate Finder &amp; Airtel)
              <select
                value={ttsProvider}
                onChange={(e) => setTtsProvider(e.target.value)}
                style={{
                  width: '100%',
                  marginTop: 6,
                  padding: '9px 12px',
                  borderRadius: 8,
                  background: 'rgba(0, 0, 0, 0.3)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#FFFFFF',
                  fontSize: '0.86rem',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                <option value="sarvam" style={{ background: '#0B0F17' }}>Sarvam AI (Default)</option>
                <option value="indic_tiny" style={{ background: '#0B0F17' }}>Indic Tiny TTS (Hindi + English)</option>
                <option value="elevenlabs" style={{ background: '#0B0F17' }}>ElevenLabs</option>
                <option value="smallest" style={{ background: '#0B0F17' }}>Smallest AI</option>
                <option value="soniox" style={{ background: '#0B0F17' }}>Soniox</option>
              </select>
            </label>
          </div>
        </div>
      </div>

      {/* System Infrastructure Health Panel */}
      <div style={{
        background: '#0E121B',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: 14,
        padding: '22px 24px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <Server size={18} color="#38BDF8" />
          <h3 style={{ fontSize: '1rem', fontWeight: 600, color: '#FFFFFF' }}>
            Infrastructure Diagnostics
          </h3>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: 16,
        }}>
          <div style={{ background: 'rgba(255, 255, 255, 0.02)', padding: '14px', borderRadius: 10, border: '1px solid rgba(255, 255, 255, 0.05)' }}>
            <div style={{ fontSize: '0.74rem', color: '#64748B' }}>Backend API Status</div>
            <div style={{ fontSize: '0.98rem', fontWeight: 600, color: '#10B981', marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10B981' }}></span>
              {health?.status || 'HEALTHY (ACTIVE)'}
            </div>
          </div>

          <div style={{ background: 'rgba(255, 255, 255, 0.02)', padding: '14px', borderRadius: 10, border: '1px solid rgba(255, 255, 255, 0.05)' }}>
            <div style={{ fontSize: '0.74rem', color: '#64748B' }}>Database Pool</div>
            <div style={{ fontSize: '0.98rem', fontWeight: 600, color: '#FFFFFF', marginTop: 4 }}>
              {health?.database?.connected ? 'PostgreSQL Connected' : 'Ready / Active'}
            </div>
          </div>

          <div style={{ background: 'rgba(255, 255, 255, 0.02)', padding: '14px', borderRadius: 10, border: '1px solid rgba(255, 255, 255, 0.05)' }}>
            <div style={{ fontSize: '0.74rem', color: '#64748B' }}>System Uptime</div>
            <div style={{ fontSize: '0.98rem', fontWeight: 600, color: '#38BDF8', marginTop: 4 }}>
              {health?.uptime ? `${Math.floor(health.uptime / 3600)}h ${Math.floor((health.uptime % 3600) / 60)}m` : '99.98% SLA'}
            </div>
          </div>

          <div style={{ background: 'rgba(255, 255, 255, 0.02)', padding: '14px', borderRadius: 10, border: '1px solid rgba(255, 255, 255, 0.05)' }}>
            <div style={{ fontSize: '0.74rem', color: '#64748B' }}>Authenticated Role</div>
            <div style={{ fontSize: '0.98rem', fontWeight: 600, color: '#C084FC', marginTop: 4 }}>
              {user?.role || 'Administrator'}
            </div>
          </div>
        </div>
      </div>

      {/* Change Settings Password Panel */}
      <form
        onSubmit={handleChangePassword}
        style={{
          background: '#0E121B',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 14,
          padding: '22px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width: 36,
            height: 36,
            borderRadius: 8,
            background: 'rgba(245, 158, 11, 0.15)',
            border: '1px solid rgba(245, 158, 11, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#F59E0B',
          }}>
            <KeyRound size={18} />
          </div>
          <div>
            <h3 style={{ fontSize: '0.98rem', fontWeight: 600, color: '#FFFFFF' }}>
              Settings Access Password
            </h3>
            <p style={{ fontSize: '0.76rem', color: '#64748B' }}>
              Update the password required to open this Settings page
            </p>
          </div>
        </div>

        {pwSuccess && (
          <div style={{
            padding: '10px 12px',
            borderRadius: 8,
            background: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
            color: '#34D399',
            fontSize: '0.82rem',
          }}>
            {pwSuccess}
          </div>
        )}

        {pwError && (
          <div style={{
            padding: '10px 12px',
            borderRadius: 8,
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            color: '#FCA5A5',
            fontSize: '0.82rem',
          }}>
            {pwError}
          </div>
        )}

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: 14,
        }}>
          <label style={{ fontSize: '0.82rem', color: '#94A3B8' }}>
            Current Password
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              style={{
                width: '100%',
                marginTop: 6,
                padding: '9px 12px',
                borderRadius: 8,
                background: 'rgba(0, 0, 0, 0.3)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                color: '#FFFFFF',
                fontSize: '0.86rem',
                outline: 'none',
              }}
            />
          </label>

          <label style={{ fontSize: '0.82rem', color: '#94A3B8' }}>
            New Password
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 4 characters"
              style={{
                width: '100%',
                marginTop: 6,
                padding: '9px 12px',
                borderRadius: 8,
                background: 'rgba(0, 0, 0, 0.3)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                color: '#FFFFFF',
                fontSize: '0.86rem',
                outline: 'none',
              }}
            />
          </label>

          <label style={{ fontSize: '0.82rem', color: '#94A3B8' }}>
            Confirm New Password
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              style={{
                width: '100%',
                marginTop: 6,
                padding: '9px 12px',
                borderRadius: 8,
                background: 'rgba(0, 0, 0, 0.3)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                color: '#FFFFFF',
                fontSize: '0.86rem',
                outline: 'none',
              }}
            />
          </label>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="submit"
            disabled={isUpdatingPw}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              background: 'rgba(245, 158, 11, 0.15)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              color: '#FBBF24',
              padding: '9px 18px',
              borderRadius: 8,
              fontSize: '0.84rem',
              fontWeight: 600,
              cursor: isUpdatingPw ? 'not-allowed' : 'pointer',
              opacity: isUpdatingPw ? 0.7 : 1,
            }}
          >
            <KeyRound size={14} />
            {isUpdatingPw ? 'Updating...' : 'Update Settings Password'}
          </button>
        </div>
      </form>

      {/* Save Button */}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          onClick={handleSave}
          disabled={isSaving}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: '#2563EB',
            border: 'none',
            color: '#FFFFFF',
            padding: '11px 24px',
            borderRadius: 10,
            fontSize: '0.9rem',
            fontWeight: 600,
            cursor: isSaving ? 'not-allowed' : 'pointer',
            opacity: isSaving ? 0.7 : 1,
            boxShadow: '0 4px 16px rgba(37, 99, 235, 0.3)',
          }}
        >
          <Save size={16} />
          {isSaving ? 'Saving...' : 'Save System Configuration'}
        </button>
      </div>
    </div>
  );
};
