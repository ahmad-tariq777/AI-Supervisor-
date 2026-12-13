import { FiCheckCircle, FiCircle, FiEdit3 } from 'react-icons/fi';
import { Link, useParams } from 'react-router-dom';
import { messageForError } from '../../../shared/api/errorMessages.js';
import ErrorBanner from '../../../shared/components/common/ErrorBanner.jsx';
import JobProgress from '../../../shared/components/common/JobProgress.jsx';
import useApiResource from '../../../shared/hooks/useApiResource.js';
import * as projectsApi from '../../platform/projects/api/projectsApi.js';
import ChatWindow from '../components/ChatWindow.jsx';
import { DISCOVERY_PATH, IDEA_DISCOVERY_STAGE, PROFILE_FIELDS, REQUIRED_FIELDS, discoveryPaths } from '../constants.js';
import useDiscoveryChat from '../hooks/useDiscoveryChat.js';

const FULL_MESSAGE = 'The conversation is full. Review and confirm your profile to continue.';

function Summary({ discovery, paths }) {
  const missing = new Set(discovery.missingRequired);
  const required = PROFILE_FIELDS.filter((field) => REQUIRED_FIELDS.includes(field.key));
  return (
    <aside className="card chat-summary" aria-labelledby="summary-heading">
      <h2 id="summary-heading">What the AI knows so far</h2>
      <ul className="summary-list">
        {required.map((field) => {
          const done = !missing.has(field.key);
          return (
            <li key={field.key} className={done ? 'summary-done' : 'summary-todo'}>
              {done ? <FiCheckCircle aria-hidden="true" /> : <FiCircle aria-hidden="true" />}
              <span>{field.summary}</span>
              <span className="sr-only">{done ? 'collected' : 'still needed'}</span>
            </li>
          );
        })}
      </ul>
      {discovery.readyForResearch ? (
        <p className="notice-banner">You have given enough information. Review and confirm your profile.</p>
      ) : (
        <p className="muted">The AI needs the items above before your profile can be confirmed.</p>
      )}
      <Link className="btn btn-secondary" to={paths.profile}>
        <FiEdit3 aria-hidden="true" />
        Review and edit profile
      </Link>
    </aside>
  );
}

export default function DiscoveryChatPage() {
  const { projectId } = useParams();
  const paths = discoveryPaths(projectId);
  const chat = useDiscoveryChat(projectId);
  const { data: project } = useApiResource((signal) => projectsApi.getProject(projectId, signal), [projectId]);
  const { discovery, job } = chat;

  if (chat.loading && !discovery) return <p className="muted">Loading conversation...</p>;

  if (chat.loadError) {
    return (
      <section className="card">
        <h1>Conversation unavailable</h1>
        <ErrorBanner message={messageForError(chat.loadError)} />
        <div className="form-actions">
          <Link className="btn btn-primary" to={paths.start}>
            Choose how to start
          </Link>
          <Link className="btn btn-secondary" to={paths.project}>
            Back to project
          </Link>
        </div>
      </section>
    );
  }

  if (!discovery) return null;

  if (discovery.path !== DISCOVERY_PATH.AI) {
    return (
      <section className="card">
        <h1>You chose to continue with your own idea</h1>
        <p>There are no questions to answer on this path.</p>
        <div className="form-actions">
          <Link className="btn btn-primary" to={paths.idea}>
            Describe your idea
          </Link>
          <Link className="btn btn-secondary" to={paths.start}>
            Change how you started
          </Link>
        </div>
      </section>
    );
  }

  const locked = project ? project.stage !== IDEA_DISCOVERY_STAGE : false;
  const full = discovery.messages.length + 2 > 80;
  let disabledReason = '';
  if (locked) disabledReason = 'This project has moved past the Idea Discovery stage.';
  else if (full) disabledReason = FULL_MESSAGE;

  const unavailable = job.error?.code === 'AI_SERVICE_UNAVAILABLE';

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <p className="breadcrumb">
            <Link to="/projects">Projects</Link> /{' '}
            <Link to={paths.project}>{project ? project.title : 'Project'}</Link>
          </p>
          <h1>Find your project idea</h1>
        </div>
        <Link className="btn btn-secondary" to={paths.idea}>
          I already have an idea
        </Link>
      </div>

      <div className="chat-layout">
        <section className="card chat-card" aria-labelledby="chat-heading">
          <h2 id="chat-heading" className="sr-only">
            Conversation with the AI
          </h2>
          <ChatWindow
            messages={discovery.messages}
            pending={chat.pending}
            busy={job.isBusy}
            disabledReason={disabledReason}
            onSend={chat.send}
          >
            <JobProgress
              status={job.status}
              job={job.job}
              error={job.error}
              connectionProblem={job.connectionProblem}
              label="The AI is reading your answer"
            />
            {job.status === 'failed' && (
              <p className="muted chat-hint">
                Your last answer was saved. Send it again, or{' '}
                <Link to={paths.profile}>fill in your profile yourself</Link>.
              </p>
            )}
            {unavailable && (
              <p className="notice-banner">
                The AI is not available right now. You can <Link to={paths.idea}>submit your own idea</Link> instead.
              </p>
            )}
          </ChatWindow>
        </section>

        <Summary discovery={discovery} paths={paths} />
      </div>
    </div>
  );
}
