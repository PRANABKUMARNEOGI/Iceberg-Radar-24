import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Shield,
  ShieldCheck,
  Mail,
  Lock,
  User,
  Phone,
  Globe,
  X,
  Eye,
  EyeOff,
  AlertTriangle,
  Clock,
  CheckCircle2,
  RefreshCw,
  Loader2,
  KeyRound,
} from 'lucide-react';

const STORAGE_USERS_KEY = 'iceberg_radar_operators_v2';
const LOCKOUT_KEY = 'iceberg_radar_auth_lock_v1';
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
const FACEBOOK_APP_ID = import.meta.env.VITE_FACEBOOK_APP_ID || '';
const API_BASE = import.meta.env.VITE_API_URL || '';
const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';
const USE_BACKEND_AUTH = import.meta.env.VITE_USE_BACKEND_AUTH === 'true';

const MAX_FAILED_ATTEMPTS = 5;
const MIN_HUMAN_SUBMIT_MS = 1500;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const OPERATOR_ID_REGEX = /^[a-zA-Z0-9._@-]{3,64}$/;
const PHONE_REGEX = /^[+0-9\s\-()]{7,20}$/;

function loadOperators() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_USERS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOperators(users) {
  localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(users));
}

function loadLockState() {
  try {
    return JSON.parse(localStorage.getItem(LOCKOUT_KEY) || '{"fails":0,"until":0}');
  } catch {
    return { fails: 0, until: 0 };
  }
}

