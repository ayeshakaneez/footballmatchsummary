import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppColors, FontFamily } from '../theme';
import { signIn, signUp } from '../services/api';

function AuthForm({ isSignUp }) {
  // 1. Logic shared by Sign In and Sign Up
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Only the sign-up form needs a name and a second password field.
  const [name, setName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [confirmError, setConfirmError] = useState(false);

  function changeConfirmation(event) {
    setConfirmPassword(event.target.value);
    setConfirmError(false);
    setError('');
  }

  // Sign Up sends these three fields to register() in users.py.
  async function createAccount() {
    const form = { fullName: name, email: email, password: password };
    const result = await signUp(form);
    if (!result.success) {
      setError(result.message || 'Sign up failed');
      return;
    }
    navigate('/signin');
  }

  // Sign In sends these two fields to login() in users.py.
  async function logIn() {
    const form = { Email: email, Password: password };
    const result = await signIn(form);
    if (!result.success) {
      setError(result.message || 'Invalid email or password');
      return;
    }
    const user = { ...result.user, favoriteToken: result.favoriteToken };
    localStorage.setItem('user', JSON.stringify(user));
    navigate('/home');
  }

  // Both forms start here when the user presses the main button.
  async function handleSubmit(event) {
    event.preventDefault();

    if (isSignUp && password !== confirmPassword) {
      setConfirmError(true);
      setError('Passwords do not match.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    setConfirmError(false);

    try {
      if (isSignUp) {
        await createAccount();
      } else {
        await logIn();
      }
    } catch (error) {
      if (!error.status) {
        setError('Network error. Please try again.');
      } else if (!isSignUp && error.status === 422) {
        setError('Invalid email or password');
      } else {
        setError(error.message);
      }
    } finally {
      setLoading(false);
    }
  }

  let submitLabel = 'Sign In';
  let switchLabel = 'Sign Up';
  let switchPage = '/signup';
  if (isSignUp) {
    submitLabel = 'Sign Up';
    switchLabel = 'Sign In';
    switchPage = '/signin';
  }

  const buttonStyle = loading ? loadingButton : styles.submitButton;
  const passwordStyle = confirmError ? invalidPassword : styles.input;

  // 2. Screen (JSX)
  return (
    <div style={styles.container}>
      <div style={styles.content}>
        <div style={styles.logoContainer}>
          <div style={styles.logoOuter}>
            <div style={styles.logoInner}>
              <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="3" y1="9" x2="21" y2="9"></line>
                <line x1="9" y1="21" x2="9" y2="9"></line>
              </svg>
            </div>
            <div style={styles.soccerBadge}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={AppColors.white} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <path d="M12 2a10 10 0 0 0 0 20"></path>
              </svg>
            </div>
          </div>
        </div>

        <h1 style={styles.title}>
          <span style={styles.titleFooty}>Footy</span>
          <span style={styles.titleAI}>AI</span>
        </h1>
        <p style={styles.subtitle}>
          {isSignUp ? 'Create Your Account' : 'Smart Football Analytics'}
        </p>

        <form style={styles.form} onSubmit={handleSubmit}>
          {error && <div style={styles.error}>{error}</div>}

          {isSignUp && (
            <div style={styles.inputContainer}>
              <input type="text" placeholder="Full Name" value={name}
                onChange={event => setName(event.target.value)} style={styles.input} required />
            </div>
          )}

          <div style={styles.inputContainer}>
            <input type="email" placeholder="Email" value={email}
              onChange={event => setEmail(event.target.value)} style={styles.input} required />
          </div>
          <div style={styles.inputContainer}>
            <input type="password" placeholder="Password" value={password}
              onChange={event => setPassword(event.target.value)} style={styles.input} required />
          </div>

          {isSignUp && (
            <div style={styles.inputContainer}>
              <input type="password" placeholder="Confirm Password" value={confirmPassword}
                onChange={changeConfirmation}
                style={passwordStyle}
                required />
              {confirmError && <p style={styles.confirmError}>Passwords do not match</p>}
            </div>
          )}

          <button type="submit" style={buttonStyle}>{submitLabel}</button>
        </form>

        <div style={styles.switchContainer}>
          <p style={styles.switchText}>
            {isSignUp ? 'Already have an account?' : "Don't have an account?"}
          </p>
          <button style={styles.switchButton} onClick={() => navigate(switchPage)}>
            {switchLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// Using separate screens resets the form when you switch between them.
function SignInScreen() {
  return <AuthForm isSignUp={false} />;
}

function SignUpScreen() {
  return <AuthForm isSignUp={true} />;
}

// 3. Styles
// #region Styles
const styles = {
  submitButton: {
    width: '100%',
    padding: '14px 16px',
    borderRadius: '10px',
    border: 'none',
    backgroundColor: AppColors.primary,
    color: AppColors.backgroundDark,
    fontFamily: FontFamily,
    fontSize: '16px',
    fontWeight: 'bold',
    cursor: 'pointer',
    marginTop: '8px',
    opacity: 1,
  },

  container: {
    backgroundColor: AppColors.backgroundLight,
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '20px',
    fontFamily: FontFamily,
  },
  content: {
    width: '100%',
    maxWidth: '320px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
  },
  logoContainer: {
    marginBottom: '20px',
  },
  logoOuter: {
    position: 'relative',
    width: '100px',
    height: '100px',
  },
  logoInner: {
    width: '100%',
    height: '100%',
    backgroundColor: `${AppColors.primary}33`,
    borderRadius: '20px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: `0 0 30px ${AppColors.primary}33`,
  },
  soccerBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: '32px',
    height: '32px',
    backgroundColor: AppColors.primary,
    borderRadius: '8px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: FontFamily,
    fontSize: '36px',
    fontWeight: 'bold',
    letterSpacing: '-0.5px',
    margin: '0 0 8px 0',
  },
  titleFooty: {
    color: AppColors.textPrimary,
  },
  titleAI: {
    color: AppColors.primary,
    fontWeight: '800',
  },
  subtitle: {
    fontFamily: FontFamily,
    fontSize: '14px',
    fontWeight: '300',
    color: AppColors.textSecondary,
    letterSpacing: '1px',
    margin: '0 0 32px 0',
  },
  form: {
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  inputContainer: {
    width: '100%',
  },
  input: {
    width: '100%',
    padding: '14px 16px',
    borderRadius: '10px',
    border: `1px solid ${AppColors.primary}33`,
    backgroundColor: AppColors.white,
    fontFamily: FontFamily,
    fontSize: '14px',
    outline: 'none',
    boxSizing: 'border-box',
  },
  error: {
    width: '100%',
    padding: '10px',
    backgroundColor: '#ffebee',
    color: '#c62828',
    borderRadius: '8px',
    fontFamily: FontFamily,
    fontSize: '14px',
    textAlign: 'center',
  },
  confirmError: {
    fontFamily: FontFamily,
    fontSize: '12px',
    color: '#c62828',
    margin: '4px 0 0 4px',
  },
  switchContainer: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    marginTop: '24px',
  },
  switchText: {
    fontFamily: FontFamily,
    fontSize: '14px',
    color: AppColors.textSecondary,
    margin: 0,
  },
  switchButton: {
    background: 'none',
    border: 'none',
    color: AppColors.primary,
    fontFamily: FontFamily,
    fontSize: '14px',
    fontWeight: 'bold',
    cursor: 'pointer',
  },
};

const loadingButton = { ...styles.submitButton, cursor: 'not-allowed', opacity: 0.7 };
const invalidPassword = { ...styles.input, border: '1.5px solid #c62828' };
// #endregion

export { SignInScreen, SignUpScreen };
