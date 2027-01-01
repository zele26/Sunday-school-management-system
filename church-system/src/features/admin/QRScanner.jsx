'use client';

// src/features/admin/QRScanner.jsx
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { motion, AnimatePresence } from 'framer-motion';
import confetti from 'canvas-confetti';
import {
  QrCode,
  Play,
  Square,
  Clock,
  Search,
  BookOpen,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Volume2,
  VolumeX,
  Upload,
  Camera,
  RefreshCw,
  Sparkles,
  Users,
  Check,
  X,
  ShieldCheck,
  ChevronDown,
  Info,
  Layers,
  ArrowRight,
  Sun,
  Moon,
  Globe,
  Building,
  GraduationCap,
  FlipHorizontal,
  Zap,
  Download,
  Trash2,
  Lock,
  Calendar,
  Languages,
  UserCheck,
  UserX,
  XCircle,
  Flashlight,
  Wifi,
  WifiOff,
  ZoomIn,
  CloudUpload,
} from 'lucide-react';
import { apiFetch } from '../../api/apiClient';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { formatGradeAmharic } from '../../constants/registrationOptions';
import { getEthiopianLocalDateString } from '../../utils/ethiopianDate';
import { toast } from '../../utils/toast';
import { useLanguage } from '../../hooks/useLanguage';
import { subscribePwaInstallAvailable, triggerPwaInstall } from '../../components/PwaManager';

// ------------------------------------------------------------------
// Shared AudioContext & Haptic feedback generator (0ms latency, never leaks AudioContexts)
// ------------------------------------------------------------------
let sharedAudioCtx = null;
const getSharedAudioContext = () => {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
};

const playFeedback = (type = 'success', soundEnabled = true) => {
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    if (type === 'success') {
      navigator.vibrate(55);
    } else if (type === 'warning') {
      navigator.vibrate([50, 35, 50]);
    } else {
      navigator.vibrate([110, 50, 110]);
    }
  }

  if (!soundEnabled) return;
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(920, ctx.currentTime);
      osc.frequency.setValueAtTime(1320, ctx.currentTime + 0.06);
      gain.gain.setValueAtTime(0.24, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.16);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.16);
    } else if (type === 'warning') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.2);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.24);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.24);
    }
  } catch (e) {}
};

// ------------------------------------------------------------------
// Instant client-side QR token extractor & roster indexer (enables <50ms optimistic scans + offline mode)
// ------------------------------------------------------------------
const OFFLINE_QUEUE_STORAGE_KEY = 'qr_offline_scan_queue_v1';

const extractLookupKeysFromQr = (rawText) => {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return [];
  let core = trimmed;

  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object') {
      core =
        parsed.studentId ||
        parsed.qrCode ||
        parsed.id ||
        parsed.userId ||
        parsed.phone ||
        parsed.studentPhone ||
        parsed.certificateNumber ||
        trimmed;
    }
  } catch {}

  if (trimmed.includes('http://') || trimmed.includes('https://') || trimmed.includes('verify') || trimmed.includes('certificates')) {
    try {
      const urlStr = trimmed.startsWith('http') ? trimmed : `http://localhost/${trimmed.replace(/^\/+/, '')}`;
      const urlObj = new URL(urlStr);
      const qId =
        urlObj.searchParams.get('id') ||
        urlObj.searchParams.get('studentId') ||
        urlObj.searchParams.get('certificateNumber') ||
        urlObj.searchParams.get('certNumber') ||
        urlObj.searchParams.get('code') ||
        urlObj.searchParams.get('token') ||
        urlObj.searchParams.get('phone');
      if (qId) {
        core = qId.trim();
      } else {
        const parts = urlObj.pathname.split('/').filter(Boolean);
        if (parts.length > 0) core = parts[parts.length - 1].trim();
      }
    } catch {}
  }

  const keys = new Set();
  const addKey = (v) => {
    if (!v) return;
    const norm = String(v).trim().toLowerCase();
    if (norm) keys.add(norm);
  };
  addKey(core);
  addKey(trimmed);

  const digits = String(core).replace(/\D/g, '');
  if (digits.length >= 9) {
    addKey(digits.slice(-9));
  }
  return Array.from(keys);
};

const buildLocalRosterIndex = (rosterList) => {
  const map = new Map();
  if (!Array.isArray(rosterList)) return map;
  for (const row of rosterList) {
    const register = (v) => {
      if (!v) return;
      const norm = String(v).trim().toLowerCase();
      if (norm) map.set(norm, row);
    };
    register(row.studentId);
    register(row.code);
    register(row.qrCode);
    register(row.registrationNumber);
    if (row.phone) {
      register(row.phone);
      const digits = String(row.phone).replace(/\D/g, '');
      if (digits.length >= 9) register(digits.slice(-9));
    }
  }
  return map;
};

const predictAttendanceStatusLocally = (session) => {
  if (!session?.startTime) return 'Present';
  const [sh, sm] = String(session.startTime).split(':').map(Number);
  if (Number.isNaN(sh) || Number.isNaN(sm)) return 'Present';
  const lateThreshold = Number(session.lateThresholdMinutes) >= 0 ? Number(session.lateThresholdMinutes) : 15;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Addis_Ababa',
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(new Date());
    const get = (t) => parts.find((p) => p.type === t)?.value;
    const todayEth = `${get('year')}-${get('month')}-${get('day')}`;
    const totalMin = parseInt(get('hour') || '0', 10) * 60 + parseInt(get('minute') || '0', 10);
    if (session.sessionDate === todayEth) {
      return totalMin > sh * 60 + sm + lateThreshold ? 'Late' : 'Present';
    }
    if (session.sessionDate < todayEth) return 'Late';
  } catch {}
  return 'Present';
};

const loadOfflineQueue = () => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveOfflineQueue = (queue) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(queue));
  } catch {}
};

