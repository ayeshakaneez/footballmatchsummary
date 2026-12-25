import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppColors, FontFamily } from '../theme';
import { signIn, signUp } from '../services/api';
import { FootyLogo } from './SplashScreen';

function AuthScreen({ isSignUp = false }) {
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

  // The form calls this when the user presses Sign Up or Sign In.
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
        const result = await signUp({ fullName: name, email, password });
        if (result.success) navigate('/signin');
        else setError(result.message || 'Sign up failed');
      } else {
        // Store the signed-in account before opening Home.
        const result = await signIn({ Email: email, Password: password });
        if (result.success) {
          const user = { ...result.user, favoriteToken: result.favoriteToken };
          localStorage.setItem('user', JSON.stringify(user));
          navigate('/home');
        } else {
          setError(result.message || 'Invalid email or password');
        }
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

  // The same form displays different text for each route.
  let subtitle = 'Smart Football Analytics';
  let submitLabel = 'Sign In';
  let question = "Don't have an account?";
  let switchLabel = 'Sign Up';
  let switchPage = '/signup';
  if (isSignUp) {
    subtitle = 'Create Your Account';
    submitLabel = 'Sign Up';
    question = 'Already have an account?';
    switchLabel = 'Sign In';
    switchPage = '/signin';
  }

  let buttonStyle = styles.submitButton;
  if (loading) buttonStyle = loadingButton;
  let passwordStyle = styles.input;
  if (confirmError) passwordStyle = invalidPassword;

  // 2. Screen (JSX)
  return (
    <div className="auth-screen" style={styles.container}>
      <style>{authCss}</style>
      <div style={styles.content}>
        <FootyLogo sizes={styles} />

        <h1 style={styles.title}>
          <span style={styles.titleFooty}>Footy</span>
          <span style={styles.titleAI}>AI</span>
        </h1>
        <p style={styles.subtitle}>{subtitle}</p>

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
          <p style={styles.switchText}>{question}</p>
          <button style={styles.switchButton} onClick={() => navigate(switchPage)}>
            {switchLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// 3. Styles
// #region Styles
const authCss = `
@media (max-width: 600px), (max-height: 520px) {
  .auth-screen { --auth-input-size: 16px; }
  .auth-screen button { min-height: 44px; }
}
@media (max-height: 630px) {
  .auth-screen { --auth-padding: 12px; --auth-gap: 10px; }
}
`;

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
    minHeight: '100dvh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 'var(--auth-padding, 20px) 20px',
    fontFamily: FontFamily,
  },
  content: {
    minWidth: 0,
    width: '100%',
    maxWidth: '320px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
  },
  logoContainer: {
    marginBottom: 'clamp(12px, 2.5dvh, 20px)',
  },
  logoOuter: {
    position: 'relative',
    width: 'clamp(72px, 13dvh, 100px)',
    aspectRatio: '1',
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
    margin: '0 0 clamp(16px, 4dvh, 32px)',
  },
  form: {
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--auth-gap, 16px)',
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
    fontSize: 'var(--auth-input-size, 14px)',
    outline: 'none',
    boxSizing: 'border-box',
  },
  error: {
    overflowWrap: 'anywhere',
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
    flexWrap: 'wrap',
    justifyContent: 'center',
    textAlign: 'center',
    alignItems: 'center',
    gap: '8px',
    marginTop: 'clamp(12px, 3dvh, 24px)',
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

export default AuthScreen;
