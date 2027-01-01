import { useState, useEffect } from 'react';
import { Link, Navigate, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { AppColors, FontFamily } from '../theme';
import { cancelTransfer, fetchStadiums, getUploadState, uploadVideo, watchUpload } from '../services/api';

// 1. Logic
// Edit here for the upload form. The server also checks its own limits.
const MAX_VIDEOS = 20;
const MAX_GB_PER_VIDEO = 2;
const BYTES_PER_MB = 1024 * 1024;
const MAX_BYTES_PER_VIDEO = MAX_GB_PER_VIDEO * 1024 * BYTES_PER_MB;
const fileRules = `Choose up to ${MAX_VIDEOS} MP4, MOV, AVI or MKV videos, each no larger than ${MAX_GB_PER_VIDEO} GB.`;

function UploadScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const flags = useOutletContext();
  const [stadiums, setStadiums] = useState([]);
  const [selectedStadium, setSelectedStadium] = useState('');
  const [typedStadium, setTypedStadium] = useState('');
  const [stadiumError, setStadiumError] = useState('');

  useEffect(() => {
    if (!flags.stadium_dropdown) return;
    fetchStadiums().then(setStadiums).catch(() => setStadiumError('Could not load stadiums.'));
  }, [flags.stadium_dropdown]);

  const [selectedFiles, setSelectedFiles] = useState([]);
  const [validationError, setValidationError] = useState('');
  const [upload, setUpload] = useState(getUploadState);
  const [submittedHere, setSubmittedHere] = useState(null);

  // The transfer continues even if we leave this page. Stop listening on exit.
  useEffect(() => {
    const stopWatching = watchUpload(setUpload);
    return stopWatching;
  }, []);

  const fileCount = selectedFiles.length;
  const multipleVideos = fileCount > 1;
  let selectionLabel = selectedFiles[0]?.name;
  let successMessage = selectionLabel + ' is ready for AI analysis.';
  if (multipleVideos) {
    selectionLabel = fileCount + ' match chunks';
    successMessage = fileCount + ' chunks are ready for AI analysis.';
  }

  let totalBytes = 0;
  for (const file of selectedFiles) {
    totalBytes += file.size;
  }
  const totalMegabytes = (totalBytes / BYTES_PER_MB).toFixed(1);

  const isUploading = upload?.type === 'uploading';
  const progress = (upload?.progress || 0) * 100;
  const progressPercent = Math.round(progress);
  let errorMessage = validationError;
  if (!errorMessage && upload?.type === 'error') errorMessage = upload.message;

  // Select Video(s) only updates the list. Nothing is sent yet.
  function handleFileSelect(event) {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    setSelectedFiles(files);
    setValidationError('');
    if (upload?.type === 'error') cancelTransfer();
  }

  // The first file supplies the team photos for the match.
  function moveFile(fromIndex, toIndex) {
    const reordered = [...selectedFiles];
    reordered[fromIndex] = selectedFiles[toIndex];
    reordered[toIndex] = selectedFiles[fromIndex];
    setSelectedFiles(reordered);
  }

  // Start Upload checks the files, builds the form and sends it to api.js.
  function startUpload() {
    if (fileCount === 0) return;
    if (fileCount > MAX_VIDEOS) {
      setValidationError(fileRules);
      return;
    }

    // Python expects "video" for one file and "videos" for each file in a batch.
    let field = 'video';
    if (multipleVideos) field = 'videos';
    const form = new FormData();
    for (const file of selectedFiles) {
      const validType = /\.(mp4|mov|avi|mkv)$/i.test(file.name);
      if (!validType || file.size > MAX_BYTES_PER_VIDEO) {
        setValidationError(fileRules);
        return;
      }
      form.append(field, file);
    }
    setValidationError('');

    // Add extra fields here. Use the same field name in the Python router.
    const user = JSON.parse(localStorage.getItem('user') || 'null');
    if (user?.userId) form.append('user_id', user.userId);

    // Send one stadium for all selected videos.
    let stadium = '';
    if (flags.stadium_dropdown) stadium = selectedStadium;
    if (flags.stadium_input && typedStadium.trim()) stadium = typedStadium.trim();
    if (stadium) form.append('stadium', stadium);

    uploadVideo(form, setSubmittedHere);
  }

  function cancelUpload() {
    cancelTransfer();
    setSelectedFiles([]);
    setSelectedStadium('');
    setTypedStadium('');
    setValidationError('');
  }

  // The server returns a job ID for one video or a batch ID for several.
  let processingPath;
  let processingState;
  if (upload?.type === 'batch') {
    processingPath = '/batches/' + encodeURIComponent(upload.id);
  } else if (upload?.type === 'job') {
    processingPath = '/processing';
    processingState = { jobId: upload.id, fileName: upload.fileName };
  }

  const uploadComplete = Boolean(processingPath);
  const showPicker = !isUploading && !uploadComplete;
  const showHome = location.pathname !== '/home' && !showPicker;

  // 2. Screen (JSX)
  // A fresh upload shows Generate Summary. Returning from Home resumes it directly.
  if (processingPath) {
    const startedHere = submittedHere?.type === upload.type && submittedHere.id === upload.id;
    if (!startedHere) return <Navigate replace to={processingPath} state={processingState} />;
  }

  // Change these buttons to edit the order of the clips.
  function renderFile(file, index) {
    return (
      <li key={`${file.name}-${index}`} style={styles.fileRow}>
        {file.name}{' '}
        <button type="button" disabled={index === 0} aria-label={`Move ${file.name} earlier`}
          onClick={() => moveFile(index, index - 1)}>↑</button>{' '}
        <button type="button" disabled={index === fileCount - 1} aria-label={`Move ${file.name} later`}
          onClick={() => moveFile(index, index + 1)}>↓</button>
      </li>
    );
  }

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <button style={styles.backButton} onClick={() => navigate(-1)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={AppColors.textPrimary} strokeWidth="2">
            <path d="M15 18l-6-6 6-6"></path>
          </svg>
        </button>
        <p style={styles.headerTitle}>New Analysis</p>
        {showHome && <Link to="/home">Home</Link>}
        {!showHome && <div style={styles.headerSpacer} />}
      </div>

      <div style={styles.content}>
        <div style={styles.titleSection}>
          <h1 style={styles.title}>Match Upload</h1>
          <p style={styles.subtitle}>Upload one video or multiple chunks from the same match.</p>
        </div>

        {showPicker && (
          <div style={styles.uploadZone}>
            <div style={styles.uploadIcon}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="17 8 12 3 7 8"></polyline>
                <line x1="12" y1="3" x2="12" y2="15"></line>
              </svg>
            </div>
            <p style={styles.uploadTitle}>Upload match video</p>
            <p style={styles.uploadDesc}>
              Select up to {MAX_VIDEOS} videos from one match. Each chunk keeps its own events.
            </p>
            <input
              type="file"
              multiple
              accept=".mp4,.mov,.avi,.mkv"
              onChange={handleFileSelect}
              style={styles.fileInput}
              id="video-upload"
            />
            <label htmlFor="video-upload" style={styles.selectButton}>
              Select Video(s)
            </label>
            {fileCount > 0 && (
              <div style={styles.selection}>
                <p style={selectedFileStyle}>
                  ✓ {selectionLabel} ({totalMegabytes} MB)
                </p>
                {multipleVideos && <div style={styles.clipOrder}>
                  <p>Choose the first clip for team kit confirmation. Highlights follow the match clock when available, then upload order.</p>
                  <ol>{selectedFiles.map(renderFile)}</ol>
                </div>}
                {flags.stadium_dropdown && (
                  <label style={styles.stadiumLabel}>
                    Select stadium (optional)
                    <select style={styles.stadiumField} value={selectedStadium}
                      onChange={event => {
                        setSelectedStadium(event.target.value);
                        setTypedStadium('');
                      }}>
                      <option value="">Choose a stadium</option>
                      {stadiums.map(name => <option key={name} value={name}>{name}</option>)}
                    </select>
                    {stadiumError && <span role="alert">{stadiumError}</span>}
                  </label>
                )}
                {flags.stadium_input && (
                  <label style={styles.stadiumLabel}>
                    {flags.stadium_dropdown ? 'Or type a stadium' : 'Stadium (optional)'}
                    <input style={styles.stadiumField} value={typedStadium} maxLength={200}
                      placeholder="Enter stadium name" onChange={event => {
                        setTypedStadium(event.target.value);
                        setSelectedStadium('');
                      }} />
                  </label>
                )}
                <button style={styles.uploadButton} onClick={startUpload}>Start Upload</button>
              </div>
            )}
            <p style={styles.fileTypes}>MP4, MOV, AVI, MKV · up to {MAX_GB_PER_VIDEO} GB per video</p>
          </div>
        )}

        {isUploading && (
          <div style={styles.progressCard}>
            <p style={styles.progressTitle}>Upload Progress</p>
            <div style={styles.progressFile}>
              <div style={styles.fileIconBox}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
                  <rect x="2" y="2" width="20" height="20" rx="2" ry="2"></rect>
                  <line x1="7" y1="2" x2="7" y2="22"></line>
                  <line x1="17" y1="2" x2="17" y2="22"></line>
                  <line x1="2" y1="12" x2="22" y2="12"></line>
                </svg>
              </div>
              <div style={styles.fileInfo}>
                <p style={styles.fileName}>{upload.label}</p>
                <p style={styles.fileSizeText}>
                  {(upload.bytes / BYTES_PER_MB).toFixed(2)} MB
                </p>
              </div>
              <button style={styles.cancelButton} aria-label="Cancel upload" onClick={cancelUpload}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#9e9e9e" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
            <div style={styles.progressStatus}>
              <span>Uploading to AI Engine...</span>
              <span>{progressPercent}%</span>
            </div>
            <div style={styles.progressBar}>
              <div style={{ ...styles.progressFill, width: progress + '%' }} />
            </div>
          </div>
        )}

        {uploadComplete && (
          <div style={styles.successCard}>
            <div style={styles.successIcon}>
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                <polyline points="22 4 12 14.01 9 11.01"></polyline>
              </svg>
            </div>
            <p style={styles.successTitle}>Upload Complete!</p>
            <p style={styles.successDesc}>{successMessage}</p>
          </div>
        )}

        {errorMessage && (
          <div style={styles.errorCard}>
            <p style={styles.errorText} role="alert">{errorMessage}</p>
          </div>
        )}

        <p>After upload, identify the two teams from detected player images.</p>

        <div style={styles.infoAlert}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#2196F3" strokeWidth="2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="16" x2="12" y2="12"></line>
            <line x1="12" y1="8" x2="12.01" y2="8"></line>
          </svg>
          <p style={styles.infoText}>
            You can return Home during analysis. Open Upload Match or the AI Analyst tab to check progress and confirm teams.
          </p>
        </div>
      </div>

      {uploadComplete && (
        <div style={styles.bottomCTA}>
          <button style={styles.generateButton} onClick={() => navigate(processingPath, { state: processingState })}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={AppColors.textPrimary} strokeWidth="2">
              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path>
            </svg>
            Generate Summary
          </button>
          <p style={styles.terms}>By proceeding, you agree to our Terms of Service</p>
        </div>
      )}

      {isUploading && (
        <div style={styles.bottomCTA}>
          <p style={styles.terms}>Uploading... {progressPercent}%</p>
        </div>
      )}
    </div>
  );
}

