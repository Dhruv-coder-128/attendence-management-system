import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, AlertCircle, UserPlus, LogIn, MessageCircle, KeyRound, X } from 'lucide-react';
import Button from '../components/common/Button';
import Input from '../components/common/Input';
import { supabase, resetLocalPassword, needsLocalOwnerSetup } from '../lib/supabase';
import { getStorageMode } from '../lib/databaseAdapter';

/**
 * Enterprise Admin Login Screen with Real Supabase Auth & Local Offline Fallback
 */
export default function LoginPage({ onLoginSuccess }) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Forgot Password Modal State
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetKey, setResetKey] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const isCloudMode = getStorageMode() === 'cloud';
  const [ownerExists, setOwnerExists] = useState(false); // once true, new accounts are made in Settings, not here

  // First run (or upgrade from a build without passwords): the owner must create a password.
  useEffect(() => {
    needsLocalOwnerSetup().then((needed) => {
      if (needed) {
        setIsSignUp(true);
        setSuccessMessage('First-time setup: create the owner account and password for this computer.');
      } else {
        setOwnerExists(true);
      }
    }).catch(() => {});
  }, []);

  const handleOpenForgotModal = () => {
    setForgotEmail(email || 'admin@sms.edu');
    setResetKey('');
    setNewPassword('');
    setConfirmPassword('');
    setForgotError('');
    setForgotSuccess('');
    setIsForgotModalOpen(true);
  };

  const handleWhatsAppContact = () => {
    const cleanEmail = forgotEmail.trim() || email.trim() || 'admin@sms.edu';
    const message = encodeURIComponent(
      `Hello Dhruv, I am an Administrator for SMS Student Management System and I need my school license key to reset my password.\n\nInstitutional Email: ${cleanEmail}\nSoftware Version: SMS v${__APP_VERSION__}`
    );
    window.open(`https://api.whatsapp.com/send?phone=918866039007&text=${message}`, '_blank');
  };

  const handleExecutePasswordReset = async (e) => {
    e.preventDefault();
    setForgotError('');
    setForgotSuccess('');

    if (getStorageMode() === 'cloud') {
      if (!forgotEmail) return setForgotError('Please enter your email.');
      setIsResetting(true);
      const { error } = await supabase.auth.resetPasswordForEmail(forgotEmail.trim().toLowerCase());
      setIsResetting(false);
      if (error) return setForgotError(error.message);
      return setForgotSuccess('✓ A password reset link has been sent to your email.');
    }

    if (!forgotEmail || !resetKey || !newPassword) {
      setForgotError('Please fill in your username, licence key and new password.');
      return;
    }
    if (newPassword.length < 6) {
      setForgotError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setForgotError('Passwords do not match. Please re-check.');
      return;
    }

    setIsResetting(true);
    try {
      const res = await resetLocalPassword(forgotEmail, newPassword, resetKey);
      if (!res.ok) return setForgotError(res.error);
      setForgotSuccess('✓ Password updated. Please sign in with your new password.');
      setEmail(forgotEmail.trim().toLowerCase());
      setTimeout(() => setIsForgotModalOpen(false), 1200);
    } catch (err) {
      setForgotError(err.message || 'Failed to update password.');
    } finally {
      setIsResetting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (!email || !password) {
      setErrorMessage(isCloudMode ? 'Please enter your email and password.' : 'Please enter your username and password.');
      return;
    }

    setIsLoading(true);
    const cleanEmail = email.trim().toLowerCase();

    try {
      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { full_name: fullName.trim() || 'Administrator' } },
        });
        if (error) throw error;
        if (data?.session?.user) {
          setSuccessMessage('Account created! Entering console...');
          if (onLoginSuccess) onLoginSuccess(data.session.user);
        } else {
          setSuccessMessage('Account registered. Confirm your email, then sign in.');
          setIsSignUp(false);
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) throw error;
        if (data?.user && onLoginSuccess) onLoginSuccess(data.user);
      }
    } catch (err) {
      console.error('Auth error:', err);
      if (err.message?.includes('Invalid login credentials')) {
        setErrorMessage(isCloudMode ? 'Wrong email or password.' : 'Wrong username or password.');
      } else if (err.message?.includes('Email not confirmed')) {
        setErrorMessage('Email address has not been confirmed yet. Please check your inbox.');
      } else {
        setErrorMessage(err.message || 'Authentication failed. Please check your credentials.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: 'var(--navy-950)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        position: 'relative',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '460px',
          backgroundColor: 'var(--bg-surface)',
          borderRadius: '8px',
          boxShadow: 'var(--shadow-lg)',
          border: '1px solid var(--border-subtle)',
          overflow: 'hidden',
        }}
      >
        {/* Institutional Crest & Navy Top Banner */}
        <div
          style={{
            backgroundColor: 'var(--navy-900)',
            padding: '28px 24px 20px',
            textAlign: 'center',
            borderBottom: '2px solid var(--gold-primary)',
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              backgroundColor: 'var(--navy-800)',
              border: '1px solid var(--gold-border)',
              borderRadius: '8px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--gold-primary)',
              marginBottom: '12px',
            }}
          >
            <img src="/logo.svg" alt="SMS" style={{ width: '48px', height: '48px', borderRadius: '10px' }} />
          </div>
          <h1
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '18px',
              fontWeight: 700,
              color: '#ffffff',
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
            }}
          >
            SMS — Student Management System
          </h1>
          <p style={{ fontSize: '12px', color: 'var(--gold-light)', marginTop: '4px' }}>
            {isCloudMode ? 'Administrative Console • Secure Sign In' : 'School Office • Works Without Internet'}
          </p>
        </div>

        {/* Sign In / Sign Up tabs. Offline: hidden once the owner account exists; more staff are added in Settings */}
        {(isCloudMode || !ownerExists) && <div
          style={{
            display: 'flex',
            borderBottom: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-subtle)',
          }}
        >
          <button
            type="button"
            onClick={() => {
              setIsSignUp(false);
              setErrorMessage('');
              setSuccessMessage('');
            }}
            style={{
              flex: 1,
              padding: '12px',
              fontSize: '13px',
              fontWeight: !isSignUp ? 600 : 500,
              color: !isSignUp ? 'var(--navy-950)' : 'var(--text-muted)',
              backgroundColor: !isSignUp ? '#ffffff' : 'transparent',
              border: 'none',
              borderBottom: !isSignUp ? '2px solid var(--gold-primary)' : '2px solid transparent',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
            }}
          >
            <LogIn size={14} /> Admin Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setIsSignUp(true);
              setErrorMessage('');
              setSuccessMessage('');
            }}
            style={{
              flex: 1,
              padding: '12px',
              fontSize: '13px',
              fontWeight: isSignUp ? 600 : 500,
              color: isSignUp ? 'var(--navy-950)' : 'var(--text-muted)',
              backgroundColor: isSignUp ? '#ffffff' : 'transparent',
              border: 'none',
              borderBottom: isSignUp ? '2px solid var(--gold-primary)' : '2px solid transparent',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
            }}
          >
            <UserPlus size={14} /> Register Admin
          </button>
        </div>}

        {/* Login Form Body */}
        <form onSubmit={handleSubmit} style={{ padding: '24px' }}>
          {/* Error Banner */}
          {errorMessage && (
            <div
              style={{
                marginBottom: '16px',
                padding: '10px 14px',
                backgroundColor: 'var(--status-absent-bg)',
                border: '1px solid var(--status-absent-border)',
                borderRadius: '6px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                color: 'var(--status-absent)',
                fontSize: '12px',
              }}
            >
              <AlertCircle size={16} style={{ marginTop: '2px', flexShrink: 0 }} />
              <div>{errorMessage}</div>
            </div>
          )}

          {/* Success Banner */}
          {successMessage && (
            <div
              style={{
                marginBottom: '16px',
                padding: '10px 14px',
                backgroundColor: 'var(--status-present-bg)',
                border: '1px solid var(--status-present-border)',
                borderRadius: '6px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                color: 'var(--status-present)',
                fontSize: '12px',
              }}
            >
              <CheckCircle2 size={16} style={{ marginTop: '2px', flexShrink: 0 }} />
              <div>{successMessage}</div>
            </div>
          )}

          {isSignUp && (
            <Input
              label="Administrator Full Name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Prof. R. Ramanathan"
              required={isSignUp}
            />
          )}

          <Input
            label={isCloudMode ? 'Email' : 'Username or email'}
            type={isCloudMode ? 'email' : 'text'}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={isCloudMode ? 'admin@school.com' : 'e.g. owner or rahul'}
            required
            autoComplete="username"
          />

          <Input
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••••••"
            required
            autoComplete={isSignUp ? 'new-password' : 'current-password'}
            helperText={isSignUp ? 'Must be at least 6 characters long' : ''}
          />

          {!isSignUp && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '-6px', marginBottom: '14px' }}>
              <button
                type="button"
                onClick={handleOpenForgotModal}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--navy-800, #1e3a8a)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  padding: '2px 0',
                }}
              >
                Forgot Password?
              </button>
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={isLoading}
            className="w-full"
            style={{ width: '100%', marginTop: '10px' }}
            icon={ArrowRight}
            iconPosition="right"
          >
            {isLoading
              ? isSignUp
                ? 'Creating Account...'
                : 'Signing in...'
              : isSignUp
              ? 'Create Administrator Account'
              : 'Sign In to Console'}
          </Button>


          <div
            style={{
              marginTop: '20px',
              padding: '12px',
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '6px',
              fontSize: '11px',
              color: 'var(--text-secondary)',
              lineHeight: 1.5,
            }}
          >
            <div style={{ fontWeight: 600, color: 'var(--navy-950)', marginBottom: '3px' }}>
              Your data is protected:
            </div>
            <div>
              {isCloudMode ? 'Only signed-in staff can open student and attendance records.' : 'Your school data stays on this computer. Only staff with a password can open student and attendance records.'}
            </div>
          </div>
        </form>
      </div>

      {/* 100% Free WhatsApp Reset & Security Key Recovery Modal */}
      {isForgotModalOpen && (
        <div className="modal-overlay">
          <div className="modal-dialog" style={{ maxWidth: '460px' }}>
            <div
              style={{
                backgroundColor: 'var(--navy-900)',
                padding: '18px 22px',
                color: '#ffffff',
                borderBottom: '2px solid var(--gold-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <KeyRound size={20} color="var(--gold-primary)" />
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>
                  Reset Administrator Password
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsForgotModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#cbd5e1', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '22px' }}>
              {/* WhatsApp Quick Request Card */}
              <div
                style={{
                  padding: '12px 14px',
                  backgroundColor: '#f0fdf4',
                  border: '1px solid #bbf7d0',
                  borderRadius: '8px',
                  marginBottom: '16px',
                }}
              >
                <div style={{ fontSize: '12px', color: '#166534', fontWeight: 600, marginBottom: '6px' }}>
                  Need a Master Reset Key? 100% Free &amp; Zero Gateway Cost:
                </div>
                <button
                  type="button"
                  onClick={handleWhatsAppContact}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '6px',
                    backgroundColor: '#16a34a',
                    color: '#ffffff',
                    border: 'none',
                    fontWeight: 700,
                    fontSize: '12.5px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    boxShadow: '0 2px 6px rgba(22, 163, 74, 0.25)',
                  }}
                >
                  <MessageCircle size={16} />
                  <span>Request Reset Key via WhatsApp (+91 8866039007)</span>
                </button>
              </div>

              {forgotError && (
                <div
                  style={{
                    marginBottom: '14px',
                    padding: '8px 12px',
                    backgroundColor: 'var(--status-absent-bg)',
                    border: '1px solid var(--status-absent-border)',
                    borderRadius: '6px',
                    color: 'var(--status-absent)',
                    fontSize: '11.5px',
                  }}
                >
                  {forgotError}
                </div>
              )}

              {forgotSuccess && (
                <div
                  style={{
                    marginBottom: '14px',
                    padding: '8px 12px',
                    backgroundColor: 'var(--status-present-bg)',
                    border: '1px solid var(--status-present-border)',
                    borderRadius: '6px',
                    color: 'var(--status-present)',
                    fontSize: '11.5px',
                  }}
                >
                  {forgotSuccess}
                </div>
              )}

              <form onSubmit={handleExecutePasswordReset} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <Input
                  label={isCloudMode ? 'Email' : 'Username or email'}
                  type={isCloudMode ? 'email' : 'text'}
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="admin@sms.edu"
                  required
                />

                {!isCloudMode && (<>
                <Input
                  label="School License Key"
                  type="text"
                  value={resetKey}
                  onChange={(e) => setResetKey(e.target.value)}
                  placeholder="The license key used to activate this computer"
                  required
                  helperText="Lost it? Request it from the developer via WhatsApp above."
                />

                <Input
                  label="New Password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••••••"
                  required
                  helperText="At least 6 characters"
                />

                <Input
                  label="Confirm New Password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••••••"
                  required
                />

                </>)}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsForgotModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={isResetting}
                  >
                    {isResetting ? 'Updating...' : 'Update Password & Sign In'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
