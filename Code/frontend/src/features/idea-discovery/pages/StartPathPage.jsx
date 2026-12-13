import { useState } from 'react';
import { FiArrowRight } from 'react-icons/fi';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { messageForError } from '../../../shared/api/errorMessages.js';
import ErrorBanner from '../../../shared/components/common/ErrorBanner.jsx';
import useApiResource from '../../../shared/hooks/useApiResource.js';
import * as projectsApi from '../../platform/projects/api/projectsApi.js';
import * as discoveryApi from '../api/discoveryApi.js';
import { DISCOVERY_PATH, IDEA_DISCOVERY_STAGE, discoveryPaths } from '../constants.js';

async function loadStart(projectId, signal) {
  const project = await projectsApi.getProject(projectId, signal);
  let discovery = null;
  try {
    discovery = await discoveryApi.getDiscovery(projectId, signal);
  } catch (error) {
    if (error?.status !== 404) throw error;
  }
  return { project, discovery };
}

const OPTIONS = Object.freeze([
  {
    value: DISCOVERY_PATH.AI,
    title: 'Find a project idea using AI',
    text: 'The AI asks a few short questions about your interests, skills and resources, then helps you find a suitable idea.'
  },
  {
    value: DISCOVERY_PATH.EXISTING,
    title: 'Continue with an existing project idea',
    text: 'You already know what you want to build. Describe your idea directly and skip the questions.'
  }
]);

export default function StartPathPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const paths = discoveryPaths(projectId);
  const { data, loading, error } = useApiResource((signal) => loadStart(projectId, signal), [projectId]);
  const [choice, setChoice] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  if (loading && !data) return <p className="muted">Loading...</p>;

  if (error) {
    return (
      <section className="card">
        <h1>Idea discovery unavailable</h1>
        <ErrorBanner message={messageForError(error)} />
        <Link to="/projects">Back to projects</Link>
      </section>
    );
  }

  if (!data) return null;

  const { project, discovery } = data;
  const locked = project.stage !== IDEA_DISCOVERY_STAGE;
  const selected = choice ?? discovery?.path ?? null;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!selected || locked) return;
    setSubmitError('');
    setSubmitting(true);
    try {
      await discoveryApi.startPath(projectId, selected);
      navigate(selected === DISCOVERY_PATH.AI ? paths.chat : paths.idea);
    } catch (caught) {
      setSubmitError(messageForError(caught));
      setSubmitting(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <p className="breadcrumb">
            <Link to="/projects">Projects</Link> / <Link to={paths.project}>{project.title}</Link>
          </p>
          <h1>Start your project idea</h1>
        </div>
      </div>

      <section className="card form-card" aria-labelledby="path-heading">
        <h2 id="path-heading">How would you like to start?</h2>
        <ErrorBanner message={submitError} />
        {locked && (
          <p className="notice-banner">
            This project has moved past the Idea Discovery stage, so this choice can no longer be changed.
          </p>
        )}
        {project.selectedIdeaId && !locked && (
          <p className="notice-banner">
            An idea has already been chosen for this project, so the way you started can no longer be changed.
          </p>
        )}
        <form className="form" onSubmit={handleSubmit}>
          <fieldset className="form-field choice-group" disabled={locked || submitting}>
            <legend>Choose one</legend>
            {OPTIONS.map((option) => (
              <label className="choice" key={option.value}>
                <input
                  type="radio"
                  name="path"
                  value={option.value}
                  checked={selected === option.value}
                  onChange={() => setChoice(option.value)}
                />
                <span>
                  <strong>{option.title}</strong>
                  <span className="muted"> {option.text}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="form-actions">
            <button className="btn btn-primary" type="submit" disabled={!selected || locked || submitting}>
              <FiArrowRight aria-hidden="true" />
              {submitting ? 'Please wait...' : 'Continue'}
            </button>
            <Link className="btn btn-secondary" to={paths.project}>
              Back to project
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}