// 3. Styles
// #region Styles
const styles = {
  stadiumLabel: {
    display: 'grid', gap: 6, textAlign: 'left', maxWidth: 480, margin: '16px auto',
    fontWeight: 600, fontSize: 15, color: AppColors.textPrimary,
  },
  stadiumField: {
    width: '100%', minWidth: 0, padding: 12, fontFamily: FontFamily, fontSize: 16,
    backgroundColor: 'white', border: '1px solid #b9d6c1', borderRadius: 12,
  },
  fileRow: { margin: '8px 0' },
  headerSpacer: { width: '40px' },
  fileInput: { display: 'none' },
  selection: { marginTop: '12px' },
  clipOrder: { textAlign: 'left', marginTop: 12 },
  container: {
    backgroundColor: AppColors.backgroundLight,
    minHeight: '100vh',
    fontFamily: FontFamily,
    display: 'flex',
    flexDirection: 'column',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '16px',
  },
  backButton: {
    width: '40px',
    height: '40px',
    backgroundColor: AppColors.white,
    borderRadius: '50%',
    border: 'none',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 2px 4px rgba(0,0,0,0.05)',
  },
  headerTitle: {
    fontFamily: FontFamily,
    fontSize: '18px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
    margin: 0,
  },
  content: {
    flex: 1,
    padding: '20px',
    overflowY: 'auto',
  },
  titleSection: {
    marginBottom: '24px',
  },
  title: {
    fontFamily: FontFamily,
    fontSize: '24px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
    marginBottom: '4px',
  },
  subtitle: {
    fontFamily: FontFamily,
    fontSize: '14px',
    color: '#757575',
  },
  uploadZone: {
    padding: '32px 16px',
    backgroundColor: `${AppColors.white}80`,
    border: `2px dashed ${AppColors.primary}66`,
    borderRadius: '16px',
    textAlign: 'center',
  },
  uploadIcon: {
    width: '64px',
    height: '64px',
    backgroundColor: `${AppColors.primary}1A`,
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    margin: '0 auto 16px',
  },
  uploadTitle: {
    fontFamily: FontFamily,
    fontSize: '18px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
    marginBottom: '8px',
  },
  uploadDesc: {
    fontFamily: FontFamily,
    fontSize: '14px',
    color: '#757575',
    marginBottom: '20px',
    padding: '0 20px',
  },
  selectButton: {
    display: 'inline-block',
    height: '48px',
    padding: '0 24px',
    backgroundColor: AppColors.primary,
    borderRadius: '24px',
    fontFamily: FontFamily,
    fontSize: '14px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
    cursor: 'pointer',
    lineHeight: '48px',
  },
  fileInfo: {
    fontFamily: FontFamily,
    fontSize: '14px',
    color: AppColors.primary,
    marginTop: '12px',
  },
  fileTypes: {
    fontFamily: FontFamily,
    fontSize: '10px',
    fontWeight: '600',
    letterSpacing: '2px',
    color: '#bdbdbd',
    marginTop: '12px',
  },
  uploadButton: {
    width: '100%',
    height: '48px',
    backgroundColor: AppColors.primary,
    borderRadius: '24px',
    fontFamily: FontFamily,
    fontSize: '16px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
    border: 'none',
    cursor: 'pointer',
    marginTop: '16px',
  },
  progressCard: {
    backgroundColor: AppColors.white,
    borderRadius: '16px',
    padding: '16px',
    boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
  },
  progressTitle: {
    fontFamily: FontFamily,
    fontSize: '16px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
    marginBottom: '16px',
  },
  progressFile: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    marginBottom: '12px',
  },
  fileIconBox: {
    width: '48px',
    height: '48px',
    backgroundColor: `${AppColors.primary}1A`,
    borderRadius: '12px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileName: {
    fontFamily: FontFamily,
    fontSize: '14px',
    fontWeight: '600',
    color: AppColors.textPrimary,
    margin: 0,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  fileSizeText: {
    fontFamily: FontFamily,
    fontSize: '12px',
    fontWeight: '500',
    color: AppColors.primary,
  },
  cancelButton: {
    width: '32px',
    height: '32px',
    backgroundColor: 'transparent',
    border: 'none',
    cursor: 'pointer',
  },
  progressStatus: {
    display: 'flex',
    justifyContent: 'space-between',
    marginBottom: '8px',
  },
  progressBar: {
    height: '8px',
    backgroundColor: '#e0e0e0',
    borderRadius: '4px',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: AppColors.primary,
    transition: 'width 0.15s ease',
  },
  successCard: {
    backgroundColor: AppColors.white,
    borderRadius: '16px',
    padding: '32px 16px',
    textAlign: 'center',
    boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
  },
  successIcon: {
    width: '72px',
    height: '72px',
    backgroundColor: `${AppColors.primary}1A`,
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    margin: '0 auto 16px',
  },
  successTitle: {
    fontFamily: FontFamily,
    fontSize: '20px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
    marginBottom: '8px',
  },
  successDesc: {
    fontFamily: FontFamily,
    fontSize: '14px',
    color: '#757575',
  },
  errorCard: {
    backgroundColor: '#FFF3F0',
    borderRadius: '12px',
    padding: '16px',
    marginTop: '16px',
    border: '1px solid #FFCDD2',
  },
  errorText: {
    fontFamily: FontFamily,
    fontSize: '13px',
    color: '#D32F2F',
    margin: 0,
  },
  infoAlert: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '12px',
    backgroundColor: 'rgba(33, 150, 243, 0.05)',
    borderRadius: '12px',
    padding: '16px',
    marginTop: '24px',
  },
  infoText: {
    fontFamily: FontFamily,
    fontSize: '12px',
    color: '#2196F3',
  },
  bottomCTA: {
    padding: '20px',
    background: `linear-gradient(to top, ${AppColors.backgroundLight}, transparent, transparent)`,
  },
  generateButton: {
    height: '56px',
    backgroundColor: AppColors.primary,
    borderRadius: '16px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px',
    width: '100%',
    border: 'none',
    cursor: 'pointer',
    boxShadow: `0 0 12px ${AppColors.primary}33`,
    fontFamily: FontFamily,
    fontSize: '16px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
  },
  terms: {
    fontFamily: FontFamily,
    fontSize: '11px',
    color: '#bdbdbd',
    textAlign: 'center',
    marginTop: '12px',
  },
};

const selectedFileStyle = { ...styles.fileInfo, fontWeight: '600' };
// #endregion

export default UploadScreen;
