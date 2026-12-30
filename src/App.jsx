import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { fetchFeatures, signOut } from './services/api';
import { databaseFavoritesEnabled } from './services/favorites';
import { AppColors, FontFamily } from './theme';
import { matchCardCss } from './components/MatchCard';
import { matchEventsCss } from './components/MatchEvents';
import SplashScreen from './screens/SplashScreen';
import AuthScreen from './screens/AuthScreen';
import { MatchHighlightsList, ExpandedHighlightView } from './screens/Highlights';
import UploadScreen from './screens/UploadScreen';
import ProcessingScreen, { BatchAnalysis } from './screens/ProcessingScreen';
import MatchSummaryScreen from './screens/MatchSummaryScreen';
import MatchHistoryScreen from './screens/MatchHistoryScreen';
import HomeScreen from './screens/HomeScreen';
import PlayerPhotos from './screens/PlayerPhotos';
import AboutScreen from './screens/aboutscreen';

// Load Recharts only when someone opens Performance.
const PerformanceScreen = lazy(() => import('./screens/PerformanceScreen'));

export default function App() {
  return (
    <BrowserRouter>
      <div style={{ backgroundColor: AppColors.backgroundLight, minHeight: '100vh' }}>
        {/* Home, History and Highlights share these card and video styles. */}
        <style>{matchCardCss + matchEventsCss}</style>
        <Routes>
          {/* Splash and the account forms read the same switches as Home. */}
          <Route element={<AppLayout hideNavigation />}>
            <Route path="/" element={<SplashScreen />} />
            <Route path="/signin" element={<AuthScreen />} />
            <Route path="/signup" element={<AuthScreen isSignUp />} />
          </Route>

          {/* Edit here to connect a new URL to a screen with the bottom bar. */}
          <Route element={<AppLayout />}>
            <Route path="/home" element={<HomeScreen />} />
            <Route path="/predictions" element={<MatchHistoryScreen />} />
            <Route path="/favorites" element={<MatchHistoryScreen favoritesOnly />} />
            <Route path="/performance" element={
              <Suspense fallback={<p role="status">Loading performance…</p>}>
                <PerformanceScreen />
              </Suspense>
            } />
            <Route path="/player-photos" element={<PlayerPhotos />} />
            <Route path="/summary" element={<MatchSummaryScreen />} />
            <Route path="/summary/batch/:batchId" element={<MatchSummaryScreen />} />
            <Route path="/upload" element={<UploadScreen />} />
            <Route path="/highlights" element={<MatchHighlightsList />} />
            <Route path="/about" element={<AboutScreen />} />

          </Route>

          {/* These pages use the same feature flags without the bottom bar. */}
          <Route element={<AppLayout hideNavigation />}>
            <Route path="/processing" element={<ProcessingScreen />} />
            <Route path="/batches/:batchId" element={<BatchAnalysis />} />
            {/* <Route path="/highlights" element={<MatchHighlightsList />} /> */}
          </Route>

          {/* Both detail URLs open the same highlight screen. */}
          <Route path="/highlight-detail" element={<ExpandedHighlightView />} />
          <Route path="/expanded" element={<ExpandedHighlightView />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}

// Each page checks features.yaml through GET /api/features.
function usePageSettings(page) {
  const [settings, setSettings] = useState({ flags: {} });
  useEffect(() => {
    const controller = new AbortController();
    const fallback = { page, flags: { loadFailed: true } };

    // Keep Sign In available if the server takes longer than five seconds.
    function stopWaiting() {
      controller.abort();
      setSettings(fallback);
    }
    const timeout = setTimeout(stopWaiting, 5000);

    async function loadSwitches() {
      try {
        const data = await fetchFeatures(controller.signal);
        if (controller.signal.aborted) return;
        const flags = data.flags || {};
        // A guest must never upload or save a favorite as the previous user.
        if (flags.authentication === false) localStorage.removeItem('user');
        setSettings({ page, flags });
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error('Could not load feature switches', error);
        setSettings(fallback);
      } finally {
        clearTimeout(timeout);
      }
    }

    loadSwitches();
    // Stop this request if the user opens another screen.
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [page]);
  return settings;
}

function AppLayout({ hideNavigation = false }) {
  const navigate = useNavigate();
  const location = useLocation();
  const page = location.pathname;
  const settings = usePageSettings(page);
  const flags = settings.flags;
  const authentication = flags.authentication !== false;

  const onSplash = useMatch('/');
  const onSignIn = useMatch('/signin');
  const onSignUp = useMatch('/signup');
  const onHome = useMatch('/home');
  const inSummary = useMatch('/summary/*');
  const inPerformance = useMatch('/performance');
  const onPhotos = useMatch('/player-photos');

  // The splash timer starts immediately. Other pages wait for the first settings reply.
  if (!settings.page) {
    if (onSplash) return <Outlet context={null} />;
    return null;
  }

  if (!authentication && (onSignIn || onSignUp)) {
    return <Navigate replace to="/home" />;
  }
  if (hideNavigation) return <Outlet context={flags} />;
  if (authentication && onHome && !localStorage.getItem('user')) {
    return <Navigate replace to="/signin" />;
  }

  // Keep the bottom tab selected when its match summary opens.
  const showFavorites = flags.favorite_matches || databaseFavoritesEnabled(flags);
  const favoriteSummary = inSummary && showFavorites && location.state?.fromFavorites;
  const historySection = inPerformance || (inSummary && !favoriteSummary);

  // These pages must wait for their own switches before loading records.
  let pageFlags = flags;
  if ((inPerformance || onPhotos) && settings.page !== page) {
    pageFlags = {};
  }

  function handleLogout() {
    const user = JSON.parse(localStorage.getItem('user') || 'null');
    if (user?.favoriteToken) {
      signOut(user.favoriteToken).catch(error => console.error('Could not end the server session', error));
    }
    localStorage.removeItem('user');
    navigate('/signin');
  }

  return (
    <div style={styles.container}>
      {onHome && <div style={styles.header}>
        <h1 style={styles.title}>
          <span style={styles.titleFooty}>Footy</span>
          <span style={styles.titleAI}>AI</span>
        </h1>
        {authentication && (
          <button style={styles.logoutButton} onClick={handleLogout}>
            Logout
          </button>
        )}
      </div>}
      {/* Home, History and Favorites use the same switches as the navigation bar. */}
      <Outlet context={pageFlags} />
      {/* Edit here to add a button to the bottom bar. The to value is its URL. */}
      <nav aria-label="Main navigation" style={styles.bottomNav}>
        <NavItem icon="home" label="Home" to="/home" />
        <NavItem icon="star" label="Predictions" to="/predictions" currentSection={historySection} />
        <NavItem icon="camera" label="AI Analyst" to="/upload" />
       {/* <NavItem icon="star" label="Highlights" to="/highlights" /> */}

        {showFavorites && (
          <NavItem icon="bookmark" label="Favorites" to="/favorites" currentSection={favoriteSummary} />
        )}
      </nav>
    </div>
  );
}

function NavItem({ icon, label, to, currentSection }) {
  const onPage = useMatch(to);
  let current;
  if (onPage) current = 'page';
  else if (currentSection) current = 'location';

  const color = current ? AppColors.primary : '#707870';

  return (
    <Link to={to} style={{ ...styles.navItem, color }} aria-current={current}>
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        aria-hidden="true"
        strokeWidth="2"
      >
        {icon === 'home' && <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>}
        {icon === 'star' && <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path>}
        {icon === 'camera' && <path d="M23 7l-7 5 7 5V7z"></path>}
        {icon === 'camera' && <rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect>}
        {icon === 'bookmark' && <path strokeLinejoin="round" fill={current ? 'currentColor' : 'none'}
          d="M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4.5L5 21z" />}
      </svg>
      <span style={styles.navLabel}>{label}</span>
    </Link>
  );
}

// #region Appearance (collapse this in VS Code when studying the logic)
const styles = {
  container: {
    minHeight: '100vh',
    paddingBottom: 'calc(60px + env(safe-area-inset-bottom, 0px))',
    fontFamily: FontFamily,
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '16px 20px',
    backgroundColor: AppColors.white,
    borderBottom: '1px solid #e0e0e0',
  },
  title: {
    fontFamily: FontFamily,
    fontSize: '24px',
    fontWeight: 'bold',
    margin: 0,
  },
  titleFooty: {
    color: AppColors.textPrimary,
  },
  titleAI: {
    color: AppColors.primary,
    fontWeight: '800',
  },
  logoutButton: {
    padding: '8px 16px',
    borderRadius: '8px',
    border: 'none',
    backgroundColor: AppColors.primary,
    color: AppColors.backgroundDark,
    fontFamily: FontFamily,
    fontSize: '14px',
    fontWeight: 'bold',
    cursor: 'pointer',
  },
  bottomNav: {
    position: 'fixed',
    bottom: 0,
    left: 0,
    right: 0,
    height: 'calc(60px + env(safe-area-inset-bottom, 0px))',
    paddingBottom: 'env(safe-area-inset-bottom, 0px)',
    zIndex: 10,
    backgroundColor: AppColors.white,
    borderTop: '1px solid #e0e0e0',
    display: 'flex',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  navItem: {
    display: 'flex',
    flex: 1,
    height: '100%',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
  },
  navLabel: {
    fontFamily: FontFamily,
    fontSize: '10px',
    fontWeight: 'bold',
    marginTop: '4px',
  },
};
// #endregion