function saveLockState(state) {
  try {
    localStorage.setItem(LOCKOUT_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

// PBKDF2-SHA256 helper for local dev mode (never stores plaintext passwords)
async function hashPasswordPBKDF2(password, saltHex) {
  if (!window.crypto?.subtle) {
    throw new Error('Secure Web Crypto unavailable. Use HTTPS/localhost or enable backend auth.');
  }
  const encoder = new TextEncoder();
  const saltBytes = saltHex
    ? new Uint8Array(saltHex.match(/.{1,2}/g).map((b) => parseInt(b, 16)))
    : window.crypto.getRandomValues(new Uint8Array(16));

  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const bits = await window.crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 120000, hash: 'SHA-256' },
    keyMaterial,
    256
  );

  const hashHex = Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const outSaltHex = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return { hashHex, saltHex: outSaltHex };
}

function loadScript(src, id) {
  return new Promise((resolve, reject) => {
    const existing = document.getElementById(id);
    if (existing) {
      if (existing.dataset.loaded === 'true') return resolve();
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', reject, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.id = id;
    script.src = src;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      script.dataset.loaded = 'true';
      resolve();
    };
    script.onerror = () => reject(new Error(`Failed to load script: ${id}`));
    document.body.appendChild(script);
  });
}

async function verifyOAuthOnBackend(provider, payload) {
  const res = await fetch(`${API_BASE}/api/auth/oauth/${provider}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.user) {
    throw new Error(data?.message || data?.detail || `${provider} verification failed on server.`);
  }
  return data;
}

function requestGoogleToken() {
  return new Promise((resolve, reject) => {
    if (!window.google?.accounts?.oauth2) {
      reject(new Error('Google Identity Services did not initialize.'));
      return;
    }
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: 'openid profile email',
      prompt: 'select_account',
      callback: (response) => {
        if (response?.error || !response?.access_token) {
          reject(new Error(response?.error_description || 'Google sign-in was cancelled.'));
          return;
        }
        resolve(response.access_token);
      },
    });
    client.requestAccessToken();
  });
}

function requestFacebookToken() {
  return new Promise((resolve, reject) => {
    if (!window.FB) {
      reject(new Error('Facebook SDK did not initialize.'));
      return;
    }
    window.FB.init({
      appId: FACEBOOK_APP_ID,
      cookie: true,
      xfbml: false,
      version: 'v21.0',
    });
    window.FB.login(
      (response) => {
        const auth = response?.authResponse;
        if (!auth?.accessToken) {
          reject(new Error('Facebook sign-in was cancelled or not authorized.'));
          return;
        }
        resolve({ accessToken: auth.accessToken, userID: auth.userID });
      },
      { scope: 'public_profile,email' }
    );
  });
}

// Local-dev fallback distorted canvas challenge (only used when VITE_TURNSTILE_SITE_KEY is absent)
const CHALLENGE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function makeChallengeCode() {
  const bytes = new Uint8Array(6);
  if (window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes)
    .map((b) => CHALLENGE_CHARS[b % CHALLENGE_CHARS.length])
    .join('');
}

function DevCanvasChallenge({ code, onRefresh, value, onChange, disabled }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, w, h);

    // Subtle grid noise lines
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.15 + Math.random() * 0.25})`;
      ctx.lineWidth = 1 + Math.random();
      ctx.beginPath();
      ctx.moveTo(Math.random() * w, Math.random() * h);
      ctx.bezierCurveTo(
        Math.random() * w,
        Math.random() * h,
        Math.random() * w,
        Math.random() * h,
        Math.random() * w,
        Math.random() * h
      );
      ctx.stroke();
    }

    // Interference dots
    for (let i = 0; i < 45; i++) {
      ctx.fillStyle = `rgba(148, 163, 184, ${0.2 + Math.random() * 0.45})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }

    // Draw jittered characters
    ctx.textBaseline = 'middle';
    const step = w / (code.length + 1);
    for (let i = 0; i < code.length; i++) {
      ctx.save();
      const x = step * (i + 1) + (Math.random() - 0.5) * 4;
      const y = h / 2 + (Math.random() - 0.5) * 8;
      ctx.translate(x, y);
      ctx.rotate((Math.random() - 0.5) * 0.42);
      ctx.font = `bold ${20 + Math.floor(Math.random() * 4)}px monospace`;
      ctx.fillStyle = i % 2 === 0 ? '#67e8f9' : '#e2e8f0';
      ctx.fillText(code[i], -6, 0);
      ctx.restore();
    }
  }, [code]);

  return (
    <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-400 font-bold flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5" /> Human Verification
        </span>
        <button
          type="button"
          disabled={disabled}
          onClick={onRefresh}
          className="text-[10px] text-slate-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className="w-3 h-3" /> New Code
        </button>
      </div>

      <div className="flex items-center gap-2">
        <canvas
          ref={canvasRef}
          width={156}
          height={42}
          aria-label="Verification code image"
          className="rounded-lg border border-slate-700/80 shrink-0 select-none"
        />
        <input
          type="text"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
          placeholder="Enter code"
          autoComplete="off"
          spellCheck={false}
          className="flex-1 min-w-0 bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded-lg px-2.5 py-2.5 text-xs font-mono tracking-widest text-white uppercase outline-none"
        />
      </div>

      <p className="text-[9.5px] text-amber-400/90 flex items-start gap-1 leading-snug">
        <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
        <span>
          Dev fallback active. Set <code className="font-mono">VITE_TURNSTILE_SITE_KEY</code> &amp;{' '}
          <code className="font-mono">VITE_USE_BACKEND_AUTH=true</code> for production bot defense.
        </span>
      </p>
    </div>
  );
}

function getPasswordChecks(pw) {
  return [
    { label: '10+ chars', pass: pw.length >= 10 },
    { label: 'Uppercase', pass: /[A-Z]/.test(pw) },
    { label: 'Lowercase', pass: /[a-z]/.test(pw) },
    { label: 'Number', pass: /\d/.test(pw) },
    { label: 'Symbol', pass: /[^A-Za-z0-9]/.test(pw) },
  ];
}

export default function Login({ onSuccess, onLogin, setIsLoggedIn, onClose }) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showForgotHint, setShowForgotHint] = useState(false);

  // Bot defense state
  const formOpenedAtRef = useRef(Date.now());
  const [honeypot, setHoneypot] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const turnstileContainerRef = useRef(null);
  const turnstileWidgetIdRef = useRef(null);
  const [challengeCode, setChallengeCode] = useState(() => makeChallengeCode());
  const [challengeInput, setChallengeInput] = useState('');

  // Lockout / exponential cooldown state
  const [lockState, setLockState] = useState(loadLockState);
  const [nowMs, setNowMs] = useState(Date.now());

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    operatorId: '',
    password: '',
  });

  const remainingLockSec = Math.max(0, Math.ceil((lockState.until - nowMs) / 1000));
  const isLocked = remainingLockSec > 0;

  useEffect(() => {
    if (!isLocked) return undefined;
    const timer = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(timer);
  }, [isLocked]);

  // Escape key closes modal (when not submitting)
  useEffect(() => {
    if (!onClose) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, submitting]);

  // Mount Cloudflare Turnstile widget when VITE_TURNSTILE_SITE_KEY is configured
  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return undefined;
    let cancelled = false;

    loadScript(
      'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
      'cf-turnstile-script'
    )
      .then(() => {
        if (cancelled || !window.turnstile || !turnstileContainerRef.current) return;
        turnstileWidgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          theme: 'dark',
          callback: (token) => {
            setTurnstileToken(token);
            setError('');
          },
          'expired-callback': () => setTurnstileToken(''),
          'error-callback': () => {
            setTurnstileToken('');
            setError('Bot verification failed to load. Please retry.');
          },
        });
      })
      .catch(() => {
        if (!cancelled) setError('Unable to load Cloudflare Turnstile verification.');
      });

    return () => {
      cancelled = true;
      if (window.turnstile && turnstileWidgetIdRef.current != null) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {
          // ignore cleanup race
        }
        turnstileWidgetIdRef.current = null;
      }
    };
  }, []);

  const resetBotChallenge = useCallback(() => {
    setTurnstileToken('');
    if (window.turnstile && turnstileWidgetIdRef.current != null) {
      try {
        window.turnstile.reset(turnstileWidgetIdRef.current);
      } catch {
        // ignore reset race
      }
    }
    setChallengeCode(makeChallengeCode());
    setChallengeInput('');
  }, []);

  const recordFailure = useCallback((message) => {
    setLockState((prev) => {
      const fails = prev.fails + 1;
      let until = prev.until;
      if (fails >= MAX_FAILED_ATTEMPTS) {
        const exponent = Math.min(fails - MAX_FAILED_ATTEMPTS, 4);
        const cooldownMs = Math.min(30000 * 2 ** exponent, 300000);
        until = Date.now() + cooldownMs;
      }
      const next = { fails, until };
      saveLockState(next);
      return next;
    });
    setNowMs(Date.now());
    setError(message);
    resetBotChallenge();
  }, [resetBotChallenge]);

  const clearFailures = useCallback(() => {
    const clean = { fails: 0, until: 0 };
    setLockState(clean);
    saveLockState(clean);
  }, []);

  const passwordChecks = useMemo(() => getPasswordChecks(formData.password), [formData.password]);
  const passedChecks = passwordChecks.filter((c) => c.pass).length;

  const handleChange = (e) => {
    if (error) setError('');
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const switchMode = (nextSignUp) => {
    setIsSignUp(nextSignUp);
    setError('');
    setShowForgotHint(false);
    setHoneypot('');
    formOpenedAtRef.current = Date.now();
    resetBotChallenge();
  };

  const verifyAntiBot = () => {
    // 1. Silent honeypot rejection (never tell bots which trap triggered)
    if (honeypot.trim().length > 0) {
      recordFailure('Verification failed. Please try again.');
      return false;
    }

    // 2. Minimum human interaction time
    if (Date.now() - formOpenedAtRef.current < MIN_HUMAN_SUBMIT_MS) {
      recordFailure('Submission was too fast. Please wait a moment and verify again.');
      return false;
    }

    // 3. Real Turnstile token when configured
    if (TURNSTILE_SITE_KEY) {
      if (!turnstileToken) {
        setError('Please complete the bot protection check before continuing.');
        return false;
      }
      return true;
    }

    // 4. Dev-mode fallback canvas challenge
    if (challengeInput.trim().toUpperCase() !== challengeCode.toUpperCase()) {
      recordFailure('Human verification code did not match. Please try again.');
      return false;
    }
    return true;
  };

  const completeAuth = (userData) => {
    clearFailures();
    const safeSession = {
      operatorId: userData.operatorId || userData.id || 'OPERATOR',
      name: userData.name || userData.operatorId || 'Polar Operator',
      email: userData.email || '',
      role: userData.role || 'Cryo-Analyst',
      clearance: userData.clearance || 'Level 2 • Field Permit Access',
    };
    localStorage.setItem('isAuthenticated', 'true');
    localStorage.setItem('operatorSession', JSON.stringify(safeSession));
    if (typeof onSuccess === 'function') onSuccess(safeSession);
    if (typeof onLogin === 'function') onLogin(safeSession);
    if (typeof setIsLoggedIn === 'function') setIsLoggedIn(true);
  };

  const handleSocialLogin = async (provider) => {
    if (isLocked) {
      setError(`Too many attempts. Try again in ${remainingLockSec}s.`);
      return;
    }
    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setError('Complete the verification check below before using quick sign-in.');
      return;
    }
    if (honeypot.trim().length > 0) {
      recordFailure('Verification failed. Please try again.');
      return;
    }

    setError('');
    setSubmitting(true);

    try {
      if (provider === 'Google') {
        if (!GOOGLE_CLIENT_ID) {
          throw new Error('Missing VITE_GOOGLE_CLIENT_ID in your .env file.');
        }
        await loadScript('https://accounts.google.com/gsi/client', 'google-gsi-script');
        const accessToken = await requestGoogleToken();
        const data = await verifyOAuthOnBackend('google', { accessToken, turnstileToken });
        completeAuth(data.user);
        return;
      }

      if (provider === 'Facebook') {
        if (!FACEBOOK_APP_ID) {
          throw new Error('Missing VITE_FACEBOOK_APP_ID in your .env file.');
        }
        await loadScript('https://connect.facebook.net/en_US/sdk.js', 'facebook-jssdk');
        const authPayload = await requestFacebookToken();
        const data = await verifyOAuthOnBackend('facebook', { ...authPayload, turnstileToken });
        completeAuth(data.user);
      }
    } catch (err) {
      recordFailure(err instanceof Error ? err.message : `${provider} sign-in failed.`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    if (isLocked) {
      setError(`Account temporarily locked. Try again in ${remainingLockSec}s.`);
      return;
    }

    setError('');

    const operatorId = formData.operatorId.trim();
    const password = formData.password;
    const email = formData.email.trim().toLowerCase();
    const name = formData.name.trim();
    const phone = formData.phone.trim();

    if (!OPERATOR_ID_REGEX.test(operatorId)) {
      setError('Enter a valid Operator ID or email (3–64 valid characters).');
      return;
    }

    if (isSignUp) {
      if (name.length < 2) {
        setError('Full name is required for registration.');
        return;
      }
      if (!EMAIL_REGEX.test(email)) {
        setError('Please enter a valid institutional email address.');
        return;
      }
      if (!PHONE_REGEX.test(phone)) {
        setError('Please enter a valid mobile number.');
        return;
      }
      if (passedChecks < 5) {
        setError('Password must meet all security requirements shown below.');
        return;
      }
    } else if (!password || password.length < 6) {
      setError('Please enter your password.');
      return;
    }

    if (!verifyAntiBot()) return;

    setSubmitting(true);
    try {
      if (USE_BACKEND_AUTH) {
        const endpoint = isSignUp ? '/api/auth/register' : '/api/auth/login';
        const res = await fetch(`${API_BASE}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include', // server sets HttpOnly; Secure; SameSite cookie
          body: JSON.stringify({
            name,
            email,
            phone,
            operatorId,
            password,
            turnstileToken,
            website: honeypot,
            elapsedMs: Date.now() - formOpenedAtRef.current,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          recordFailure(data?.message || data?.detail || 'Invalid credentials or verification failed.');
          return;
        }
        completeAuth(data.user || { operatorId, name, email });
        return;
      }

      // Local-dev PBKDF2 hashed storage (never saves raw passwords)
      const users = loadOperators();
      const normalizedId = operatorId.toLowerCase();

      if (isSignUp) {
        const exists = users.some(
          (u) =>
            u.operatorId.toLowerCase() === normalizedId ||
            (email && u.email && u.email.toLowerCase() === email)
        );
        if (exists) {
          recordFailure('Unable to register with those details.');
          return;
        }

        const { hashHex, saltHex } = await hashPasswordPBKDF2(password);
        saveOperators([
          ...users,
          { operatorId, name, email, phone, passwordHash: hashHex, salt: saltHex },
        ]);
        completeAuth({ operatorId, name, email });
        return;
      }

      const matched = users.find(
        (u) =>
          u.operatorId.toLowerCase() === normalizedId ||
          (u.email && u.email.toLowerCase() === normalizedId)
      );

      if (!matched || !matched.passwordHash || !matched.salt) {
        recordFailure('Invalid Operator ID or password.');
        return;
      }

      const { hashHex } = await hashPasswordPBKDF2(password, matched.salt);
      if (hashHex !== matched.passwordHash) {
        recordFailure('Invalid Operator ID or password.');
        return;
      }

      completeAuth({
        operatorId: matched.operatorId,
        name: matched.name,
        email: matched.email,
      });
    } catch (err) {
      recordFailure(err instanceof Error ? err.message : 'Unable to complete authentication.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="operator-login-title"
      onClick={() => {
        if (!submitting && onClose) onClose();
      }}
      className="fixed inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 z-[3500] font-sans overflow-y-auto"
    >
      {/* Background Glow */}
      <div className="fixed top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />

      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900/95 border border-cyan-500/25 backdrop-blur-xl rounded-3xl max-w-md w-full p-6 my-auto shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto relative z-10"
      >
        {onClose && (
          <button
            onClick={onClose}
            type="button"
            disabled={submitting}
            aria-label="Close login modal"
            className="absolute top-4 right-4 text-slate-400 hover:text-white p-1.5 rounded-lg bg-slate-800/70 hover:bg-slate-700 transition cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* Header */}
        <div className="text-center space-y-1">
          <div className="inline-flex p-2.5 bg-cyan-500/10 border border-cyan-500/30 rounded-2xl text-cyan-400 mb-1">
            <Shield className="w-6 h-6 animate-pulse" />
          </div>
          <h2
            id="operator-login-title"
            className="text-lg font-bold tracking-wide text-white uppercase font-mono"
          >
            {isSignUp ? 'Operator Registration' : 'Operator Login'}
          </h2>
          <p className="text-[11px] text-slate-400">
            {isSignUp
              ? 'Create protected credentials for 3D polar telemetry access'
              : 'Bot-protected portal access for cryosphere operations'}
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-semibold">
          <button
            type="button"
            onClick={() => switchMode(false)}
            className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer ${
              !isSignUp
                ? 'bg-cyan-500 text-slate-950 font-bold shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => switchMode(true)}
            className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer ${
              isSignUp
                ? 'bg-cyan-500 text-slate-950 font-bold shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign Up
          </button>
        </div>

        {/* Verified OAuth Buttons */}
        <div className="space-y-1.5">
          <p className="text-[10px] text-center uppercase tracking-wider text-slate-500 font-bold">
            {isSignUp ? 'Quick Register With' : 'Quick Sign In With'}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={submitting || isLocked}
              onClick={() => handleSocialLogin('Google')}
              className="flex items-center justify-center gap-2 py-2 px-3 bg-slate-950 hover:bg-slate-800 disabled:opacity-50 border border-slate-800 hover:border-cyan-500/40 rounded-xl text-xs text-slate-200 transition font-medium cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.5 1 3.7 3.6 1.9 7.3l3.7 2.9C6.5 7.3 9 5 12 5z" />
                <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.6h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.9z" />
                <path fill="#FBBC05" d="M5.6 14.8c-.2-.7-.4-1.5-.4-2.3s.2-1.6.4-2.3L1.9 7.3C.7 9.7 0 12.3 0 15s.7 5.3 1.9 7.7l3.7-2.9z" />
                <path fill="#34A853" d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3 0-5.5-2.3-6.4-5.2L1.9 16C3.7 19.7 7.5 23 12 23z" />
              </svg>
              Google
            </button>

            <button
              type="button"
              disabled={submitting || isLocked}
              onClick={() => handleSocialLogin('Facebook')}
              className="flex items-center justify-center gap-2 py-2 px-3 bg-slate-950 hover:bg-slate-800 disabled:opacity-50 border border-slate-800 hover:border-cyan-500/40 rounded-xl text-xs text-slate-200 transition font-medium cursor-pointer"
            >
              <svg className="w-4 h-4 fill-blue-500" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M24 12.1C24 5.4 18.6 0 12 0S0 5.4 0 12.1C0 18.1 4.4 23.1 10.1 24v-8.4H7.1v-3.5h3V9.5c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9v2.2h3.4l-.5 3.5h-2.8V24C19.6 23.1 24 18.1 24 12.1z" />
              </svg>
              Facebook
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex-1 h-px bg-slate-800" />
          <span className="text-[10px] text-slate-500 font-mono uppercase">Credentials</span>
          <div className="flex-1 h-px bg-slate-800" />
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-3" noValidate>
          {/* Honeypot trap field — hidden from humans & screen readers */}
          <div
            aria-hidden="true"
            style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, overflow: 'hidden' }}
          >
            <label htmlFor="website-trap">Website</label>
            <input
              id="website-trap"
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>

          {isSignUp && (
            <>
              <div className="space-y-1">
                <label className="text-[10px] font-mono text-cyan-400 uppercase font-bold tracking-wider">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    name="name"
                    maxLength={80}
                    placeholder="Dr. Operator Name"
                    value={formData.name}
                    onChange={handleChange}
                    autoComplete="name"
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-400 rounded-xl pl-9 pr-3 py-2 text-xs text-white outline-none transition"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-mono text-cyan-400 uppercase font-bold tracking-wider">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    name="email"
                    maxLength={120}
                    placeholder="operator@cryosphere.org"
                    value={formData.email}
                    onChange={handleChange}
                    autoComplete="email"
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-400 rounded-xl pl-9 pr-3 py-2 text-xs text-white outline-none transition"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-mono text-cyan-400 uppercase font-bold tracking-wider">
                  Mobile Number
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="tel"
                    name="phone"
                    maxLength={20}
                    placeholder="+91 98XXX XXXXX"
                    value={formData.phone}
                    onChange={handleChange}
                    autoComplete="tel"
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-400 rounded-xl pl-9 pr-3 py-2 text-xs text-white outline-none transition"
                  />
                </div>
              </div>
            </>
          )}

          <div className="space-y-1">
            <label className="text-[10px] font-mono text-cyan-400 uppercase font-bold tracking-wider">
              {isSignUp ? 'Assign Operator ID' : 'Operator ID / Email'}
            </label>
            <div className="relative">
              <Globe className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                name="operatorId"
                maxLength={64}
                placeholder="OP-8042 or email"
                value={formData.operatorId}
                onChange={handleChange}
                autoComplete="username"
                className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-400 rounded-xl pl-9 pr-3 py-2 text-xs text-white outline-none transition font-mono"
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-mono text-cyan-400 uppercase font-bold tracking-wider">
                {isSignUp ? 'Set Password' : 'Access Code / Password'}
              </label>
              {!isSignUp && (
                <button
                  type="button"
                  onClick={() => setShowForgotHint((p) => !p)}
                  className="text-[10px] text-slate-400 hover:text-cyan-400 cursor-pointer flex items-center gap-1"
                >
                  <KeyRound className="w-3 h-3" /> Forgot?
                </button>
              )}
            </div>
            <div className="relative">
              <Lock className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                type={showPassword ? 'text' : 'password'}
                name="password"
                maxLength={128}
                placeholder="••••••••••••"
                value={formData.password}
                onChange={handleChange}
                autoComplete={isSignUp ? 'new-password' : 'current-password'}
                className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-400 rounded-xl pl-9 pr-10 py-2 text-xs text-white outline-none transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((p) => !p)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-2 text-slate-500 hover:text-cyan-300 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {showForgotHint && !isSignUp && (
              <p className="text-[10px] text-slate-400 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5">
                Contact your station security administrator or use Google/Facebook SSO if enabled on your account.
              </p>
            )}

            {/* Password strength checklist on Sign Up */}
            {isSignUp && (
              <div className="pt-1 space-y-1.5">
                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    style={{ width: `${(passedChecks / 5) * 100}%` }}
                    className={`h-full transition-all duration-300 ${
                      passedChecks <= 2
                        ? 'bg-rose-500'
                        : passedChecks <= 4
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                    }`}
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {passwordChecks.map((chk) => (
                    <span
                      key={chk.label}
                      className={`inline-flex items-center gap-0.5 text-[9.5px] px-1.5 py-0.5 rounded font-mono ${
                        chk.pass
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'bg-slate-950 text-slate-500 border border-slate-800'
                      }`}
                    >
                      {chk.pass && <CheckCircle2 className="w-2.5 h-2.5" />}
                      {chk.label}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Bot Protection Widget: Real Cloudflare Turnstile OR Dev Canvas Fallback */}
          {TURNSTILE_SITE_KEY ? (
            <div className="flex flex-col items-center gap-1 pt-1">
              <div ref={turnstileContainerRef} className="min-h-[65px]" />
              <span className="text-[9.5px] text-slate-500 font-mono flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-emerald-400" /> Protected by Cloudflare Turnstile
              </span>
            </div>
          ) : (
            <DevCanvasChallenge
              code={challengeCode}
              onRefresh={() => {
                setChallengeCode(makeChallengeCode());
                setChallengeInput('');
              }}
              value={challengeInput}
              onChange={setChallengeInput}
              disabled={submitting || isLocked}
            />
          )}

          {/* Lockout Countdown Banner */}
          {isLocked && (
            <div className="flex items-center gap-2 text-xs text-amber-300 bg-amber-950/50 border border-amber-500/40 rounded-xl px-3 py-2 font-mono">
              <Clock className="w-4 h-4 shrink-0" />
              <span>Too many failed attempts. Retry in {remainingLockSec}s.</span>
            </div>
          )}

          {/* Error Banner */}
          {error && !isLocked && (
            <div
              role="alert"
              className="flex items-start gap-2 text-xs text-rose-300 bg-rose-950/50 border border-rose-500/35 rounded-xl px-3 py-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || isLocked}
            className="w-full py-3 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-slate-950 font-bold text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-cyan-500/20 transition-all duration-200 cursor-pointer flex items-center justify-center gap-2"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Verifying Security Check...
              </>
            ) : isLocked ? (
              `Locked (${remainingLockSec}s)`
            ) : isSignUp ? (
              'Register & Access Portal'
            ) : (
              'Verify & Log In'
            )}
          </button>

          <p className="text-[9.5px] text-center text-slate-500 font-mono">
            Mode: {USE_BACKEND_AUTH ? 'Server-Verified Auth (HttpOnly Cookie)' : 'Local Dev Mode (PBKDF2 Hashed)'}
          </p>
        </form>
      </div>
    </div>
  );
}