const QRScanner = () => {
  const langCtx = useLanguage();
  const [lang, setLang] = useState(langCtx?.isAmharic === false ? 'en' : 'am');
  const isAm = lang === 'am';

  const [activeTab, setActiveTab] = useState('camera'); // 'camera' | 'file'
  const [isScanning, setIsScanning] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [facingMode, setFacingMode] = useState('environment'); // 'environment' | 'user'

  // Hardware low-light & zoom controls + instant visual feedback
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomRange, setZoomRange] = useState(null); // { min, max, step }
  const [zoomLevel, setZoomLevel] = useState(1);
  const [lowLightBoost, setLowLightBoost] = useState(false);
  const [scanFlash, setScanFlash] = useState(null); // 'success' | 'warning' | 'error' | null

  // Offline / weak-internet resilience & local instant roster cache
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [pendingQueueCount, setPendingQueueCount] = useState(() => loadOfflineQueue().length);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [cachedRosterCount, setCachedRosterCount] = useState(0);
  const [canInstallPwa, setCanInstallPwa] = useState(false);

  useEffect(() => subscribePwaInstallAvailable(setCanInstallPwa), []);

  // =========================================================================
  // 🌟 SESSION-FIRST ARCHITECTURE: TODAY'S AUTHORIZED SESSIONS
  // =========================================================================
  const [todaySessions, setTodaySessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [selectedSession, setSelectedSession] = useState(null);
  const [isStartingSession, setIsStartingSession] = useState(false);
  const [isClosingSession, setIsClosingSession] = useState(false);
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [showRosterModal, setShowRosterModal] = useState(false);
  const [sessionRoster, setSessionRoster] = useState([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterStatusFilter, setRosterStatusFilter] = useState('all');
  const [updatingRosterId, setUpdatingRosterId] = useState(null);
  const [isBulkMarkingRoster, setIsBulkMarkingRoster] = useState(false);
  const [excusePromptStudent, setExcusePromptStudent] = useState(null);
  const [excuseReasonDraft, setExcuseReasonDraft] = useState('');
  const [manualMode, setManualMode] = useState(false);

  // Manual session configuration (Fallback mode)
  const [studentTypeFilter, setStudentTypeFilter] = useState('regular');
  const [gradeFilter, setGradeFilter] = useState('');
  const [shiftFilter, setShiftFilter] = useState('weekend');
  const [courses, setCourses] = useState([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');

  // Manual student search
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);

  // Search students by name, ID, or phone:
  // 1) In Session Mode: 0ms instant search over the active session's cached roster (works offline & for teachers!)
  // 2) Fallback / Supplement (when online): calls teacher+admin authorized /api/education/attendance/students/search
  useEffect(() => {
    const q = searchTerm.trim();
    if (!q || q.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    const qLower = q.toLowerCase();
    const tokens = qLower.split(/\s+/).filter(Boolean);
    const qDigits = q.replace(/\D/g, '');
    const isPureDigits = /^\d+$/.test(q);
    // 1–5 pure digits (e.g. "0001", "0116", "42") => STRICTLY match Student ID / Registration Number ending (never phone numbers!)
    const isIdDigitsQuery = isPureDigits && q.length >= 1 && q.length <= 5;
    // 7+ digits => Student's own phone number search
    const isPhoneQuery = !isIdDigitsQuery && /^[\d\s+\-()]+$/.test(q) && qDigits.length >= 7;

    const qTrimmedZeros = isIdDigitsQuery ? q.replace(/^0+/, '') || '0' : '';
    const idSuffixRx = isIdDigitsQuery
      ? new RegExp(`(?:^|[-_\\s/])0*${qTrimmedZeros}$`, 'i')
      : null;
    const idExactEndRx = isIdDigitsQuery ? new RegExp(`${q}$`, 'i') : null;
    const qPhoneCore = isPhoneQuery
      ? qDigits.startsWith('251')
        ? qDigits.slice(3)
        : qDigits.startsWith('0')
          ? qDigits.slice(1)
          : qDigits
      : '';

    const rankMatch = (codeVal) => {
      const code = String(codeVal || '').trim().toLowerCase();
      if (code === qLower) return 0;
      if (idExactEndRx && idExactEndRx.test(code)) return 1;
      if (idSuffixRx && idSuffixRx.test(code)) return 2;
      if (code.includes(qLower)) return 3;
      return 4;
    };

    // Instant local match against active session roster (0ms, works offline):
    // - 2–5 digits: ONLY match studentId suffix (never registrationNumber or phone!)
    // - 7+ digits: ONLY match student's own phone number ending
    // - Text / Full ID: match name or studentId
    const localMatches = (!manualMode && Array.isArray(sessionRoster) && sessionRoster.length > 0)
      ? sessionRoster
          .filter((r) => {
            const code = String(r.code || '');
            if (isIdDigitsQuery) {
              return (
                (idExactEndRx && idExactEndRx.test(code)) ||
                (idSuffixRx && idSuffixRx.test(code))
              );
            }
            if (isPhoneQuery) {
              const rPhoneDigits = String(r.phone || '').replace(/\D/g, '');
              return Boolean(qPhoneCore && rPhoneDigits.endsWith(qPhoneCore));
            }
            const haystack = `${r.name || ''} ${code} ${r.grade || ''}`.toLowerCase();
            return tokens.every((t) => haystack.includes(t));
          })
          .sort((a, b) => rankMatch(a.code) - rankMatch(b.code))
          .slice(0, 8)
          .map((r) => ({
            _id: r.studentId,
            studentId: r.code || '',
            phone: r.phone || '',
            fullName: r.name || '',
            grade: r.grade || '',
            statusInSession: r.status || 'Not Scanned Yet',
            fromRoster: true,
          }))
      : [];

    if (localMatches.length > 0) {
      setSearchResults(localMatches);
    }

    // If offline or we already have plenty of exact session matches, no network trip needed
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || (!manualMode && localMatches.length >= 6)) {
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await apiFetch(`/api/education/attendance/students/search?q=${encodeURIComponent(q)}&limit=8`);
        if (!cancelled && res.ok) {
          const payload = await res.json();
          const remoteList = Array.isArray(payload) ? payload : payload.data || payload.students || [];
          const seenIds = new Set(localMatches.map((m) => String(m._id)));
          const merged = [...localMatches];
          for (const s of remoteList) {
            if (seenIds.has(String(s._id))) continue;
            seenIds.add(String(s._id));
            merged.push({
              ...s,
              fullName: [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ').trim(),
              fromRoster: false,
            });
          }
          if (isIdDigitsQuery) {
            merged.sort((a, b) => rankMatch(a.studentId) - rankMatch(b.studentId));
          }
          setSearchResults(merged.slice(0, 8));
        } else if (!cancelled && localMatches.length === 0) {
          setSearchResults([]);
        }
      } catch {
        if (!cancelled && localMatches.length === 0) {
          setSearchResults([]);
        }
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchTerm, sessionRoster, manualMode]);

  const handleManualStudentCheckIn = async (student, status = 'Present') => {
    setSearchTerm('');
    setSearchResults([]);
    const displayName =
      student.fullName ||
      [student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ').trim() ||
      student.name ||
      '';
    await processAttendanceRecord(
      {
        studentId: student._id,
        qrCode: student.studentId || student._id,
        firstName: student.firstName || displayName.split(' ')[0] || '',
        lastName: student.lastName || displayName.split(' ').slice(1).join(' ') || '',
        name: displayName,
        grade: student.grade || student.batch,
        status,
        isManual: true,
      },
      true
    );
  };

  // Live session scanned list & stats
  const [recentScans, setRecentScans] = useState([]);
  const [lastScannedStudent, setLastScannedStudent] = useState(null);

  // Cooldown, instant local index & background sync refs
  const html5QrCodeRef = useRef(null);
  const videoTrackRef = useRef(null);
  const recentCodeTimesRef = useRef(new Map()); // per-QR cooldown (lets you scan different students immediately!)
  const rosterIndexRef = useRef(new Map()); // O(1) instant local lookup for <20ms check-in
  const markedStudentIdsRef = useRef(new Set()); // tracks locally-marked students for instant duplicate feedback
  const syncQueueRef = useRef(loadOfflineQueue());
  const isFlushingQueueRef = useRef(false);
  const flashTimerRef = useRef(null);
  const fileInputRef = useRef(null);
  const selectedSessionRef = useRef(selectedSession);
  const manualModeRef = useRef(manualMode);
  const soundEnabledRef = useRef(soundEnabled);

  const triggerScanFlash = useCallback((type) => {
    setScanFlash(type);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setScanFlash(null), 320);
  }, []);

  useEffect(() => {
    selectedSessionRef.current = selectedSession;
  }, [selectedSession]);

  useEffect(() => {
    manualModeRef.current = manualMode;
  }, [manualMode]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Load Today's Authorized Sessions (with offline localStorage cache + background roster pre-warm!)
  const fetchTodaySessions = useCallback(async () => {
    setSessionsLoading(true);
    const cacheKey = `qr_today_sessions_${getEthiopianLocalDateString()}`;

    const applySessionList = (list) => {
      setTodaySessions(list);
      if (list.length > 0) {
        const openSess = list.find((s) => s.status === 'open');
        const scheduledSess = list.find((s) => s.status === 'scheduled');
        const target = openSess || scheduledSess || list[0];
        setSelectedSessionId((prev) => (prev && list.some((s) => s._id === prev) ? prev : target._id));
        setSelectedSession((prev) => (prev && list.some((s) => s._id === prev._id) ? list.find((s) => s._id === prev._id) : target));
      }
    };

    // 1. Immediately hydrate from today's offline cache so installed PWA opens with 0ms delay even with zero internet
    try {
      const cachedRaw = window.localStorage.getItem(cacheKey);
      if (cachedRaw) {
        const cachedList = JSON.parse(cachedRaw);
        if (Array.isArray(cachedList) && cachedList.length > 0) {
          applySessionList(cachedList);
          setSessionsLoading(false);
        }
      }
    } catch {}

    // 2. Refresh from server & pre-warm ALL today's rosters for offline scanning
    try {
      const res = await apiFetch('/api/education/attendance/sessions/today');
      if (res.ok) {
        const data = await res.json();
        const list = data.sessions || [];
        try {
          window.localStorage.setItem(cacheKey, JSON.stringify(list));
        } catch {}
        applySessionList(list);

        // Background pre-cache rosters for up to 6 active sessions today so offline scanning works for every class
        list
          .filter((s) => s.status !== 'cancelled')
          .slice(0, 6)
          .forEach((s) => {
            apiFetch(`/api/education/attendance/sessions/${s._id}/live-roster`)
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => {
                if (d?.roster) {
                  try {
                    window.localStorage.setItem(`qr_roster_cache_${s._id}`, JSON.stringify(d.roster));
                  } catch {}
                }
              })
              .catch(() => {});
          });
      }
    } catch (err) {
      console.warn('Using cached sessions (offline or weak network):', err);
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTodaySessions();
  }, [fetchTodaySessions]);

  // Update selected session object when ID changes & hydrate live scanned stream from server
  useEffect(() => {
    if (selectedSessionId && todaySessions.length > 0) {
      const found = todaySessions.find((s) => s._id === selectedSessionId);
      if (found) setSelectedSession(found);
    }
  }, [selectedSessionId, todaySessions]);

  useEffect(() => {
    let active = true;

    const applyRosterToLocalIndex = (rosterList) => {
      rosterIndexRef.current = buildLocalRosterIndex(rosterList);
      setCachedRosterCount(rosterList.length);
      const markedSet = new Set();
      rosterList.forEach((s) => {
        if (['Present', 'Late', 'Excused'].includes(s.status) && s.studentId) {
          markedSet.add(String(s.studentId));
        }
      });
      // Preserve any queued offline scans for this session as locally marked
      syncQueueRef.current.forEach((q) => {
        if (q.sessionId === selectedSessionId && q.studentId) {
          markedSet.add(String(q.studentId));
        }
      });
      markedStudentIdsRef.current = markedSet;
    };

    const hydrateStream = async () => {
      if (!selectedSessionId || manualMode) return;

      // 1. Instantly restore cached roster from localStorage so scanning works immediately even on weak/offline internet
      try {
        const cachedRaw = window.localStorage.getItem(`qr_roster_cache_${selectedSessionId}`);
        if (cachedRaw) {
          const cachedList = JSON.parse(cachedRaw);
          if (Array.isArray(cachedList) && cachedList.length > 0 && active) {
            applyRosterToLocalIndex(cachedList);
          }
        }
      } catch {}

      // 2. Refresh authoritative roster from server in background
      try {
        const res = await apiFetch(`/api/education/attendance/sessions/${selectedSessionId}/live-roster`);
        if (!res.ok || !active) return;
        const data = await res.json();
        const rosterList = data.roster || [];
        try {
          window.localStorage.setItem(`qr_roster_cache_${selectedSessionId}`, JSON.stringify(rosterList));
        } catch {}
        if (!active) return;
        applyRosterToLocalIndex(rosterList);

        const scanned = rosterList
          .filter((s) => ['Present', 'Late', 'Excused'].includes(s.status))
          .sort((a, b) => new Date(b.scannedAt || 0) - new Date(a.scannedAt || 0))
          .map((s) => ({
            id: s.studentId,
            name: s.name,
            grade: s.grade,
            studentId: s.code || '',
            photoUrl: s.photoUrl || '',
            phone: s.phone || '',
            timestamp: s.scannedAt
              ? new Date(s.scannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
              : '—',
            status: s.status,
            alreadyRecorded: false,
            isMismatch: false,
            syncState: 'synced',
          }));
        if (active) setRecentScans(scanned);
      } catch {}
    };
    hydrateStream();
    return () => {
      active = false;
    };
  }, [selectedSessionId, manualMode]);

  // Persistent Background Sync Queue (auto-flushes on weak/restored internet)
  const flushSyncQueue = useCallback(async () => {
    if (isFlushingQueueRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (!syncQueueRef.current || syncQueueRef.current.length === 0) return;

    isFlushingQueueRef.current = true;
    setIsSyncingQueue(true);

    try {
      while (syncQueueRef.current.length > 0) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) break;
        const item = syncQueueRef.current[0];

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 9000);

        try {
          const res = await apiFetch(`/api/education/attendance/sessions/${item.sessionId}/scan`, {
            method: 'POST',
            signal: controller.signal,
            body: JSON.stringify({
              qrCode: item.qrCode,
              studentId: item.studentId,
              studentName: item.studentName,
              status: item.explicitStatus,
              isManual: Boolean(item.isManual),
              scannedAt: item.scannedAt,
              offlineQueued: true,
            }),
          });
          clearTimeout(timeoutId);

          const data = await res.json().catch(() => ({}));

          // Remove from queue on success OR definitive 4xx business rejection (e.g. wrong class/shift)
          if (res.ok || (res.status >= 400 && res.status < 500)) {
            syncQueueRef.current = syncQueueRef.current.slice(1);
            saveOfflineQueue(syncQueueRef.current);
            setPendingQueueCount(syncQueueRef.current.length);

            if (res.ok && data.success) {
              if (data.sessionStats && selectedSessionRef.current?._id === item.sessionId) {
                const updatedSession = {
                  ...selectedSessionRef.current,
                  status: selectedSessionRef.current.status === 'scheduled' ? 'open' : selectedSessionRef.current.status,
                  stats: data.sessionStats,
                };
                setSelectedSession(updatedSession);
                selectedSessionRef.current = updatedSession;
                setTodaySessions((prev) => prev.map((s) => (s._id === updatedSession._id ? updatedSession : s)));
              }
              const resolvedId = data.student?.id || item.studentId;
              setRecentScans((prev) =>
                prev.map((row) =>
                  row.id === resolvedId || (item.studentId && row.id === item.studentId)
                    ? { ...row, status: data.attendanceStatus || row.status, syncState: 'synced' }
                    : row
                )
              );
            } else if (!res.ok) {
              // Business rejection (e.g., class_mismatch / shift_mismatch / too_early)
              playFeedback(data.status === 'too_early' ? 'warning' : 'error', soundEnabledRef.current);
              triggerScanFlash('error');
              toast.error(data.message || (isAm ? 'ተገኝነት ውድቅ ተደርጓል' : 'Attendance rejected'));
              if (item.studentId) {
                markedStudentIdsRef.current.delete(String(item.studentId));
                setRecentScans((prev) => prev.filter((row) => row.id !== item.studentId));
              }
              setLastScannedStudent({
                id: data.student?.id || item.studentId || 'ID',
                name: data.student?.name || item.studentName || (isAm ? 'ያልታወቀ ተማሪ' : 'Unmatched Student'),
                grade: data.student?.enrolledGrade || (isAm ? 'ሌላ ክፍል' : 'Other Grade'),
                studentId: data.student?.studentId || '',
                photoUrl: data.student?.photoUrl || '',
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
                status: data.status === 'class_mismatch' ? 'Class Mismatch' : data.status === 'too_early' ? 'Too Early' : 'Rejected',
                isMismatch: true,
                message: data.message || (isAm ? 'ተገኝነት ውድቅ ተደርጓል' : 'Attendance rejected'),
              });
            }
          } else {
            // 5xx transient server error -> keep in queue and retry later
            break;
          }
        } catch (netErr) {
          clearTimeout(timeoutId);
          // Network offline or timeout -> pause flushing and auto-retry when connection stabilizes
          break;
        }
      }
    } finally {
      isFlushingQueueRef.current = false;
      setIsSyncingQueue(false);
    }
  }, [isAm, triggerScanFlash]);

  // Listen for online/offline events & periodically retry any queued weak-internet scans
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      flushSyncQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    const retryInterval = setInterval(() => {
      if (syncQueueRef.current.length > 0 && navigator.onLine) {
        flushSyncQueue();
      }
    }, 6000);
    // Flush any leftover scans from a previous session on mount
    if (syncQueueRef.current.length > 0 && navigator.onLine) {
      flushSyncQueue();
    }
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(retryInterval);
    };
  }, [flushSyncQueue]);

  // Load courses for fallback mode
  useEffect(() => {
    const fetchCourses = async () => {
      try {
        const res = await apiFetch('/api/education/courses');
        if (res.ok) {
          const data = await res.json();
          setCourses(Array.isArray(data) ? data : data.courses || []);
        }
      } catch (err) {}
    };
    fetchCourses();
  }, []);

  // Format Ethiopian / English Grade title
  const getGradeTitle = (gradeVal) => {
    if (!gradeVal) return '';
    return formatGradeAmharic(gradeVal);
  };

  // Start Attendance Session
  const handleStartSession = async () => {
    if (!selectedSession) return;
    setIsStartingSession(true);
    try {
      const res = await apiFetch(`/api/education/attendance/sessions/${selectedSession._id}/start`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(
          isAm
            ? `የ${formatGradeAmharic(selectedSession.grade)} ተገኝነት ክፍለ-ጊዜ ተጀምሯል!`
            : `Attendance session for ${selectedSession.grade} is now OPEN!`
        );
        playFeedback('success', soundEnabled);
        await fetchTodaySessions();
        startCamera();
      } else {
        toast.error(data.message || (isAm ? 'ክፍለ-ጊዜውን መክፈት አልተቻለም' : 'Could not start session'));
        playFeedback('error', soundEnabled);
      }
    } catch (err) {
      toast.error(isAm ? 'የኔትወርክ ስህተት ተፈጥሯል' : 'Network error');
    } finally {
      setIsStartingSession(false);
    }
  };

  // Close Attendance Session (Auto-Marks Absent for remaining)
  const handleCloseSession = async () => {
    if (!selectedSession) return;
    setIsClosingSession(true);
    try {
      const res = await apiFetch(`/api/education/attendance/sessions/${selectedSession._id}/close`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setShowCloseModal(false);
        stopCamera();
        toast.success(
          data.message ||
            (isAm
              ? `ክፍለ-ጊዜው ተዘግቷል! ${data.summary?.markedAbsent || 0} ያልተገኙ ተማሪዎች 'አልተገኘም' ተብለዋል።`
              : `Session closed! ${data.summary?.markedAbsent || 0} unscanned students marked Absent.`)
        );
        playFeedback('success', soundEnabled);
        try {
          confetti({ particleCount: 60, spread: 70, origin: { y: 0.6 } });
        } catch (e) {}
        await fetchTodaySessions();
      } else {
        toast.error(data.message || (isAm ? 'ክፍለ-ጊዜውን መዝጋት አልተቻለም' : 'Could not close session'));
        playFeedback('error', soundEnabled);
      }
    } catch (err) {
      toast.error(isAm ? 'የኔትወርክ ስህተት ተፈጥሯል' : 'Network error');
    } finally {
      setIsClosingSession(false);
    }
  };

  // Fetch Live Session Roster
  const handleOpenRoster = async () => {
    if (!selectedSession) return;
    setShowRosterModal(true);
    setRosterSearch('');
    setRosterStatusFilter('all');
    setRosterLoading(true);
    try {
      const res = await apiFetch(`/api/education/attendance/sessions/${selectedSession._id}/live-roster`);
      if (res.ok) {
        const data = await res.json();
        setSessionRoster(data.roster || []);
      }
    } catch (err) {
      toast.error(isAm ? 'ሮስተር መጫን አልተቻለም' : 'Could not load roster');
    } finally {
      setRosterLoading(false);
    }
  };

  // One-tap mark student directly inside Live Roster modal
  const handleRosterQuickMark = async (student, status, excuseReason = '') => {
    if (!selectedSession) return;
    setUpdatingRosterId(student.studentId);
    try {
      const res = await apiFetch(`/api/education/attendance/sessions/${selectedSession._id}/scan`, {
        method: 'POST',
        body: JSON.stringify({
          studentId: student.studentId,
          qrCode: student.code || student.studentId,
          studentName: student.name,
          status,
          excuseReason,
          isManual: true,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        playFeedback('success', soundEnabled);
        toast.success(data.message || `${student.name} → ${status}`);
        setSessionRoster((prev) =>
          prev.map((row) =>
            row.studentId === student.studentId
              ? { ...row, status, excuseReason: excuseReason || row.excuseReason, scannedAt: new Date().toISOString() }
              : row
          )
        );
        if (data.sessionStats) {
          const updatedSess = { ...selectedSession, status: selectedSession.status === 'scheduled' ? 'open' : selectedSession.status, stats: data.sessionStats };
          setSelectedSession(updatedSess);
          selectedSessionRef.current = updatedSess;
          setTodaySessions((prev) => prev.map((s) => (s._id === updatedSess._id ? updatedSess : s)));
        }
        if (['Present', 'Late', 'Excused'].includes(status)) {
          const scanItem = {
            id: student.studentId,
            name: student.name,
            grade: student.grade || selectedSession.grade,
            studentId: student.code || '',
            photoUrl: student.photoUrl || '',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            status,
            alreadyRecorded: false,
            isMismatch: false,
          };
          setRecentScans((prev) => [scanItem, ...prev.filter((x) => x.id !== student.studentId).slice(0, 49)]);
        } else {
          setRecentScans((prev) => prev.filter((x) => x.id !== student.studentId));
        }
      } else {
        playFeedback('error', soundEnabled);
        toast.error(data.message || (isAm ? 'ሁኔታውን ማስተካከል አልተቻለም' : 'Could not update status'));
      }
    } catch (err) {
      playFeedback('error', soundEnabled);
      toast.error(isAm ? 'የኔትወርክ ስህተት አጋጥሟል' : 'Network error');
    } finally {
      setUpdatingRosterId(null);
    }
  };

  // Bulk mark all remaining (not yet arrived) students in this session
  const handleRosterBulkMarkUnmarked = async (status) => {
    if (!selectedSession) return;
    const pendingCount = sessionRoster.filter((s) => s.status === 'Not Scanned Yet').length;
    if (pendingCount === 0) {
      toast.info(isAm ? 'ሁሉም ተማሪዎች ቀድመው ተመዝግበዋል' : 'All students are already marked');
      return;
    }
    const labelAm = status === 'Present' ? 'ተገኝቷል' : status === 'Excused' ? 'በፈቃድ' : 'ቀሪ';
    if (
      !window.confirm(
        isAm
          ? `ያልተመዘገቡ ${pendingCount} ተማሪዎችን በአንድ ጊዜ «${labelAm}» ብለው መመዝገብ እርግጠኛ ነዎት?`
          : `Mark all ${pendingCount} remaining unmarked students as ${status}?`
      )
    ) {
      return;
    }
    setIsBulkMarkingRoster(true);
    try {
      const res = await apiFetch(`/api/education/attendance/sessions/${selectedSession._id}/bulk-mark`, {
        method: 'POST',
        body: JSON.stringify({ status, onlyUnmarked: true }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        playFeedback('success', soundEnabled);
        toast.success(data.message || `${data.totalAffected || pendingCount} students marked ${status}`);
        setSessionRoster((prev) =>
          prev.map((row) => (row.status === 'Not Scanned Yet' ? { ...row, status } : row))
        );
        if (data.sessionStats) {
          const updatedSess = { ...selectedSession, stats: data.sessionStats };
          setSelectedSession(updatedSess);
          selectedSessionRef.current = updatedSess;
          setTodaySessions((prev) => prev.map((s) => (s._id === updatedSess._id ? updatedSess : s)));
        }
      } else {
        toast.error(data.message || (isAm ? 'የቡድን ምዝገባው አልተሳካም' : 'Bulk mark failed'));
      }
    } catch {
      toast.error(isAm ? 'የኔትወርክ ስህተት አጋጥሟል' : 'Network error');
    } finally {
      setIsBulkMarkingRoster(false);
    }
  };

  const rosterStatusCounts = useMemo(() => {
    const counts = { all: sessionRoster.length, unscanned: 0, Present: 0, Late: 0, Excused: 0, Absent: 0 };
    sessionRoster.forEach((s) => {
      if (s.status === 'Not Scanned Yet') counts.unscanned++;
      else if (counts[s.status] !== undefined) counts[s.status]++;
    });
    return counts;
  }, [sessionRoster]);

  const filteredSessionRoster = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    const isIdDigits = /^\d{1,5}$/.test(q);
    const trimmedZeros = isIdDigits ? q.replace(/^0+/, '') || '0' : '';
    const suffixRx = isIdDigits ? new RegExp(`(?:^|[-_\\s/])0*${trimmedZeros}$`, 'i') : null;
    const exactEndRx = isIdDigits ? new RegExp(`${q}$`, 'i') : null;

    const list = sessionRoster.filter((s) => {
      const matchesStatus =
        rosterStatusFilter === 'all' ||
        (rosterStatusFilter === 'unscanned'
          ? s.status === 'Not Scanned Yet'
          : s.status === rosterStatusFilter);
      if (!q) return matchesStatus;
      if (isIdDigits) {
        const code = String(s.code || '');
        const hit =
          (exactEndRx && exactEndRx.test(code)) ||
          (suffixRx && suffixRx.test(code));
        return matchesStatus && Boolean(hit);
      }
      const matchesSearch =
        s.name?.toLowerCase().includes(q) ||
        s.code?.toLowerCase().includes(q) ||
        s.phone?.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });

    if (isIdDigits && exactEndRx) {
      return [...list].sort((a, b) => {
        const aHit = exactEndRx.test(String(a.code || '')) ? 0 : 1;
        const bHit = exactEndRx.test(String(b.code || '')) ? 0 : 1;
        return aHit - bHit;
      });
    }
    return list;
  }, [sessionRoster, rosterSearch, rosterStatusFilter]);

  // Process Attendance Record (Session Mode or Fallback)
  const processAttendanceRecord = async (payload, isManual = false) => {
    const currentSession = selectedSessionRef.current || selectedSession;
    const isManualMode = manualModeRef.current ?? manualMode;
    const isSound = soundEnabledRef.current ?? soundEnabled;

    // 1. Session-Driven Attendance (Primary — Instant Optimistic Local Match + Background Sync Queue!)
    if (!isManualMode && currentSession) {
      if (currentSession.status === 'closed' && !isManual) {
        toast.error(
          isAm
            ? 'ይህ ክፍለ-ጊዜ ተዘግቷል። ተጨማሪ ተገኝነት መመዝገብ አይቻልም።'
            : 'This session is closed. No further attendance can be scanned.'
        );
        playFeedback('warning', isSound);
        triggerScanFlash('warning');
        return;
      }

      const rawQr = payload.qrCode || payload.studentId || payload._id || '';
      const scannedAtIso = new Date().toISOString();

      // ⚡ FAST PATH (< 20ms): Check local session roster cache first!
      const lookupKeys = extractLookupKeysFromQr(rawQr);
      if (payload.studentId) lookupKeys.unshift(String(payload.studentId).trim().toLowerCase());
      let localStudent = null;
      for (const k of lookupKeys) {
        const hit = rosterIndexRef.current.get(k);
        if (hit) {
          localStudent = hit;
          break;
        }
      }

      if (localStudent) {
        const localStuId = String(localStudent.studentId);
        const alreadyMarkedLocally = markedStudentIdsRef.current.has(localStuId) && !payload.status;

        if (alreadyMarkedLocally) {
          playFeedback('warning', isSound);
          triggerScanFlash('warning');
          const dupInfo = {
            id: localStuId,
            name: localStudent.name,
            grade: localStudent.grade || currentSession.grade,
            studentId: localStudent.code || '',
            photoUrl: localStudent.photoUrl || '',
            phone: localStudent.phone || '',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            status: localStudent.status && localStudent.status !== 'Not Scanned Yet' ? localStudent.status : 'Present',
            alreadyRecorded: true,
            message: isAm ? `ℹ️ ${localStudent.name} ቀደም ሲል ተመዝግቧል።` : `ℹ️ ${localStudent.name} is already marked.`,
            isMismatch: false,
            syncState: 'synced',
          };
          setLastScannedStudent(dupInfo);
          toast.info(dupInfo.message);
          return;
        }

        // Instant optimistic check-in (works even on 2G or zero internet!)
        const predictedStatus = payload.status || predictAttendanceStatusLocally(currentSession);
        markedStudentIdsRef.current.add(localStuId);
        localStudent.status = predictedStatus;

        playFeedback('success', isSound);
        triggerScanFlash('success');

        const studentInfo = {
          id: localStuId,
          name: localStudent.name,
          grade: localStudent.grade || currentSession.grade,
          studentId: localStudent.code || '',
          photoUrl: localStudent.photoUrl || '',
          phone: localStudent.phone || '',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          status: predictedStatus,
          alreadyRecorded: false,
          message:
            predictedStatus === 'Late'
              ? isAm ? `🕒 ${localStudent.name} — አርፍዶ ተመዝግቧል` : `🕒 ${localStudent.name} — Marked Late`
              : isAm ? `✅ ${localStudent.name} — ተገኝቷል` : `✅ ${localStudent.name} — Marked Present`,
          isMismatch: false,
          syncState: 'pending',
        };

        setLastScannedStudent(studentInfo);
        setRecentScans((prev) => [studentInfo, ...prev.filter((s) => s.id !== localStuId).slice(0, 49)]);

        // Optimistically update session counters
        if (currentSession.stats) {
          const nextStats = { ...currentSession.stats };
          if (predictedStatus === 'Late') nextStats.lateCount = (nextStats.lateCount || 0) + 1;
          else if (predictedStatus === 'Excused') nextStats.excusedCount = (nextStats.excusedCount || 0) + 1;
          else if (predictedStatus === 'Absent') nextStats.absentCount = (nextStats.absentCount || 0) + 1;
          else nextStats.presentCount = (nextStats.presentCount || 0) + 1;
          const updatedSession = {
            ...currentSession,
            status: currentSession.status === 'scheduled' ? 'open' : currentSession.status,
            stats: nextStats,
          };
          setSelectedSession(updatedSession);
          selectedSessionRef.current = updatedSession;
          setTodaySessions((prev) => prev.map((s) => (s._id === updatedSession._id ? updatedSession : s)));
        }

        // Enqueue for persistent background sync (non-blocking — camera is ready for next student immediately!)
        const queueItem = {
          queueId: `${currentSession._id}_${localStuId}_${Date.now()}`,
          sessionId: currentSession._id,
          qrCode: rawQr || localStudent.code || localStuId,
          studentId: localStuId,
          studentName: localStudent.name,
          explicitStatus: payload.status || undefined,
          isManual: Boolean(isManual || payload.isManual),
          scannedAt: scannedAtIso,
        };
        syncQueueRef.current = [...syncQueueRef.current, queueItem];
        saveOfflineQueue(syncQueueRef.current);
        setPendingQueueCount(syncQueueRef.current.length);
        flushSyncQueue();
        return;
      }

      // 📡 FALLBACK PATH: Student not in local session roster (could be wrong class/shift OR newly registered student)
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        // Completely offline & not in cached roster -> queue for server verification once back online
        playFeedback('warning', isSound);
        triggerScanFlash('warning');
        const queueItem = {
          queueId: `${currentSession._id}_raw_${Date.now()}`,
          sessionId: currentSession._id,
          qrCode: rawQr,
          studentId: payload.studentId || payload._id,
          studentName: payload.name || rawQr,
          explicitStatus: payload.status || undefined,
          isManual: Boolean(isManual || payload.isManual),
          scannedAt: scannedAtIso,
        };
        syncQueueRef.current = [...syncQueueRef.current, queueItem];
        saveOfflineQueue(syncQueueRef.current);
        setPendingQueueCount(syncQueueRef.current.length);
        toast.info(isAm ? '📴 ኢንተርኔት የለም — ሲመለስ ይረጋገጣል' : '📴 Offline — queued for verification when online');
        return;
      }

      try {
        const res = await apiFetch(`/api/education/attendance/sessions/${currentSession._id}/scan`, {
          method: 'POST',
          body: JSON.stringify({
            qrCode: rawQr,
            studentId: payload.studentId || payload._id,
            studentName: payload.name || (payload.firstName ? `${payload.firstName || ''} ${payload.lastName || ''}`.trim() : undefined),
            status: payload.status,
            isManual: Boolean(isManual || payload.isManual),
            scannedAt: scannedAtIso,
          }),
        });

        const data = await res.json();

        if (data.success) {
          const resolvedId = data.student?.id || data.student?._id || 'ID';
          markedStudentIdsRef.current.add(String(resolvedId));

          const studentInfo = {
            id: resolvedId,
            name: data.student?.name || (isAm ? 'ተማሪ' : 'Student'),
            grade: data.student?.grade || data.student?.enrolledGrade || currentSession.grade,
            studentId: data.student?.studentId || '',
            photoUrl: data.student?.photoUrl || '',
            phone: data.student?.phone || '',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            status: data.attendanceStatus || 'Present',
            alreadyRecorded: !!data.alreadyMarked,
            message: data.message,
            isMismatch: false,
            syncState: 'synced',
          };

          setLastScannedStudent(studentInfo);

          if (data.alreadyMarked) {
            playFeedback('warning', isSound);
            triggerScanFlash('warning');
            toast.info(data.message || `${studentInfo.name} — ${isAm ? 'ቀደም ሲል ተመዝግቧል' : 'Already marked'}`);
          } else {
            playFeedback('success', isSound);
            triggerScanFlash('success');

            toast.success(
              `${studentInfo.name} — ${
                data.attendanceStatus === 'Late'
                  ? isAm ? '🕒 አርፍዶ ተመዝግቧል' : '🕒 Marked Late'
                  : data.attendanceStatus === 'Excused'
                  ? isAm ? '📋 በፈቃድ ተመዝግቧል' : '📋 Marked Excused'
                  : data.attendanceStatus === 'Absent'
                  ? isAm ? '❌ አልተገኘም ተብሏል' : '❌ Marked Absent'
                  : isAm ? '✅ ተገኝቷል' : '✅ Marked Present'
              }`
            );

            // Update live stats cleanly (prefer authoritative server sessionStats)
            if (data.sessionStats || currentSession.stats) {
              let updatedStats = data.sessionStats;
              if (!updatedStats) {
                updatedStats = { ...currentSession.stats };
                if (data.attendanceStatus === 'Late') updatedStats.lateCount = (updatedStats.lateCount || 0) + 1;
                else if (data.attendanceStatus === 'Excused') updatedStats.excusedCount = (updatedStats.excusedCount || 0) + 1;
                else if (data.attendanceStatus === 'Absent') updatedStats.absentCount = (updatedStats.absentCount || 0) + 1;
                else updatedStats.presentCount = (updatedStats.presentCount || 0) + 1;
              }
              const updatedSession = {
                ...currentSession,
                status: currentSession.status === 'scheduled' ? 'open' : currentSession.status,
                stats: updatedStats,
              };
              setSelectedSession(updatedSession);
              selectedSessionRef.current = updatedSession;
              setTodaySessions((prev) => prev.map((s) => (s._id === updatedSession._id ? updatedSession : s)));
            }
          }

          setRecentScans((prev) => {
            const exists = prev.some(
              (s) => (s.studentId && s.studentId === studentInfo.studentId) || (s.id && s.id === studentInfo.id)
            );
            if (exists) return prev;
            return [studentInfo, ...prev.slice(0, 49)];
          });
        } else {
          // Rejection / Class Mismatch / Not Found / Too Early
          playFeedback(data.status === 'too_early' ? 'warning' : 'error', isSound);
          triggerScanFlash(data.status === 'too_early' ? 'warning' : 'error');
          toast.error(data.message || (isAm ? 'ተገኝነት ውድቅ ተደርጓል' : 'Attendance rejected'));

          setLastScannedStudent({
            id: data.student?.id || 'ID',
            name: data.student?.name || (isAm ? 'ያልታወቀ ተማሪ' : 'Unmatched Student'),
            grade: data.student?.enrolledGrade || (isAm ? 'ሌላ ክፍል' : 'Other Grade'),
            sessionGrade: data.student?.sessionGrade || currentSession.grade,
            studentId: data.student?.studentId || '',
            photoUrl: data.student?.photoUrl || '',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            status:
              data.status === 'class_mismatch'
                ? 'Class Mismatch'
                : data.status === 'too_early'
                ? 'Too Early'
                : 'Rejected',
            isMismatch: true,
            message: data.message || (isAm ? 'ተገኝነት ውድቅ ተደርጓል' : 'Attendance rejected'),
          });
        }
      } catch (err) {
        // Weak/dropped internet mid-request -> save to offline queue so scan is NEVER lost!
        playFeedback('warning', isSound);
        triggerScanFlash('warning');
        const queueItem = {
          queueId: `${currentSession._id}_retry_${Date.now()}`,
          sessionId: currentSession._id,
          qrCode: rawQr,
          studentId: payload.studentId || payload._id,
          studentName: payload.name || rawQr,
          explicitStatus: payload.status || undefined,
          isManual: Boolean(isManual || payload.isManual),
          scannedAt: scannedAtIso,
        };
        syncQueueRef.current = [...syncQueueRef.current, queueItem];
        saveOfflineQueue(syncQueueRef.current);
        setPendingQueueCount(syncQueueRef.current.length);
        toast.info(isAm ? '⏳ ኢንተርኔት ደካማ ነው — ቅኝቱ ተቀምጧል፣ በራሱ ይላካል' : '⏳ Weak network — scan queued for auto-sync');
      }
      return;
    }

    // 2. Legacy / Manual Fallback Scan
    const endpoint = isManual ? '/api/admin/attendance/manual' : '/api/admin/attendance/scan';
    try {
      const res = await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          courseId: selectedCourseId || undefined,
          studentType: studentTypeFilter,
          shift: studentTypeFilter === 'regular' ? shiftFilter : undefined,
          grade: gradeFilter,
          status: payload.status || 'Present',
        }),
      });

      const data = await res.json();
      if (data.success) {
        const studentFullName =
          data.student?.name ||
          [payload.firstName, payload.middleName, payload.lastName].filter(Boolean).join(' ') ||
          (isAm ? 'ተማሪ' : 'Student');

        const resolvedStatus = data.alreadyRecorded ? 'Already Checked' : (data.status || payload.status || 'Present');
        const studentInfo = {
          id: data.student?.id || data.student?._id || payload.studentId || 'ID',
          name: studentFullName,
          grade: data.student?.grade || payload.grade || gradeFilter,
          studentId: data.student?.studentId || payload.studentId || '',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          status: resolvedStatus,
          alreadyRecorded: !!data.alreadyRecorded,
          message: data.message,
          isMismatch: false,
        };

        setLastScannedStudent(studentInfo);
        playFeedback(data.alreadyRecorded ? 'warning' : 'success', soundEnabled);
        toast.success(`${studentFullName} — ${isAm ? 'ተገኝቷል' : 'Marked Present'}`);

        setRecentScans((prev) => [studentInfo, ...prev.slice(0, 49)]);
      } else {
        playFeedback('error', soundEnabled);
        toast.error(data.message || (isAm ? 'የክፍል አለመዛመድ' : 'Class mismatch'));
      }
    } catch (err) {
      playFeedback('error', soundEnabled);
      toast.error(isAm ? 'የሰርቨር ግንኙነት ችግር' : 'Server error');
    }
  };

  // QR Scan Callback — Per-code 2.5s cooldown so DIFFERENT students scan back-to-back with ZERO wait!
  const handleScan = useCallback(
    (decodedText) => {
      const code = String(decodedText || '').trim();
      if (!code) return;
      const now = Date.now();
      const prevTime = recentCodeTimesRef.current.get(code) || 0;
      if (now - prevTime < 2500) {
        return;
      }
      recentCodeTimesRef.current.set(code, now);
      // Keep map tiny
      if (recentCodeTimesRef.current.size > 40) {
        for (const [k, ts] of recentCodeTimesRef.current.entries()) {
          if (now - ts > 6000) recentCodeTimesRef.current.delete(k);
        }
      }

      // Non-blocking fire — lets next student scan instantaneously
      processAttendanceRecord({ qrCode: code }, false);
    },
    [selectedSession, manualMode, soundEnabled, studentTypeFilter, gradeFilter, shiftFilter, selectedCourseId]
  );

  const handleScanRef = useRef(handleScan);
  useEffect(() => {
    handleScanRef.current = handleScan;
  }, [handleScan]);

  // Inspect active camera video track for hardware Flashlight (Torch), Zoom & Autofocus
  const detectAndBindCameraTrackCapabilities = () => {
    try {
      const videoEl = document.querySelector('#qr-reader-viewport video');
      const stream = videoEl?.srcObject;
      const track = stream?.getVideoTracks?.()?.[0] || null;
      videoTrackRef.current = track;
      setTorchOn(false);
      setZoomLevel(1);

      if (!track || typeof track.getCapabilities !== 'function') {
        setTorchSupported(false);
        setZoomRange(null);
        return;
      }
      const caps = track.getCapabilities();
      setTorchSupported(Boolean(caps.torch));
      if (caps.zoom && caps.zoom.max > caps.zoom.min) {
        setZoomRange({
          min: Number(caps.zoom.min) || 1,
          max: Math.min(Number(caps.zoom.max) || 3, 4),
          step: Number(caps.zoom.step) || 0.25,
        });
      } else {
        setZoomRange(null);
      }

      // Request continuous autofocus & continuous exposure when supported (huge boost in dim/moving scans!)
      const advanced = [];
      if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
        advanced.push({ focusMode: 'continuous' });
      }
      if (Array.isArray(caps.exposureMode) && caps.exposureMode.includes('continuous')) {
        advanced.push({ exposureMode: 'continuous' });
      }
      if (advanced.length > 0) {
        track.applyConstraints({ advanced }).catch(() => {});
      }
    } catch {
      setTorchSupported(false);
      setZoomRange(null);
    }
  };

  // Toggle Hardware Flashlight / Torch (huge help for 6 PM night classes & dim rooms!)
  const toggleTorch = async () => {
    const track = videoTrackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      toast.info(isAm ? 'ይህ መሳሪያ ፍላሽ ላይት አይደግፍም' : 'Flashlight not supported on this camera');
    }
  };

  // Adjust Camera Zoom (scan badges quickly without crowding the phone)
  const handleZoomChange = async (nextZoom) => {
    const track = videoTrackRef.current;
    setZoomLevel(nextZoom);
    if (!track || !zoomRange) return;
    const clamped = Math.max(zoomRange.min, Math.min(zoomRange.max, nextZoom));
    try {
      await track.applyConstraints({ advanced: [{ zoom: clamped }] });
    } catch {}
  };

  // Toggle Low-Light Boost (raises hardware exposure compensation if supported + boosts preview contrast)
  const toggleLowLightBoost = async () => {
    const next = !lowLightBoost;
    setLowLightBoost(next);
    const track = videoTrackRef.current;
    if (!track || typeof track.getCapabilities !== 'function') return;
    try {
      const caps = track.getCapabilities();
      if (caps.exposureCompensation) {
        const target = next ? Math.min(caps.exposureCompensation.max, 1.5) : 0;
        await track.applyConstraints({ advanced: [{ exposureCompensation: target }] });
      }
    } catch {}
  };

  // Start Camera Scanner — Hardware BarcodeDetector + QR-Only + 30 FPS + HD Autofocus + Multi-Tier Fallback
  const startCamera = async (overrideFacing) => {
    setCameraError('');
    setIsScanning(true);
    setTorchSupported(false);
    setTorchOn(false);
    setZoomRange(null);
    setZoomLevel(1);
    const useFacing = overrideFacing || facingMode;

    // Warm up shared AudioContext inside user gesture so first beep is 0ms instant on iOS/Android
    getSharedAudioContext();

    const scanConfig = {
      fps: 30,
      qrbox: (viewfinderWidth, viewfinderHeight) => {
        const edge = Math.min(300, Math.max(200, Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.78)));
        return { width: edge, height: edge };
      },
      aspectRatio: 1.0,
      disableFlip: false,
    };

    const onDecode = (decodedText) => {
      if (handleScanRef.current) {
        handleScanRef.current(decodedText);
      }
    };

    try {
      if (!html5QrCodeRef.current) {
        // Hardware-accelerated native BarcodeDetector + QR_CODE only (up to 10x faster & far better in low light!)
        html5QrCodeRef.current = new Html5Qrcode('qr-reader-viewport', {
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
          verbose: false,
        });
      } else if (html5QrCodeRef.current.isScanning) {
        try {
          await html5QrCodeRef.current.stop();
        } catch (e) {}
      }

      // Tier 1: Direct facingMode with HD resolution (faster startup — avoids slow getCameras() enumeration first!)
      let started = false;
      try {
        await html5QrCodeRef.current.start(
          { facingMode: useFacing },
          {
            ...scanConfig,
            videoConstraints: {
              facingMode: { ideal: useFacing },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
          },
          onDecode,
          () => {}
        );
        started = true;
      } catch (hdErr) {
        console.warn('HD facingMode start failed, trying device enumeration fallback:', hdErr);
      }

      // Tier 2: Enumerate cameras and start preferred device
      if (!started) {
        let cameras = [];
        try {
          cameras = await Html5Qrcode.getCameras();
        } catch {}

        let cameraConfig = { facingMode: useFacing };
        if (cameras && cameras.length > 0) {
          if (useFacing === 'environment') {
            const backCam = cameras.find(
              (c) =>
                c.label?.toLowerCase().includes('back') ||
                c.label?.toLowerCase().includes('rear') ||
                c.label?.toLowerCase().includes('environment')
            );
            cameraConfig = backCam ? backCam.id : cameras[cameras.length - 1].id;
          } else {
            cameraConfig = cameras[0].id;
          }
        }

        try {
          await html5QrCodeRef.current.start(cameraConfig, scanConfig, onDecode, () => {});
          started = true;
        } catch (secondErr) {
          if (cameras && cameras.length > 0 && cameraConfig !== cameras[0].id) {
            await html5QrCodeRef.current.start(cameras[0].id, scanConfig, onDecode, () => {});
          } else {
            await html5QrCodeRef.current.start({ facingMode: 'user' }, scanConfig, onDecode, () => {});
          }
        }
      }

      // Bind hardware torch, zoom & continuous autofocus once video track is live
      setTimeout(detectAndBindCameraTrackCapabilities, 350);
    } catch (err) {
      console.error('Camera start error:', err);
      setIsScanning(false);
      const isNotFound =
        err?.name === 'NotFoundError' ||
        err?.message?.includes('NotFoundError') ||
        err?.message?.includes('Requested device not found') ||
        err?.message?.includes('devices not found');
      const isDenied =
        err?.message?.includes('Permission') ||
        err?.name === 'NotAllowedError' ||
        err?.name === 'PermissionDeniedError';

      if (isNotFound) {
        setCameraError(
          isAm
            ? 'በዚህ መሳሪያ ላይ ካሜራ አልተገኘም። እባክዎ ዌብካም የተገጠመለት መሳሪያ ይጠቀሙ ወይም የQR ምስል ጫን (Upload) የሚለውን ይጠቀሙ።'
            : 'No camera device found on this system. Please connect a webcam or use the "Upload QR Image" option.'
        );
      } else if (isDenied) {
        setCameraError(
          isAm
            ? 'የካሜራ ፈቃድ አልተሰጠም። እባክዎ በብሮውዘርዎ ውስጥ ካሜራ እንዲሰራ ፈቃድ ይስጡ።'
            : 'Camera permission was denied. Please allow camera access in your browser settings.'
        );
      } else {
        setCameraError(
          isAm
            ? 'ካሜራውን መክፈት አልተቻለም። ሌላ መተግበሪያ እየተጠቀመው አለመሆኑን ያረጋግጡ።'
            : 'Could not access camera. Please make sure no other app is using it.'
        );
      }
    }
  };

  // Toggle Camera Facing
  const toggleCameraFacing = async () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    if (isScanning) {
      await startCamera(nextFacing);
    }
  };

  // Stop Camera
  const stopCamera = async () => {
    try {
      if (videoTrackRef.current && torchOn) {
        await videoTrackRef.current.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {});
      }
      if (html5QrCodeRef.current && html5QrCodeRef.current.isScanning) {
        await html5QrCodeRef.current.stop();
        await html5QrCodeRef.current.clear();
      }
    } catch (err) {
    } finally {
      videoTrackRef.current = null;
      setTorchOn(false);
      setTorchSupported(false);
      setZoomRange(null);
      setIsScanning(false);
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (html5QrCodeRef.current && html5QrCodeRef.current.isScanning) {
        html5QrCodeRef.current.stop().catch(() => {}).then(() => {
          html5QrCodeRef.current?.clear().catch(() => {});
        });
      }
    };
  }, []);

  // Upload QR Image
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      if (!html5QrCodeRef.current) {
        html5QrCodeRef.current = new Html5Qrcode('qr-reader-viewport', {
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
          verbose: false,
        });
      }
      const decodedText = await html5QrCodeRef.current.scanFile(file, true);
      if (decodedText) {
        await handleScan(decodedText);
      }
    } catch (err) {
      playFeedback('error', soundEnabled);
      toast.error(isAm ? 'በዚህ ምስል ላይ ትክክለኛ የQR ኮድ አልተገኘም' : 'No valid QR code found in this image');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Export CSV (properly RFC-4180 escaped for Excel with UTF-8 BOM)
  const handleExportCSV = () => {
    if (recentScans.length === 0) {
      toast.info(isAm ? 'ምንም የተመዘገበ ተማሪ የለም' : 'No recorded students in this session');
      return;
    }
    const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const headers = [
      isAm ? 'ስም' : 'Full Name',
      isAm ? 'መለያ ቁጥር' : 'Student ID',
      isAm ? 'ክፍል' : 'Class',
      isAm ? 'ሰዓት' : 'Time',
      isAm ? 'ሁኔታ' : 'Status',
    ];
    const rows = recentScans.map((s) => [
      s.name,
      s.studentId || '-',
      formatGradeAmharic(s.grade),
      s.timestamp,
      s.status,
    ]);

    const csvContent =
      '\uFEFF' + [headers.map(csvCell).join(','), ...rows.map((e) => e.map(csvCell).join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Attendance_${selectedSession?.grade || 'Session'}_${getEthiopianLocalDateString()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const presentCount = recentScans.filter((s) => s.status === 'Present').length;
  const lateCount = recentScans.filter((s) => s.status === 'Late').length;

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-12 font-sans">
      {/* Custom Styles for Html5Qrcode Viewport */}
      <style>{`
        #qr-reader-viewport {
          width: 100% !important;
          max-width: 320px !important;
          border: none !important;
          border-radius: 1.25rem !important;
          overflow: hidden !important;
          background: #0b132b !important;
        }
        #qr-reader-viewport video {
          width: 100% !important;
          height: 100% !important;
          object-fit: cover !important;
          border-radius: 1.25rem !important;
        }
        #qr-reader-viewport img[alt="Info icon"],
        #qr-reader-viewport > div:nth-child(1) {
          border: none !important;
        }
        #qr-reader-viewport #qr-shaded-region {
          border-color: rgba(15, 76, 156, 0.5) !important;
          border-radius: 1.25rem !important;
        }
      `}</style>

      {/* 🌟 1. Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#0f4c9c] text-white flex items-center justify-center shadow-md shadow-blue-900/20 shrink-0">
            <QrCode className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                {isAm ? 'የቀጥታ QR የመገኘት መመዝገቢያ' : 'Live QR Attendance Scanner'}
              </h1>
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                {isAm ? 'ብልህ ሲስተም' : 'Smart Auto-Class'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isAm
                ? 'የተክለ ሳዊሮስ ሰንበት ትምህርት ቤት • ሲስተሙ የተማሪውን ክፍል በራሱ ያረጋግጣል'
                : 'Tekle Sawiros Sunday School • System automatically validates student class'}
            </p>
          </div>
        </div>

        {/* Top Controls: Language Switcher & Sound Toggle */}
        <div className="flex items-center gap-2 self-end sm:self-auto">
          <button
            type="button"
            onClick={() => setManualMode(!manualMode)}
            className={`px-3 py-1.5 text-xs font-bold rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${
              manualMode
                ? 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{manualMode ? (isAm ? 'ወደ ዛሬ ክፍለ-ጊዜ ተመለስ' : 'Back to Sessions') : (isAm ? 'ብጁ ምርጫ' : 'Custom Select')}</span>
          </button>

          {/* Language Toggle */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setLang('am')}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                isAm ? 'bg-[#0f4c9c] text-white shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              አማርኛ
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                !isAm ? 'bg-[#0f4c9c] text-white shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              English
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            title={soundEnabled ? (isAm ? 'ድምፅ አጥፋ' : 'Mute') : isAm ? 'ድምፅ አብራ' : 'Unmute'}
            className={`p-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
              soundEnabled
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-600" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
          </button>
        </div>
      </div>

      {/* 🌟 2. HERO SESSION SELECTOR (The core workflow for Attendance Takers) */}
      {!manualMode ? (
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#0f4c9c] dark:text-amber-400" />
              <h2 className="text-sm font-black text-slate-900 dark:text-white">
                {isAm ? 'የዛሬ የተፈቀዱ ክፍለ-ጊዜዎች' : "Today's Authorized Sessions"}
              </h2>
              <span className="text-xs text-slate-400">
                ({new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })})
              </span>
            </div>
            <button
              type="button"
              onClick={fetchTodaySessions}
              disabled={sessionsLoading}
              className="text-xs text-[#0f4c9c] dark:text-blue-400 hover:underline flex items-center gap-1 self-start sm:self-auto cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${sessionsLoading ? 'animate-spin' : ''}`} />
              <span>{isAm ? 'አድስ' : 'Refresh'}</span>
            </button>
          </div>

          {sessionsLoading ? (
            <div className="py-8 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-[#0f4c9c]" />
              <span>{isAm ? 'የዛሬ ክፍለ-ጊዜዎች እየተጫኑ ነው...' : 'Loading today sessions...'}</span>
            </div>
          ) : todaySessions.length === 0 ? (
            <div className="py-6 px-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 text-center space-y-2">
              <Clock className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {isAm ? 'ለዛሬ የተመደበ ክፍለ-ጊዜ የለም።' : 'No scheduled sessions found for today.'}
              </p>
              <p className="text-[11px] text-slate-500">
                {isAm
                  ? 'አስተዳዳሪዎች በ"Attendance Management > Recurring Timetables" ውስጥ ሳምንታዊ ፕሮግራም መመደብ ይችላሉ።'
                  : 'Administrators can define recurring class schedules in Attendance Management.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {todaySessions.map((sess) => {
                const isSelected = selectedSessionId === sess._id;
                const isOpen = sess.status === 'open';
                const isClosed = sess.status === 'closed';
                const isScheduled = sess.status === 'scheduled';
                const isComb = sess.isCombinedSession || sess.sessionType === 'assembly' || sess.sessionType === 'holiday' || sess.sessionType === 'combined';

                return (
                  <div
                    key={sess._id}
                    onClick={() => {
                      setSelectedSessionId(sess._id);
                      setSelectedSession(sess);
                    }}
                    className={`relative p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                      isSelected
                        ? 'border-[#0f4c9c] bg-blue-50/40 dark:bg-blue-950/20 shadow-md ring-2 ring-[#0f4c9c]/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap mb-1">
                            {sess.sessionType === 'assembly' ? (
                              <span className="text-xs font-black text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800">
                                🎯 {isAm ? 'ጠቅላላ ጉባኤ' : 'Assembly'}
                              </span>
                            ) : sess.sessionType === 'holiday' ? (
                              <span className="text-xs font-black text-purple-600 dark:text-purple-400 px-2 py-0.5 rounded-lg bg-purple-50 dark:bg-purple-950/60 border border-purple-300 dark:border-purple-800">
                                ✨ {isAm ? 'የበዓል መርሃ-ግብር' : 'Spiritual Feast'}
                              </span>
                            ) : isComb ? (
                              <span className="text-xs font-black text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-300 dark:border-blue-800">
                                👥 {isAm ? 'ጥምር ክፍሎች' : 'Combined'}
                              </span>
                            ) : (
                              <span className="text-xs font-black text-[#0f4c9c] dark:text-blue-400">
                                {formatGradeAmharic(sess.grade)}
                              </span>
                            )}

                            {sess.studentType === 'distance' ? (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border border-sky-300">
                                {isAm ? '🌐 የርቀት' : '🌐 Distance'}
                              </span>
                            ) : sess.shift === 'night' ? (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border border-purple-300">
                                {isAm ? '🌙 የማታ ፈረቃ' : '🌙 Night Shift'}
                              </span>
                            ) : sess.shift === 'all' ? (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-300">
                                {isAm ? '🔄 ሁሉም ፈረቃዎች' : '🔄 All Shifts'}
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-300">
                                {isAm ? '☀️ የቀን ፈረቃ' : '☀️ Day Shift'}
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-black text-slate-900 dark:text-white">
                            {sess.title || `${sess.grade} Session`}
                          </h3>
                        </div>

                        {/* Status Badge */}
                        <span
                          className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${
                            isOpen
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-300 animate-pulse'
                              : isClosed
                              ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-400 border border-slate-300'
                              : sess.timeWindow?.state === 'too_early'
                              ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-300'
                              : 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-300'
                          }`}
                        >
                          {isOpen
                            ? isAm ? '🟢 ክፍት' : '🟢 Open'
                            : isClosed
                            ? isAm ? '🔒 ተዘግቷል' : '🔒 Closed'
                            : sess.timeWindow?.state === 'too_early'
                            ? isAm ? `⏳ በ ${sess.timeWindow.opensAtStr} ይከፈታል` : `⏳ Opens ${sess.timeWindow.opensAtStr}`
                            : isAm ? '⏳ ተይዟል' : '⏳ Scheduled'}
                        </span>
                      </div>

                      {/* Multi-grade target chips if combined */}
                      {isComb && sess.targetGrades && sess.targetGrades.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {sess.targetGrades.map((g) => (
                            <span
                              key={g}
                              className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-300"
                            >
                              {formatGradeAmharic(g)}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="mt-2 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 font-medium">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span>
                          {sess.startTime} – {sess.endTime}
                        </span>
                        {sess.location && (
                          <>
                            <span>•</span>
                            <span>{sess.location}</span>
                          </>
                        )}
                      </div>

                      {(sess.createdBy?.fullName || sess.scheduleId?.createdBy?.fullName) && (
                        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <UserCheck className="w-3 h-3 text-indigo-500 shrink-0" />
                          <span className="truncate">
                            {isAm ? 'የፈጠረው፦' : 'Created by:'}{' '}
                            <strong className="text-slate-700 dark:text-slate-200">
                              {sess.createdBy?.fullName || sess.scheduleId?.createdBy?.fullName}
                            </strong>
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Stats Tally */}
                    <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">
                        {isAm ? 'የሚጠበቁ፦' : 'Expected:'} <strong className="text-slate-800 dark:text-white">{sess.stats?.expectedCount || 0}</strong>
                      </span>
                      <div className="flex items-center gap-1.5 font-bold">
                        <span className="text-emerald-600 dark:text-emerald-400">
                          ✓ {sess.stats?.presentCount || 0}
                        </span>
                        {sess.stats?.lateCount > 0 && (
                          <span className="text-amber-600 dark:text-amber-400">
                            🕒 {sess.stats.lateCount}
                          </span>
                        )}
                        {isClosed && (
                          <span className="text-rose-600 dark:text-rose-400">
                            ✗ {sess.stats?.absentCount || 0}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Action Toolbar for Selected Session */}
          {selectedSession && (
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-500">{isAm ? 'ንቁ ክፍለ-ጊዜ፦' : 'Active Session:'}</span>
                <span className="text-xs font-black text-slate-900 dark:text-white px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 flex-wrap">
                  <span>
                    {selectedSession.sessionType === 'assembly'
                      ? '🎯 ' + (isAm ? 'ጠቅላላ ጉባኤ' : 'All-School Assembly')
                      : selectedSession.sessionType === 'holiday'
                      ? '✨ ' + (selectedSession.title || (isAm ? 'የበዓል መርሃ-ግብር' : 'Holiday Session'))
                      : selectedSession.isCombinedSession || selectedSession.sessionType === 'combined'
                      ? '👥 ' + (selectedSession.title || (isAm ? 'ጥምር ክፍለ-ጊዜ' : 'Combined Session'))
                      : '🎯 ' + formatGradeAmharic(selectedSession.grade)}
                  </span>
                  {selectedSession.studentType === 'distance' ? (
                    <span className="text-[10px] text-sky-600 dark:text-sky-400 font-bold">({isAm ? 'የርቀት' : 'Distance'})</span>
                  ) : selectedSession.shift === 'night' ? (
                    <span className="text-[10px] text-purple-600 dark:text-purple-400 font-bold">({isAm ? 'የማታ ፈረቃ' : 'Night Shift'})</span>
                  ) : selectedSession.shift === 'all' ? (
                    <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold">({isAm ? 'ሁሉም ፈረቃዎች' : 'All Shifts'})</span>
                  ) : (
                    <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold">({isAm ? 'የቀን ፈረቃ' : 'Day Shift'})</span>
                  )}
                  <span className="text-slate-400">•</span>
                  <span>{selectedSession.startTime} - {selectedSession.endTime}</span>
                </span>
              </div>

              {/* Early Window Notification Banner */}
              {selectedSession.timeWindow?.state === 'too_early' && selectedSession.status !== 'open' && (
                <div className="w-full p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
                  <Clock className="w-4 h-4 text-amber-600 flex-shrink-0" />
                  <span>
                    {isAm
                      ? `⚠️ ተገኝነት መመዝገብ የሚጀምረው ከክፍለ-ጊዜው 20 ደቂቃ በፊት (በ ${selectedSession.timeWindow.opensAtStr}) ነው። (የቀረው ጊዜ፦ ${selectedSession.timeWindow.minutesUntilOpen} ደቂቃ)`
                      : `⚠️ Check-in window opens 20 minutes before class at ${selectedSession.timeWindow.opensAtStr} (${selectedSession.timeWindow.minutesUntilOpen} minutes remaining).`}
                  </span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenRoster}
                  className="px-3 py-1.5 text-xs font-bold rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>{isAm ? 'የክፍሉን ተማሪዎች ዝርዝር እይ' : 'View Class Roster'}</span>
                </button>

                {selectedSession.status === 'scheduled' && (
                  <button
                    type="button"
                    onClick={handleStartSession}
                    disabled={isStartingSession}
                    className="px-4 py-2 text-xs font-black rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-700/20 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{isStartingSession ? (isAm ? 'እየተከፈተ ነው...' : 'Starting...') : (isAm ? 'ተገኝነት ጀምር' : 'Start Attendance')}</span>
                  </button>
                )}

                {selectedSession.status === 'open' && (
                  <button
                    type="button"
                    onClick={() => setShowCloseModal(true)}
                    className="px-4 py-2 text-xs font-black rounded-xl bg-rose-600 hover:bg-rose-700 text-white shadow-md shadow-rose-700/20 transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>{isAm ? 'ተገኝነት ዝጋ (ቀሪዎችን አልተገኘም አድርግ)' : 'Close Attendance'}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Fallback Manual Session Configuration */
        <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">{isAm ? 'የምዝገባ ዘርፍ' : 'Track'}</label>
              <select
                value={studentTypeFilter}
                onChange={(e) => setStudentTypeFilter(e.target.value)}
                className="w-full p-2.5 text-xs font-bold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              >
                <option value="regular">{isAm ? '🏛️ መደበኛ' : 'Regular'}</option>
                <option value="distance">{isAm ? '🌐 የርቀት' : 'Distance'}</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">{isAm ? 'ክፍል' : 'Class'}</label>
              <select
                value={gradeFilter}
                onChange={(e) => setGradeFilter(e.target.value)}
                className="w-full p-2.5 text-xs font-bold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              >
                <option value="">{isAm ? '-- ክፍል ይምረጡ --' : '-- Select Class --'}</option>
                <option value="Grade 7">7ኛ ክፍል (Grade 7)</option>
                <option value="Grade 8">8ኛ ክፍል (Grade 8)</option>
                <option value="Grade 9">9ኛ ክፍል (Grade 9)</option>
                <option value="Grade 10">10ኛ ክፍል (Grade 10)</option>
                <option value="Grade 11">11ኛ ክፍል (Grade 11)</option>
                <option value="Grade 12">12ኛ ክፍል (Grade 12)</option>
                <option value="Batch 1">ዙር 1 (Batch 1)</option>
                <option value="Batch 2">ዙር 2 (Batch 2)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">{isAm ? 'ፈረቃ' : 'Shift'}</label>
              <select
                value={shiftFilter}
                onChange={(e) => setShiftFilter(e.target.value)}
                className="w-full p-2.5 text-xs font-bold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              >
                <option value="weekend">{isAm ? '☀️ የቀን ፈረቃ' : 'Day'}</option>
                <option value="night">{isAm ? '🌙 የማታ ፈረቃ' : 'Night'}</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* 🌟 3. SCANNER MAIN GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Live Camera & Scanner Viewport */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3.5">
            {/* Instant Mode + Network & Offline Sync Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
              <div className="flex items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border ${
                    isOnline
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800'
                  }`}
                >
                  {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                  {isOnline
                    ? isAm ? 'ፈጣን ቅኝት ዝግጁ' : 'Instant Scan Ready'
                    : isAm ? 'ኦፍላይን (በራሱ ይቀመጣል)' : 'Offline Mode (Auto-Queue)'}
                </span>

                {cachedRosterCount > 0 && !manualMode && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                    <Zap className="w-3 h-3" />
                    {cachedRosterCount}
                  </span>
                )}
              </div>

              {canInstallPwa && pendingQueueCount === 0 && (
                <button
                  type="button"
                  onClick={() => triggerPwaInstall()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 transition-all cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>{isAm ? 'አፕ ጫን (Offline)' : 'Install App'}</span>
                </button>
              )}

              {pendingQueueCount > 0 && (
                <button
                  type="button"
                  onClick={() => flushSyncQueue()}
                  disabled={isSyncingQueue || !isOnline}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 hover:bg-amber-200 transition-all cursor-pointer disabled:opacity-60"
                >
                  <CloudUpload className={`w-3.5 h-3.5 ${isSyncingQueue ? 'animate-pulse' : ''}`} />
                  <span>
                    {isSyncingQueue
                      ? isAm ? `በመላክ ላይ (${pendingQueueCount})...` : `Syncing (${pendingQueueCount})...`
                      : isAm ? `${pendingQueueCount} በወረፋ ላይ — ላክ` : `${pendingQueueCount} Queued — Sync`}
                  </span>
                </button>
              )}
            </div>

            {/* Viewport Box (with instant green/amber/red flash & low-light visual boost) */}
            <div
              className={`relative flex flex-col items-center justify-center p-3 bg-slate-950 rounded-2xl overflow-hidden min-h-[300px] border-4 transition-colors duration-150 ${
                scanFlash === 'success'
                  ? 'border-emerald-400 shadow-[0_0_25px_rgba(52,211,153,0.55)]'
                  : scanFlash === 'warning'
                  ? 'border-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.45)]'
                  : scanFlash === 'error'
                  ? 'border-rose-500 shadow-[0_0_25px_rgba(244,63,94,0.55)]'
                  : 'border-slate-800'
              }`}
            >
              <div
                id="qr-reader-viewport"
                className="w-full"
                style={lowLightBoost ? { filter: 'brightness(1.45) contrast(1.25)' } : undefined}
              />

              {/* Instant scan flash overlay */}
              {scanFlash && (
                <div
                  className={`pointer-events-none absolute inset-0 z-10 transition-opacity duration-150 ${
                    scanFlash === 'success'
                      ? 'bg-emerald-500/20'
                      : scanFlash === 'warning'
                      ? 'bg-amber-400/20'
                      : 'bg-rose-500/25'
                  }`}
                />
              )}

              {!isScanning && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-950/90 backdrop-blur-xs z-10 space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-blue-600/20 border border-blue-500/30 text-blue-400 flex items-center justify-center shadow-lg">
                    <Camera className="w-7 h-7" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">
                      {isAm ? 'ካሜራው አልበራም' : 'Camera is inactive'}
                    </h4>
                    <p className="text-xs text-slate-400 mt-1 max-w-xs">
                      {isAm
                        ? 'የተማሪዎችን QR ኮድ በፍጥነት ለመቃኘት ካሜራውን ያብሩ (በጨለማና በደካማ ኢንተርኔትም ይሰራል)።'
                        : 'Turn on camera for instant scanning (supports flashlight, zoom & weak internet).'}
                    </p>
                  </div>
                  <Button
                    onClick={() => startCamera()}
                    className="bg-[#0f4c9c] hover:bg-blue-700 text-white rounded-xl text-xs font-black shadow-md cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 mr-1.5" />
                    {isAm ? 'ካሜራ አብራ' : 'Start Camera'}
                  </Button>
                </div>
              )}

              {cameraError && (
                <div className="absolute inset-x-3 bottom-3 p-3 rounded-xl bg-rose-950/90 border border-rose-800 text-rose-200 text-xs font-bold z-20 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{cameraError}</span>
                </div>
              )}
            </div>

            {/* Low-Light (Flashlight / Boost) & Zoom Controls when Camera is Active */}
            {isScanning && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-1.5">
                  {torchSupported && (
                    <button
                      type="button"
                      onClick={toggleTorch}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                        torchOn
                          ? 'bg-amber-400 text-slate-950 border-amber-500 shadow-sm'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Flashlight className="w-3.5 h-3.5" />
                      <span>{torchOn ? (isAm ? 'ፍላሽ በርቷል' : 'Flash ON') : (isAm ? 'ፍላሽ አብራ' : 'Flash')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={toggleLowLightBoost}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                      lowLightBoost
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    <span>{isAm ? 'የጨለማ ብርሃን' : 'Low-Light'}</span>
                  </button>
                </div>

                {zoomRange && (
                  <div className="flex items-center gap-1">
                    <ZoomIn className="w-3.5 h-3.5 text-slate-400 mr-0.5" />
                    {[1, 1.5, 2, 3]
                      .filter((z) => z >= zoomRange.min && z <= zoomRange.max + 0.01)
                      .map((z) => (
                        <button
                          key={z}
                          type="button"
                          onClick={() => handleZoomChange(z)}
                          className={`px-2 py-1 rounded-lg text-[11px] font-black border cursor-pointer transition-all ${
                            Math.abs(zoomLevel - z) < 0.1
                              ? 'bg-[#0f4c9c] text-white border-[#0f4c9c]'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {z}x
                        </button>
                      ))}
                  </div>
                )}
              </div>
            )}

            {/* Camera Controls */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                {isScanning ? (
                  <Button
                    variant="outline"
                    onClick={stopCamera}
                    className="border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 text-xs font-bold rounded-xl cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 mr-1.5" />
                    {isAm ? 'ካሜራ አጥፋ' : 'Stop Camera'}
                  </Button>
                ) : (
                  <Button
                    onClick={() => startCamera()}
                    className="bg-[#0f4c9c] hover:bg-blue-700 text-white text-xs font-bold rounded-xl cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 mr-1.5" />
                    {isAm ? 'ካሜራ አብራ' : 'Start Camera'}
                  </Button>
                )}

                <button
                  type="button"
                  onClick={toggleCameraFacing}
                  title={isAm ? 'ካሜራ ቀይር' : 'Switch Camera'}
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold transition-all cursor-pointer"
                >
                  <FlipHorizontal className="w-4 h-4" />
                </button>
              </div>

              {/* Upload QR Image */}
              <div>
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5 text-slate-500" />
                  <span>{isAm ? 'ምስል ጫን' : 'Upload'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Manual Student Search & Check-In */}
          <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-[#0f4c9c]" />
                <h4 className="text-xs font-black text-slate-900 dark:text-white">
                  {isAm
                    ? 'በስም ወይም በመታወቂያ ቁጥር ፈልገህ መዝግብ (Manual Check-In)'
                    : 'Search by Name or Student ID (Manual Check-In)'}
                </h4>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800 text-[10px] font-bold text-[#1e3a8a] dark:text-blue-300 font-mono">
                {isAm ? 'የመጨረሻ 4 ቁጥር ይሰራል (0042)' : 'Last 4 digits supported'}
              </span>
            </div>

            <div className="relative">
              <input
                type="text"
                placeholder={
                  isAm
                    ? 'ስም፣ የመታወቂያ የመጨረሻ 4 ቁጥር (ምሳሌ: 0042) ወይም ስልክ ቁጥር ይጻፉ...'
                    : 'Type name, last 4 ID digits (e.g. 0042), full ID, or phone...'
                }
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchResults.length === 1) {
                    e.preventDefault();
                    handleManualStudentCheckIn(searchResults[0], 'Present');
                  }
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-white focus:ring-2 focus:ring-[#1e3a8a]/30 focus:border-[#1e3a8a] outline-none"
              />

              {searchResults.length > 0 && (
                <div className="absolute top-full left-0 right-0 z-30 mt-1 max-h-80 overflow-y-auto bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl divide-y divide-slate-100 dark:divide-slate-700">
                  {searchResults.map((s) => {
                    const displayName =
                      s.fullName || [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ').trim();
                    const isAlreadyMarked = ['Present', 'Late', 'Excused'].includes(s.statusInSession);
                    const phoneDisplay = s.phone || s.studentPhone || '';
                    const idDisplay = s.studentId || '';
                    const idPrefix = idDisplay.length > 4 ? idDisplay.slice(0, -4) : '';
                    const idLast4 = idDisplay.length > 4 ? idDisplay.slice(-4) : idDisplay;
                    return (
                      <div
                        key={s._id}
                        className="p-3 text-left hover:bg-blue-50 dark:hover:bg-slate-700 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-slate-900 dark:text-white truncate">
                              {displayName}
                            </span>
                            {isAlreadyMarked && (
                              <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                                {s.statusInSession === 'Present'
                                  ? (isAm ? 'ተመዝግቧል' : 'Present')
                                  : s.statusInSession === 'Late'
                                    ? (isAm ? 'ዘግይቷል' : 'Late')
                                    : (isAm ? 'ፈቃድ' : 'Excused')}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                            {idDisplay ? (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono">
                                <span className="text-slate-400">{idPrefix}</span>
                                <span className="font-black text-[#1e3a8a] dark:text-amber-300">{idLast4}</span>
                              </span>
                            ) : (
                              <span className="font-mono">-</span>
                            )}
                            <span>• {formatGradeAmharic(s.grade || s.batch)}</span>
                            {phoneDisplay ? <span className="font-mono">• {phoneDisplay}</span> : null}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleManualStudentCheckIn(s, 'Present')}
                            className="px-2.5 py-1 text-[10px] font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                          >
                            {isAm ? 'ተገኝቷል' : 'Present'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleManualStudentCheckIn(s, 'Late')}
                            className="px-2.5 py-1 text-[10px] font-bold rounded-lg bg-amber-500 hover:bg-amber-600 text-white cursor-pointer"
                          >
                            {isAm ? 'ዘግይቷል' : 'Late'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleManualStudentCheckIn(s, 'Excused')}
                            className="px-2.5 py-1 text-[10px] font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                          >
                            {isAm ? 'ፈቃድ' : 'Excused'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {searchTerm.trim().length >= 2 && !isSearching && searchResults.length === 0 && (
                <div className="mt-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {isAm ? 'ምንም ተዛማጅ ተማሪ አልተገኘም።' : 'No matching student found.'}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Live Scan Feedback & Attendee Stream */}
        <div className="lg:col-span-7 space-y-4">
          {/* Last Scanned Result Banner */}
          <AnimatePresence mode="wait">
            {lastScannedStudent ? (
              <motion.div
                key={lastScannedStudent.id + lastScannedStudent.timestamp}
                initial={{ opacity: 0, y: -10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                className={`p-4 sm:p-5 rounded-3xl border-2 shadow-md transition-all ${
                  lastScannedStudent.isMismatch
                    ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-400 dark:border-rose-800'
                    : lastScannedStudent.alreadyRecorded
                    ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-400 dark:border-amber-800'
                    : 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-800'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {lastScannedStudent.photoUrl ? (
                      <img
                        src={lastScannedStudent.photoUrl}
                        alt="Student"
                        className="w-14 h-14 rounded-2xl object-cover border-2 border-white dark:border-slate-800 shadow-sm"
                      />
                    ) : (
                      <div
                        className={`w-14 h-14 rounded-2xl flex items-center justify-center font-black text-xl shadow-sm ${
                          lastScannedStudent.isMismatch
                            ? 'bg-rose-200 dark:bg-rose-900 text-rose-800 dark:text-rose-200'
                            : lastScannedStudent.alreadyRecorded
                            ? 'bg-amber-200 dark:bg-amber-900 text-amber-800 dark:text-amber-200'
                            : 'bg-emerald-200 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200'
                        }`}
                      >
                        {lastScannedStudent.isMismatch ? <XCircle className="w-8 h-8" /> : <UserCheck className="w-8 h-8" />}
                      </div>
                    )}

                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-black text-slate-900 dark:text-white">
                          {lastScannedStudent.name}
                        </h3>
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                            lastScannedStudent.isMismatch
                              ? 'bg-rose-600 text-white'
                              : lastScannedStudent.status === 'Late'
                              ? 'bg-amber-500 text-white'
                              : 'bg-emerald-600 text-white'
                          }`}
                        >
                          {lastScannedStudent.status}
                        </span>
                      </div>

                      <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-0.5">
                        {lastScannedStudent.studentId && <span>ID: {lastScannedStudent.studentId} • </span>}
                        <span>{formatGradeAmharic(lastScannedStudent.grade)}</span>
                      </p>

                      <p
                        className={`text-xs font-semibold mt-1 ${
                          lastScannedStudent.isMismatch
                            ? 'text-rose-700 dark:text-rose-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {lastScannedStudent.message}
                      </p>
                    </div>
                  </div>

                  <span className="text-[11px] font-mono text-slate-400">
                    {lastScannedStudent.timestamp}
                  </span>
                </div>
              </motion.div>
            ) : (
              <div className="p-6 rounded-3xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 text-center text-xs text-slate-400 flex flex-col items-center justify-center gap-2">
                <ShieldCheck className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                <span>{isAm ? 'ተማሪዎች ሲቃኙ ዝርዝራቸው እዚህ በቀጥታ ይታያል' : 'Scanned students will appear here in real time'}</span>
              </div>
            )}
          </AnimatePresence>

          {/* Scanned Attendees Table & Export Toolbar */}
          <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0f4c9c]" />
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  {isAm ? 'የተመዘገቡ ተማሪዎች ዝርዝር' : 'Attended Students Stream'}
                </h3>
                <span className="text-xs font-black px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {recentScans.length}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportCSV}
                  disabled={recentScans.length === 0}
                  className="px-2.5 py-1 text-xs font-bold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer flex items-center gap-1 disabled:opacity-40"
                >
                  <Download className="w-3 h-3" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRecentScans([])}
                  disabled={recentScans.length === 0}
                  className="p-1 text-slate-400 hover:text-rose-500 transition-all cursor-pointer"
                  title={isAm ? 'አጽዳ' : 'Clear'}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* List */}
            <div className="max-h-[340px] overflow-y-auto space-y-2 pr-1">
              {recentScans.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  {isAm ? 'በዚህ ክፍለ-ጊዜ የተመዘገበ ተማሪ የለም' : 'No attendance recorded yet in this stream'}
                </div>
              ) : (
                recentScans.map((s, idx) => (
                  <div
                    key={s.id + idx}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-5 text-center font-mono text-[10px] text-slate-400 font-bold">
                        {idx + 1}
                      </span>
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white block">
                          {s.name}
                        </span>
                        <span className="text-[10px] text-slate-400 font-medium">
                          {formatGradeAmharic(s.grade)} {s.studentId ? `• ${s.studentId}` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                          s.status === 'Late'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        }`}
                      >
                        {s.status === 'Late' ? (isAm ? '🕒 አርፍዷል' : 'Late') : (isAm ? '✓ ተገኝቷል' : 'Present')}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">{s.timestamp}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 🌟 MODAL 1: CLOSE SESSION CONFIRMATION */}
      <AnimatePresence>
        {showCloseModal && selectedSession && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4"
            >
              <div className="flex items-center gap-3 text-rose-600">
                <div className="w-10 h-10 rounded-2xl bg-rose-100 dark:bg-rose-950 flex items-center justify-center">
                  <Square className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {isAm ? 'ተገኝነት መዝጊያ ማረጋገጫ' : 'Confirm Close Attendance'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {formatGradeAmharic(selectedSession.grade)} ({selectedSession.startTime} - {selectedSession.endTime})
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs space-y-2">
                <p className="font-bold text-slate-800 dark:text-slate-200">
                  {isAm
                    ? '⚠️ ይህን ክፍለ-ጊዜ ሲዘጉ፦'
                    : '⚠️ When you close this session:'}
                </p>
                <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-400">
                  <li>
                    {isAm
                      ? 'እስካሁን ያልተቃኙ ሁሉም ተማሪዎች በራስ-ሰር "አልተገኘም (Absent)" ተብለው ይመዘገባሉ።'
                      : 'All unscanned enrolled students will be automatically marked Absent.'}
                  </li>
                  <li>
                    {isAm
                      ? 'የክፍለ-ጊዜው የመጨረሻ ስታቲስቲክስ ይሰላል።'
                      : 'Final session stats will be calculated.'}
                  </li>
                </ul>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <Button
                  variant="outline"
                  onClick={() => setShowCloseModal(false)}
                  className="rounded-xl text-xs font-bold cursor-pointer"
                >
                  {isAm ? 'ተመለስ' : 'Cancel'}
                </Button>
                <Button
                  onClick={handleCloseSession}
                  disabled={isClosingSession}
                  className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black shadow-md cursor-pointer"
                >
                  {isClosingSession
                    ? isAm ? 'እየተዘጋ ነው...' : 'Closing...'
                    : isAm ? 'ክፍለ-ጊዜውን ዝጋ' : 'Close Session'}
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 🌟 MODAL 2: LIVE CLASS ROSTER DRAWER */}
      <AnimatePresence>
        {showRosterModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-2xl w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4 max-h-[85vh] flex flex-col"
            >
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#0f4c9c]" />
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      {isAm ? 'የክፍሉ ተማሪዎች የቀጥታ ሮስተር' : 'Live Class Roster & Status'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {formatGradeAmharic(selectedSession?.grade)} • {sessionRoster.length} {isAm ? 'ተማሪዎች' : 'students'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowRosterModal(false)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Live Progress Bar & Bulk Unmarked Actions */}
              {sessionRoster.length > 0 && (
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-slate-600 dark:text-slate-300">
                      {isAm ? 'የምዝገባ ሂደት' : 'Check-in Progress'}:{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {rosterStatusCounts.all - rosterStatusCounts.unscanned} / {rosterStatusCounts.all}
                      </strong>
                    </span>
                    <span className="text-[#0f4c9c] dark:text-blue-400 font-black">
                      {Math.round(((rosterStatusCounts.all - rosterStatusCounts.unscanned) / rosterStatusCounts.all) * 100)}%
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-500 to-[#0f4c9c] transition-all duration-300"
                      style={{
                        width: `${Math.round(((rosterStatusCounts.all - rosterStatusCounts.unscanned) / rosterStatusCounts.all) * 100)}%`,
                      }}
                    />
                  </div>
                  {rosterStatusCounts.unscanned > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                        ⏳ {rosterStatusCounts.unscanned} {isAm ? 'ያልተመዘገቡ ተማሪዎች ቀርተዋል' : 'not yet arrived'}
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          disabled={isBulkMarkingRoster}
                          onClick={() => handleRosterBulkMarkUnmarked('Present')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold disabled:opacity-50 cursor-pointer"
                        >
                          {isAm ? 'ቀሪዎችን ተገኝቷል በል' : 'Mark Remaining Present'}
                        </button>
                        <button
                          type="button"
                          disabled={isBulkMarkingRoster}
                          onClick={() => handleRosterBulkMarkUnmarked('Absent')}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold disabled:opacity-50 cursor-pointer"
                        >
                          {isAm ? 'ቀሪዎችን አልተገኘም በል' : 'Mark Remaining Absent'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Search & Status Filter Bar inside Live Roster */}
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    placeholder={isAm ? 'ተማሪ በስም ወይም መለያ ፈልግ...' : 'Search student by name or ID...'}
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-white outline-none focus:border-[#0f4c9c]"
                  />
                </div>
                <div className="flex items-center gap-1 overflow-x-auto">
                  {[
                    { id: 'all', label: `${isAm ? 'ሁሉም' : 'All'} (${rosterStatusCounts.all})` },
                    { id: 'unscanned', label: `${isAm ? 'ያልተቃኙ' : 'Pending'} (${rosterStatusCounts.unscanned})` },
                    { id: 'Present', label: `${isAm ? 'ተገኝተዋል' : 'Present'} (${rosterStatusCounts.Present})` },
                    { id: 'Late', label: `${isAm ? 'ዘግይተዋል' : 'Late'} (${rosterStatusCounts.Late})` },
                    { id: 'Excused', label: `${isAm ? 'ፈቃድ' : 'Excused'} (${rosterStatusCounts.Excused})` },
                    { id: 'Absent', label: `${isAm ? 'ቀሪ' : 'Absent'} (${rosterStatusCounts.Absent})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setRosterStatusFilter(tab.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                        rosterStatusFilter === tab.id
                          ? 'bg-[#0f4c9c] text-white shadow-xs'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Inline Preset Excuse Reason Bar */}
              {excusePromptStudent && (
                <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-blue-900 dark:text-blue-200">
                      📋 {excusePromptStudent.name} — {isAm ? 'የፈቃድ ምክንያት ይምረጡ' : 'Select excuse reason'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setExcusePromptStudent(null);
                        setExcuseReasonDraft('');
                      }}
                      className="text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {['ህመም', 'ጉዞ', 'የቤተሰብ ጉዳይ', 'ፈተና', 'የሥራ ጫና'].map((reason) => (
                      <button
                        key={reason}
                        type="button"
                        onClick={() => {
                          handleRosterQuickMark(excusePromptStudent, 'Excused', reason);
                          setExcusePromptStudent(null);
                          setExcuseReasonDraft('');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-700 text-blue-700 dark:text-blue-300 font-bold hover:bg-blue-600 hover:text-white transition-colors cursor-pointer"
                      >
                        {reason}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={excuseReasonDraft}
                      onChange={(e) => setExcuseReasonDraft(e.target.value)}
                      placeholder={isAm ? 'ሌላ ምክንያት ይጻፉ...' : 'Other reason...'}
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-700 bg-white dark:bg-slate-900 text-xs outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        handleRosterQuickMark(excusePromptStudent, 'Excused', excuseReasonDraft.trim() || 'በፈቃድ');
                        setExcusePromptStudent(null);
                        setExcuseReasonDraft('');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-bold cursor-pointer"
                    >
                      {isAm ? 'አስቀምጥ' : 'Save'}
                    </button>
                  </div>
                </div>
              )}

              {/* Table / List with Interactive One-Tap Check-In */}
              <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                {rosterLoading ? (
                  <div className="py-12 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-[#0f4c9c]" />
                    <span>{isAm ? 'ሮስተር እየተጫነ ነው...' : 'Loading roster...'}</span>
                  </div>
                ) : filteredSessionRoster.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    {isAm ? 'በዚህ ማጣሪያ ውስጥ ተማሪ አልተገኘም' : 'No students match this filter'}
                  </div>
                ) : (
                  filteredSessionRoster.map((s, idx) => (
                    <div
                      key={s.studentId}
                      className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-5 text-center font-mono text-slate-400 font-bold shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <span className="font-bold text-slate-900 dark:text-white block truncate">
                            {s.name}
                          </span>
                          <span className="text-[10px] text-slate-400 block truncate">
                            {s.code ? `ID: ${s.code}` : ''} {s.phone ? `• ${s.phone}` : ''}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 flex-wrap shrink-0">
                        {[
                          { value: 'Present', label: isAm ? 'ተገኝቷል' : 'Present', active: 'bg-emerald-600 text-white' },
                          { value: 'Late', label: isAm ? 'ዘግይቷል' : 'Late', active: 'bg-amber-500 text-white' },
                          { value: 'Excused', label: isAm ? 'ፈቃድ' : 'Excused', active: 'bg-blue-600 text-white' },
                          { value: 'Absent', label: isAm ? 'ቀሪ' : 'Absent', active: 'bg-rose-600 text-white' },
                        ].map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={updatingRosterId === s.studentId}
                            onClick={() => {
                              if (opt.value === 'Excused') {
                                setExcusePromptStudent(s);
                                setExcuseReasonDraft(s.excuseReason || '');
                              } else {
                                handleRosterQuickMark(s, opt.value);
                              }
                            }}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer disabled:opacity-50 ${
                              s.status === opt.value
                                ? `${opt.active} shadow-xs`
                                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <Button
                  onClick={() => setShowRosterModal(false)}
                  className="bg-[#0f4c9c] text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  {isAm ? 'ዝጋ' : 'Close'}
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default QRScanner;