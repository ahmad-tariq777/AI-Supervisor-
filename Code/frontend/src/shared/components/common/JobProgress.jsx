import { messageForError } from '../../api/errorMessages.js';
import { FiCheckCircle, FiRefreshCw } from 'react-icons/fi';
import ErrorBanner from './ErrorBanner.jsx';

function describe(status, job, label) {
  if (status === 'starting') return 'Starting the request…';
  if (status === 'queued') {
    if (job?.retrying) {
      return `A temporary problem occurred. Trying again (attempt ${Math.min(
        job.attempts + 1,
        job.maxAttempts
      )} of ${job.maxAttempts})…`;
    }
    if (job?.queuePosition > 1) {
      return `Waiting in the queue. ${job.queuePosition - 1} request${
        job.queuePosition === 2 ? '' : 's'
      } ahead of yours.`;
    }
    return 'Waiting for the AI to become free…';
  }
  if (status === 'running') return `${label}. This can take a few minutes on local hardware.`;
  return '';
}

export default function JobProgress({
  status,
  job = null,
  error = null,
  connectionProblem = false,
  label = 'The AI is working on it',
  onRetry
}) {
  if (!status || status === 'idle') return null;

  if (status === 'failed') {
    return (
      <div className="job-progress job-progress-failed">
        <ErrorBanner message={messageForError(error)} />
        {onRetry && (
          <button type="button" className="btn btn-secondary" onClick={onRetry}>
            <FiRefreshCw aria-hidden="true" />
            Try again
          </button>
        )}
      </div>
    );
  }

  if (status === 'succeeded') {
    return (
      <div className="job-progress job-progress-done" role="status">
        <FiCheckCircle aria-hidden="true" />
        <p>The AI has finished.</p>
      </div>
    );
  }

  return (
    <div className="job-progress" role="status" aria-live="polite" aria-busy="true">
      <p className="job-progress-text">{describe(status, job, label)}</p>
      <div className="job-progress-bar" role="progressbar" aria-label={label}>
        <span className="job-progress-bar-fill" />
      </div>
      {connectionProblem && (
        <p className="muted job-progress-note">
          Connection problem. Still trying to reach the server…
        </p>
      )}
    </div>
  );
}
