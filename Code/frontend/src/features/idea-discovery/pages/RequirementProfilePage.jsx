import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { messageForError } from '../../../shared/api/errorMessages.js';
import ErrorBanner from '../../../shared/components/common/ErrorBanner.jsx';
import useApiResource from '../../../shared/hooks/useApiResource.js';
import * as projectsApi from '../../platform/projects/api/projectsApi.js';
import * as discoveryApi from '../api/discoveryApi.js';
import ProfileForm from '../components/ProfileForm.jsx';
import { DISCOVERY_PATH, IDEA_DISCOVERY_STAGE, discoveryPaths } from '../constants.js';

export default function RequirementProfilePage() {
  const { projectId } = useParams();
  const paths = discoveryPaths(projectId);
  const { data: discovery, loading, error } = useApiResource(
    (signal) => discoveryApi.getDiscovery(projectId, signal),
    [projectId]
  );
  const { data: project } = useApiResource((signal) => projectsApi.getProject(projectId, signal), [projectId]);
  const [override, setOverride] = useState(null);

  if (loading && !discovery) return <p className="muted">Loading profile...</p>;

  if (error) {
    return (
      <section className="card">
        <h1>Profile unavailable</h1>
        <ErrorBanner message={messageForError(error)} />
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

  const current = override ?? discovery;

  if (current.path !== DISCOVERY_PATH.AI) {
    return (
      <section className="card">
        <h1>No profile to review</h1>
        <p>You chose to continue with your own idea, so there is no requirement profile.</p>
        <Link className="btn btn-primary" to={paths.idea}>
          Describe your idea
        </Link>
      </section>
    );
  }

  const stageLocked = project ? project.stage !== IDEA_DISCOVERY_STAGE : false;
  const busy = Boolean(current.activeJobId);
  const locked = stageLocked || busy;
  let lockedReason = '';
  if (stageLocked) lockedReason = 'This project has moved past the Idea Discovery stage, so the profile can no longer be changed.';
  else if (busy) lockedReason = 'The AI is still answering your last message. Come back to this page in a moment.';

  const handleSave = async (profile, confirm) => {
    const updated = await discoveryApi.updateProfile(projectId, profile, confirm);
    setOverride(updated);
    return updated;
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <p className="breadcrumb">
            <Link to="/projects">Projects</Link> /{' '}
            <Link to={paths.project}>{project ? project.title : 'Project'}</Link>
          </p>
          <h1>Your requirement profile</h1>
        </div>
        <span className={`chip ${current.confirmedAt ? 'chip-tone-success' : 'chip-tone-warning'}`}>
          {current.confirmedAt ? 'Confirmed' : 'Not confirmed yet'}
        </span>
      </div>

      <section className="card form-card" aria-labelledby="profile-heading">
        <h2 id="profile-heading">Review what the AI collected</h2>
        <p className="muted">
          Check each answer and correct anything that is wrong. Fields marked required must be filled before you can
          confirm. Optional fields you leave empty will not be asked about again.
        </p>
        <ProfileForm discovery={current} locked={locked} lockedReason={lockedReason} onSave={handleSave} />
      </section>

      <div className="form-actions">
        <Link className="btn btn-secondary" to={paths.chat}>
          Back to the conversation
        </Link>
        <Link className="btn btn-secondary" to={paths.idea}>
          Submit my own idea instead
        </Link>
      </div>
    </div>
  );
}
