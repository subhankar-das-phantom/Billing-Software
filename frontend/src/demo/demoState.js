/**
 * Bharat Enterprise — Demo Mode State Manager
 * Handles demo session lifecycle, tokens, and cache flushing.
 */
import { DEMO_ADMIN, DEMO_SUBSCRIPTION } from './demoData';
import { clearCache as clearApiCache } from '../services/api';
import { clearAllSWRCache } from '../hooks/useSWR';
import { queryClient } from '../lib/queryClient';

const DEMO_SESSION_ID_KEY = 'bharat_demo_session_id';

const generateDemoSessionId = () =>
  `demo_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

export const rotateDemoSessionId = () => {
  if (typeof window === 'undefined') return 'demo_ssr';
  const id = generateDemoSessionId();
  localStorage.setItem(DEMO_SESSION_ID_KEY, id);
  return id;
};

export const clearDemoSessionId = () => {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(DEMO_SESSION_ID_KEY);
};

export const getDemoSessionId = () => {
  if (typeof window === 'undefined') return 'demo_ssr';
  let id = localStorage.getItem(DEMO_SESSION_ID_KEY);
  if (!id) {
    id = generateDemoSessionId();
    localStorage.setItem(DEMO_SESSION_ID_KEY, id);
  }
  return id;
};

export const isDemoModeActive = () => {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem('isDemoMode') === 'true';
};

const clearAllCaches = () => {
  if (typeof window === 'undefined') return;
  try { clearAllSWRCache(); } catch {}
  try { clearApiCache(); } catch {}
  try { queryClient.clear(); } catch {}
};

export const enterDemoMode = (navigate) => {
  if (typeof window === 'undefined') return;

  // Clear any existing session first
  clearAllCaches();
  localStorage.removeItem('user');

  // Seed demo session synchronously with fresh isolated demoSessionId
  // Note: No 'token' in localStorage — demo mode is identified by isDemoMode flag.
  // The mock adapter intercepts all requests before they reach the network.
  localStorage.setItem(DEMO_SESSION_ID_KEY, generateDemoSessionId());
  localStorage.setItem('isDemoMode', 'true');
  localStorage.setItem('userRole', 'admin');
  localStorage.setItem('admin', JSON.stringify(DEMO_ADMIN));
  localStorage.setItem(
    'cached_subscription',
    JSON.stringify({ ownerKey: 'demo:admin', info: DEMO_SUBSCRIPTION }),
  );

  if (navigate) {
    navigate('/dashboard');
  } else {
    window.location.href = '/dashboard';
  }
};

export const exitDemoMode = (navigate) => {
  if (typeof window === 'undefined') return;

  clearAllCaches();

  localStorage.removeItem(DEMO_SESSION_ID_KEY);
  localStorage.removeItem('isDemoMode');
  localStorage.removeItem('token');
  localStorage.removeItem('admin');
  localStorage.removeItem('user');
  localStorage.removeItem('userRole');
  localStorage.removeItem('lastLoginTime');
  localStorage.removeItem('cached_subscription');

  if (navigate) {
    navigate('/login');
  } else {
    window.location.href = '/login';
  }
};
