import { useState, useMemo } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import {
  UserPlus,
  Mail,
  Lock,
  Building2,
  MapPin,
  Phone,
  FileText,
  ArrowLeft,
  ArrowRight,
  Loader2,
  Eye,
  EyeOff,
  KeyRound,
  AlertTriangle,
  Sun,
  Moon,
} from 'lucide-react';
import { authService } from '../../services/auth/authService';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useTheme } from '../../contexts/ThemeContext';
import { subscriptionService } from '../../services/saas/subscriptionService';
import { useTrialDaysQuery } from '../../features/saas/queries/useSubscriptionPlansQuery';
import '../Landing/landing-editorial.css';
import BharatBrandMark from '../Landing/components/BharatBrandMark';

export default function RegisterPage() {
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    firmName: '',
    firmAddress: '',
    firmPhone: '',
    firmGSTIN: '',
    website: '',
    registrationSecret: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [focusedField, setFocusedField] = useState(null);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [registrationDisabled, setRegistrationDisabled] = useState(false);
  const [showSecretField, setShowSecretField] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { error: showError, success: showSuccess } = useToast();
  const { isDark, toggleTheme } = useTheme();
  const trialDays = useTrialDaysQuery();

  // Extract referral code from URL
  const refCode = useMemo(() => new URLSearchParams(location.search).get('ref'), [location.search]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const { updateAdmin } = useAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Validation
    if (!formData.email || !formData.password) {
      showError('Please enter email and password');
      return;
    }

    if (formData.password.length < 8 || !/^(?=.*[a-zA-Z])(?=.*\d)/.test(formData.password)) {
      showError('Password must be at least 8 characters and contain both letters and numbers');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      showError('Passwords do not match');
      return;
    }

    if (!agreedToTerms) {
      showError('Please agree to the Privacy Policy and Terms & Conditions');
      return;
    }

    setLoading(true);
    try {
      const { confirmPassword: _confirmPassword, ...registerData } = formData;
      const result = await authService.register(registerData);

      if (result?.success) {
        // Auto-login: Set user state
        if (result?.admin) {
          updateAdmin(result.admin);
        }

        // Apply referral code if present
        if (refCode) {
          try {
            await subscriptionService.applyReferralCode(refCode);
          } catch (refErr) {
            console.error('Failed to apply referral code:', refErr);
            // We don't block registration for a failed referral
          }
        }

        showSuccess('Account created successfully! Welcome to Bharat Enterprise.');
        navigate('/dashboard');
      }
    } catch (err) {
      // Check for registration disabled status
      if (err.statusCode === 403 || err.response?.data?.code === 'REGISTRATION_DISABLED') {
        setRegistrationDisabled(true);
        setShowSecretField(true);
        showError(
          err.message || 'Public registration is currently disabled. Please enter a valid registration key.'
        );
      } else {
        // Show specific error message (e.g. rate limit breach, disposable email block, duplicate account)
        const errorMessage = err.message || 'Registration failed. Please try again.';
        showError(errorMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  const renderInput = ({
    name,
    label,
    icon,
    type = 'text',
    placeholder,
    showToggle = false,
    autoComplete,
  }) => {
    const Icon = icon;
    const isPassword = name === 'password';
    const showPasswordState = isPassword ? showPassword : showConfirmPassword;
    const togglePassword = () => {
      if (isPassword) setShowPassword(!showPassword);
      else setShowConfirmPassword(!showConfirmPassword);
    };

    return (
      <div>
        <label className="be-auth-label" htmlFor={name}>
          <Icon size={14} className="text-[var(--be-text-tertiary)] shrink-0" />
          <span>{label}</span>
        </label>
        <div className="relative">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Icon
              size={17}
              className={
                focusedField === name ? 'text-[var(--be-copper)]' : 'text-[var(--be-text-tertiary)]'
              }
              style={{ transition: 'color 0.15s' }}
            />
          </div>
          <input
            id={name}
            name={name}
            type={showToggle ? (showPasswordState ? 'text' : 'password') : type}
            value={formData[name]}
            onChange={handleChange}
            onFocus={() => setFocusedField(name)}
            onBlur={() => setFocusedField(null)}
            autoComplete={autoComplete}
            className={`be-auth-input pl-10 ${showToggle ? 'pr-11' : 'pr-4'}`}
            placeholder={placeholder}
            disabled={loading}
          />
          {showToggle && (
            <button
              type="button"
              onClick={togglePassword}
              aria-label={showPasswordState ? `Hide ${label}` : `Show ${label}`}
              className="be-focus-ring absolute inset-y-0 right-0 min-w-[44px] flex items-center justify-center text-[var(--be-text-tertiary)] hover:text-[var(--be-copper)] transition-colors"
            >
              {showPasswordState ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          )}
        </div>
      </div>
    );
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
        </div>
      </header>

      {/* Main Split Editorial Stationery Spread */}
      <main className="flex-1 flex items-center py-6 sm:py-8">
        <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Left 5 Columns: Account Setup Overview */}
            <div className="lg:col-span-5 space-y-5">
              <div className="sm:hidden">
                <BharatBrandMark size="sm" />
              </div>

              <div className="space-y-3">
                <span className="be-font-mono text-[11px] uppercase tracking-[0.14em] font-semibold text-[var(--be-copper)] block">
                  {trialDays}-Day Free Trial
                </span>
                <h1 className="be-font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-bold tracking-[-0.03em] leading-[1.06] text-[var(--be-text-primary)]">
                  Open your business billing register.
                </h1>
                <p className="text-sm sm:text-base text-[var(--be-text-secondary)] leading-relaxed max-w-md">
                  Set up GST rates, manage batch expiry stock, print A4 double-copy or thermal bills, and keep every customer Khata balanced.
                </p>
              </div>

              {refCode && (
                <div className="border-l-2 border-[var(--be-copper)] pl-3.5 py-1 text-xs text-[var(--be-text-primary)]">
                  Referral code <span className="be-font-mono font-bold text-[var(--be-copper)]">{refCode}</span> applied to your new store account.
                </div>
              )}

              <div className="border-y border-[var(--be-border)] divide-y divide-[var(--be-border)] text-xs sm:text-sm max-w-md">
                <div className="py-3 flex items-baseline gap-3">
                  <span className="be-font-mono text-xs font-bold text-[var(--be-copper)] shrink-0">01</span>
                  <span className="text-[var(--be-text-secondary)]">
                    <strong className="font-semibold text-[var(--be-text-primary)]">Owner Sign-In</strong> — Create your encrypted workspace login.
                  </span>
                </div>
                <div className="py-3 flex items-baseline gap-3">
                  <span className="be-font-mono text-xs font-bold text-[var(--be-copper)] shrink-0">02</span>
                  <span className="text-[var(--be-text-secondary)]">
                    <strong className="font-semibold text-[var(--be-text-primary)]">Shop Header</strong> — Add GSTIN, address &amp; phone now or later.
                  </span>
                </div>
                <div className="py-3 flex items-baseline gap-3">
                  <span className="be-font-mono text-xs font-bold text-[var(--be-copper)] shrink-0">03</span>
                  <span className="text-[var(--be-text-secondary)]">
                    <strong className="font-semibold text-[var(--be-text-primary)]">Instant Access</strong> — Full {trialDays}-day trial with A4 &amp; POS prints.
                  </span>
                </div>
              </div>
            </div>

            {/* Right 7 Columns: Archival Ivory Registration Ledger Sheet */}
            <div className="lg:col-span-7 flex justify-center lg:justify-end">
              <div className="w-full max-w-[520px] be-paper-sheet be-fore-edge rounded-[2px] p-5 sm:p-7 mr-2">
                {/* Sheet Header Rule */}
                <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b-2 border-[var(--be-text-primary)] mb-4">
                  <div>
                    <h2 className="be-font-display text-xl sm:text-2xl font-bold text-[var(--be-text-primary)] leading-tight">
                      Create Account
                    </h2>
                    <p className="text-xs text-[var(--be-text-secondary)] mt-0.5">
                      Register your store administrator account to begin.
                    </p>
                  </div>
                  <span className="be-font-mono text-[10px] uppercase tracking-wider font-bold text-[var(--be-copper)]">
                    New Store
                  </span>
                </div>

                {/* Registration Disabled Banner */}
                {registrationDisabled && (
                  <div className="mb-5 p-3 rounded-[2px] bg-[var(--be-copper-subtle)] border border-[var(--be-copper)] text-[var(--be-text-primary)] text-xs flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-[var(--be-copper)] mt-0.5" />
                    <span>
                      Public registration is currently closed. A valid registration key is required to create an account.
                    </span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-3">
                  {/* Honeypot field — invisible to real users, catches automated spam bots */}
                  <div
                    className="sr-only"
                    aria-hidden="true"
                    style={{ display: 'none', position: 'absolute', left: '-9999px' }}
                  >
                    <label htmlFor="website">Website</label>
                    <input
                      type="text"
                      id="website"
                      name="website"
                      tabIndex={-1}
                      autoComplete="off"
                      value={formData.website || ''}
                      onChange={handleChange}
                    />
                  </div>

                  {/* Account Credentials */}
                  <div className="grid grid-cols-1 gap-3">
                    {renderInput({
                      name: 'email',
                      label: 'Email Address',
                      icon: Mail,
                      type: 'email',
                      placeholder: 'your@email.com',
                      autoComplete: 'email',
                    })}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {renderInput({
                        name: 'password',
                        label: 'Password',
                        icon: Lock,
                        placeholder: 'Min 8 chars + number',
                        showToggle: true,
                        autoComplete: 'new-password',
                      })}

                      {renderInput({
                        name: 'confirmPassword',
                        label: 'Confirm Password',
                        icon: Lock,
                        placeholder: 'Re-enter password',
                        showToggle: true,
                        autoComplete: 'new-password',
                      })}
                    </div>
                  </div>

                  {/* Firm Details Section */}
                  <div className="pt-3 mt-1 border-t border-[var(--be-border)]">
                    <p className="be-font-mono text-[11px] uppercase tracking-wider font-semibold text-[var(--be-text-secondary)] mb-2.5 flex items-center gap-2">
                      <Building2 size={13} className="text-[var(--be-copper)]" />
                      <span>Business Details (Optional — used on bill headers)</span>
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {renderInput({
                        name: 'firmName',
                        label: 'Firm Name',
                        icon: Building2,
                        placeholder: 'Your Enterprise',
                        autoComplete: 'organization',
                      })}

                      {renderInput({
                        name: 'firmPhone',
                        label: 'Phone',
                        icon: Phone,
                        placeholder: '+91 0000000000',
                        autoComplete: 'tel',
                      })}

                      {renderInput({
                        name: 'firmGSTIN',
                        label: 'GSTIN',
                        icon: FileText,
                        placeholder: '22AAAAA0000A1Z5',
                      })}

                      {renderInput({
                        name: 'firmAddress',
                        label: 'Address',
                        icon: MapPin,
                        placeholder: 'Business address',
                        autoComplete: 'street-address',
                      })}
                    </div>
                  </div>

                  {/* Registration Key / Secret (Invite Access) */}
                  {showSecretField ? (
                    <div className="pt-3 border-t border-[var(--be-border)]">
                      {renderInput({
                        name: 'registrationSecret',
                        label: 'Registration Key / Invitation Code',
                        icon: KeyRound,
                        type: 'password',
                        placeholder: 'Enter secret access key',
                      })}
                    </div>
                  ) : (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => setShowSecretField(true)}
                        className="be-focus-ring min-h-[36px] text-xs font-medium text-[var(--be-text-secondary)] hover:text-[var(--be-copper)] transition-colors inline-flex items-center gap-1.5"
                      >
                        <KeyRound size={13} />
                        <span>Have an invitation key?</span>
                      </button>
                    </div>
                  )}

                  {/* Privacy Policy & Terms Consent — Explicit Checkbox */}
                  <div className="pt-1">
                    <label
                      className="flex items-start gap-3 cursor-pointer group min-h-[44px] py-1"
                      htmlFor="consent-checkbox"
                    >
                      <div className="relative flex-shrink-0 mt-0.5">
                        <input
                          id="consent-checkbox"
                          type="checkbox"
                          checked={agreedToTerms}
                          onChange={(e) => setAgreedToTerms(e.target.checked)}
                          className="sr-only peer"
                          disabled={loading}
                        />
                        <div className="w-5 h-5 rounded-[2px] border-2 border-[var(--be-border-strong)] bg-white peer-checked:bg-[var(--be-copper)] peer-checked:border-[var(--be-copper)] transition-colors duration-150 flex items-center justify-center group-hover:border-[var(--be-copper)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--be-copper)]">
                          {agreedToTerms && (
                            <svg
                              className="w-3.5 h-3.5"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="#ffffff"
                              strokeWidth={3}
                            >
                              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                            </svg>
                          )}
                        </div>
                      </div>
                      <span className="text-xs text-[var(--be-text-secondary)] leading-relaxed select-none">
                        I agree to the{' '}
                        <Link
                          to="/privacy-policy"
                          className="relative z-20 font-semibold text-[var(--be-copper)] hover:text-[var(--be-copper-hover)] underline underline-offset-4 transition-colors"
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                        >
                          Privacy Policy
                        </Link>{' '}
                        and{' '}
                        <Link
                          to="/terms"
                          className="relative z-20 font-semibold text-[var(--be-copper)] hover:text-[var(--be-copper-hover)] underline underline-offset-4 transition-colors"
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                        >
                          Terms &amp; Conditions
                        </Link>
                      </span>
                    </label>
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
                          <span>Creating account...</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-4 h-4" />
                          <span>Create Account</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </div>
                </form>

                {/* Login Link & Assurance Line */}
                <div className="mt-6 pt-4 border-t border-[var(--be-border)] space-y-2 text-center">
                  <p className="text-xs text-[var(--be-text-secondary)]">
                    Already have an account?{' '}
                    <Link
                      to="/login"
                      className="be-focus-ring font-semibold text-[var(--be-copper)] hover:text-[var(--be-copper-hover)] underline underline-offset-4 transition-colors"
                    >
                      Sign in here
                    </Link>
                  </p>
                  <p className="be-font-mono text-[10.5px] text-[var(--be-text-tertiary)]">
                    Your store records remain private and isolated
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
