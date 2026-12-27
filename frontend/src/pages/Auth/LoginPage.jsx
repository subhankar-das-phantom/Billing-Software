import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  LogIn,
  Mail,
  Lock,
  ArrowLeft,
  ArrowRight,
  Loader2,
  Eye,
  EyeOff,
  Sun,
  Moon,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useTheme } from '../../contexts/ThemeContext';
import '../Landing/landing-editorial.css';
import BharatBrandMark from '../Landing/components/BharatBrandMark';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [focusedField, setFocusedField] = useState(null);
  const navigate = useNavigate();
  const { login, startDemoMode } = useAuth();
  const { error: showError } = useToast();
  const { isDark, toggleTheme } = useTheme();

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!email || !password) {
      showError('Please enter email and password');
      return;
    }

    setLoading(true);
    const startTime = Date.now();
    try {
      const result = await login(email, password);
      if (result?.success) {
        navigate('/dashboard');
      }
    } catch (err) {
      // Hold loading state for at least 400ms so rapid local network 401 rejections (~20ms) don't trigger a 1-frame button flick
      const elapsed = Date.now() - startTime;
      const MIN_LOADING_MS = 400;
      if (elapsed < MIN_LOADING_MS) {
        await new Promise((resolve) => setTimeout(resolve, MIN_LOADING_MS - elapsed));
      }
      showError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="be-folio-root material-paper-laid min-h-screen flex flex-col justify-between overflow-x-clip antialiased">
      {/* Minimal Top Utility Bar */}
      <header className="w-full border-b border-[var(--be-border)]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link
            to="/landing"
            className="be-focus-ring inline-flex items-center gap-2 min-h-[44px] pr-2 text-xs sm:text-sm font-medium text-[var(--be-text-secondary)] hover:text-[var(--be-text-primary)] transition-colors rounded-sm"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Back to Home</span>
          </Link>

          <div className="flex items-center gap-3">
            <Link to="/landing" className="be-focus-ring hidden sm:inline-flex rounded-sm py-1" aria-label="Bharat Enterprise Home">
              <BharatBrandMark size="sm" />
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              className="be-focus-ring be-btn-paper inline-flex items-center justify-center w-11 h-11 rounded-sm"
              title={isDark ? 'Switch to Light Paper Mode' : 'Switch to Dark Mode'}
              aria-label={isDark ? 'Switch to Light Paper Mode' : 'Switch to Dark Mode'}
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-[var(--be-copper)] pointer-events-none" />
              ) : (
                <Moon className="w-4 h-4 text-[var(--be-text-primary)] pointer-events-none" />
              )}
            </button>
          </div>

          {/* Super Admin Control Plane Switch */}
          <div className="mt-4 pt-4 border-t border-slate-800/80 text-center">
            <a
              href={import.meta.env.VITE_PLATFORM_URL || 'http://localhost:5174'}
              className="inline-flex items-center gap-1.5 text-xs text-cyan-400 hover:text-cyan-300 font-mono tracking-tight transition-colors py-1 px-2.5 rounded-lg hover:bg-slate-800/60 border border-transparent hover:border-slate-700/60"
            >
              <Shield className="w-3.5 h-3.5 text-cyan-400" />
              <span>Platform Operator? Open Super Admin Console &rarr;</span>
            </a>
          </div>
        </div>
      </header>

      {/* Main Split Editorial Stationery Spread */}
      <main className="flex-1 flex items-center py-8 sm:py-10">
        <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Left 5 Columns: Business Counter Framing */}
            <div className="lg:col-span-5 space-y-6">
              <div className="sm:hidden">
                <BharatBrandMark size="sm" />
              </div>

              <div className="space-y-3">
                <span className="be-font-mono text-[11px] uppercase tracking-[0.14em] font-semibold text-[var(--be-copper)] block">
                  Counter &amp; Office Login
                </span>
                <h1 className="be-font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-bold tracking-[-0.03em] leading-[1.06] text-[var(--be-text-primary)]">
                  Sign in to your shop workspace.
                </h1>
                <p className="text-sm sm:text-base text-[var(--be-text-secondary)] leading-relaxed max-w-md">
                  Raise GST invoices in seconds, monitor expiry-wise batches, print A4 or thermal bills, and follow up on customer Khata balances.
                </p>
              </div>

              <div className="border-y border-[var(--be-border)] divide-y divide-[var(--be-border)] text-xs sm:text-sm max-w-md">
                <div className="py-3 flex items-baseline justify-between gap-4">
                  <span className="font-semibold text-[var(--be-text-primary)]">GST Billing</span>
                  <span className="text-[var(--be-text-secondary)] text-right">A4 Dual-Copy, 80mm &amp; 58mm POS</span>
                </div>
                <div className="py-3 flex items-baseline justify-between gap-4">
                  <span className="font-semibold text-[var(--be-text-primary)]">Expiry Tracking</span>
                  <span className="text-[var(--be-text-secondary)] text-right">Earliest-expiry stock picked first</span>
                </div>
                <div className="py-3 flex items-baseline justify-between gap-4">
                  <span className="font-semibold text-[var(--be-text-primary)]">Customer Khata</span>
                  <span className="text-[var(--be-text-secondary)] text-right">Bills, UPI receipts &amp; credit notes</span>
                </div>
              </div>
            </div>

            {/* Right 7 Columns: Archival Ivory Sign-In Ledger Sheet (Zero Frame-0 CLS) */}
            <div className="lg:col-span-7 flex justify-center lg:justify-end">
              <div className="w-full max-w-[440px] be-paper-sheet be-fore-edge rounded-[2px] p-6 sm:p-8 mr-2">
                {/* Sheet Header Rule */}
                <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b-2 border-[var(--be-text-primary)] mb-6">
                  <div>
                    <h2 className="be-font-display text-xl sm:text-2xl font-bold text-[var(--be-text-primary)] leading-tight">
                      Sign In
                    </h2>
                    <p className="text-xs text-[var(--be-text-secondary)] mt-0.5">
                      Welcome back — enter your account credentials below.
                    </p>
                  </div>
                  <span className="be-font-mono text-[10px] uppercase tracking-wider font-bold text-[var(--be-copper)]">
                    Authorized
                  </span>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  {/* Email Field */}
                  <div>
                    <label className="be-auth-label" htmlFor="email">
                      <Mail size={14} className="text-[var(--be-text-tertiary)] shrink-0" />
                      <span>Email Address</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <Mail
                          size={17}
                          className={focusedField === 'email' ? 'text-[var(--be-copper)]' : 'text-[var(--be-text-tertiary)]'}
                          style={{ transition: 'color 0.15s' }}
                        />
                      </div>
                      <input
                        id="email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        onFocus={() => setFocusedField('email')}
                        onBlur={() => setFocusedField(null)}
                        className="be-auth-input pl-10 pr-4"
                        placeholder="email@example.com"
                        autoComplete="email"
                        disabled={loading}
                      />
                    </div>
                  </div>

                  {/* Password Field */}
                  <div>
                    <label className="be-auth-label" htmlFor="password">
                      <Lock size={14} className="text-[var(--be-text-tertiary)] shrink-0" />
                      <span>Password</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <Lock
                          size={17}
                          className={focusedField === 'password' ? 'text-[var(--be-copper)]' : 'text-[var(--be-text-tertiary)]'}
                          style={{ transition: 'color 0.15s' }}
                        />
                      </div>
                      <input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        onFocus={() => setFocusedField('password')}
                        onBlur={() => setFocusedField(null)}
                        className="be-auth-input pl-10 pr-11"
                        placeholder="••••••••"
                        autoComplete="current-password"
                        disabled={loading}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="be-focus-ring absolute inset-y-0 right-0 min-w-[44px] flex items-center justify-center text-[var(--be-text-tertiary)] hover:text-[var(--be-copper)] transition-colors"
                      >
                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                  </div>

                  {/* Submit Button */}
                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={loading}
                      className="be-focus-ring be-btn-copper w-full min-h-[46px] px-5 py-3 rounded-sm text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-65 disabled:cursor-not-allowed"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Signing in...</span>
                        </>
                      ) : (
                        <>
                          <LogIn className="w-4 h-4" />
                          <span>Sign In</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </div>
                </form>

                {/* Divider */}
                <div className="relative my-6">
                  <div className="absolute inset-0 flex items-center" aria-hidden="true">
                    <div className="w-full border-t border-[var(--be-border)]" />
                  </div>
                  <div className="relative flex justify-center">
                    <span className="bg-[var(--be-surface)] px-3 be-font-mono text-[10px] uppercase tracking-wider text-[var(--be-text-tertiary)] font-semibold">
                      Or try without signing in
                    </span>
                  </div>
                </div>

                {/* 1-Click Interactive Live Demo Action Row */}
                <button
                  type="button"
                  onClick={startDemoMode}
                  className="be-focus-ring w-full p-3.5 rounded-[2px] bg-[var(--be-surface-muted)] hover:bg-[var(--be-bg)] border border-[var(--be-border-strong)] text-left transition-colors flex items-center justify-between gap-3 group cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--be-text-primary)] flex flex-wrap items-center gap-2">
                      <span>Explore Live Demo Mode</span>
                      <span className="be-font-mono text-[10px] font-semibold text-[var(--be-copper)]">
                        · Instant Preview
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--be-text-secondary)] mt-0.5 truncate">
                      Test sample invoices, expiry stock &amp; Khata data
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[var(--be-copper)] shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </button>

                {/* Register Switcher & Assurance Line */}
                <div className="mt-6 pt-4 border-t border-[var(--be-border)] space-y-2 text-center">
                  <p className="text-xs text-[var(--be-text-secondary)]">
                    Don&apos;t have an account?{' '}
                    <Link
                      to="/register"
                      className="be-focus-ring font-semibold text-[var(--be-copper)] hover:text-[var(--be-copper-hover)] underline underline-offset-4 transition-colors"
                    >
                      Create one here
                    </Link>
                  </p>
                  <p className="be-font-mono text-[10.5px] text-[var(--be-text-tertiary)]">
                    Private shop workspace · Protected encrypted login
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
