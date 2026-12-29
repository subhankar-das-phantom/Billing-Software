/**
 * Bharat Enterprise — Demo Mode State Manager
 * Handles demo session lifecycle, tokens, and cache flushing.
 */
import { DEMO_ADMIN, DEMO_SUBSCRIPTION } from './demoData';
import { clearCache as clearApiCache } from '../services/api';
import { clearAllSWRCache } from '../hooks/useSWR';
import { queryClient } from '../lib/queryClient';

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

  // Seed demo session synchronously
  // Note: No 'token' in localStorage — demo mode is identified by isDemoMode flag.
  // The mock adapter intercepts all requests before they reach the network.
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
