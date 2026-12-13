import { useEffect, useState } from 'react';
import { FiSave } from 'react-icons/fi';
import { Link, useParams } from 'react-router-dom';
import { fieldErrorsFrom, messageForError } from '../../../shared/api/errorMessages.js';
import ErrorBanner from '../../../shared/components/common/ErrorBanner.jsx';
import FieldError from '../../../shared/components/common/FieldError.jsx';
import useApiResource from '../../../shared/hooks/useApiResource.js';
import * as projectsApi from '../../platform/projects/api/projectsApi.js';
import * as discoveryApi from '../api/discoveryApi.js';
import { IDEA_DISCOVERY_STAGE, IDEA_LIMITS, discoveryPaths } from '../constants.js';
import { cleanIdea, validateIdea } from '../utils/validation.js';

const EMPTY = Object.freeze({ title: '', problemStatement: '', targetUsers: '', proposedSolution: '' });

const FIELDS = Object.freeze([
  {
    name: 'title',
    label: 'Project title',
    kind: 'input',
    max: IDEA_LIMITS.titleMax,
    hint: 'A short name for your project.'
  },
  {
    name: 'problemStatement',
    label: 'Problem',
    kind: 'textarea',
    rows: 5,
    max: IDEA_LIMITS.problemMax,
    hint: 'What problem does your project address, and why does it matter?'
  },
  {
    name: 'targetUsers',
    label: 'Target users',
    kind: 'textarea',
    rows: 3,
    max: IDEA_LIMITS.targetUsersMax,
    hint: 'Who will use it?'
  },
  {
    name: 'proposedSolution',
    label: 'Proposed solution',
    kind: 'textarea',
    rows: 6,
    max: IDEA_LIMITS.solutionMax,
    hint: 'How will your project solve the problem?'
  }
]);

async function loadIdeaPage(projectId, signal) {
  const project = await projectsApi.getProject(projectId, signal);
  const { ideas } = await discoveryApi.listIdeas(projectId, signal);
  const own = ideas.find((idea) => idea.source === 'student') ?? null;
  return { project, own };
}

export default function SubmitIdeaPage() {
  const { projectId } = useParams();
  const paths = discoveryPaths(projectId);
  const { data, loading, error } = useApiResource((signal) => loadIdeaPage(projectId, signal), [projectId]);
  const [form, setForm] = useState(EMPTY);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [savedIdea, setSavedIdea] = useState(null);

  useEffect(() => {
    if (data?.own) {
      setForm({
        title: data.own.title,
        problemStatement: data.own.problemStatement,
        targetUsers: data.own.targetUsers,
        proposedSolution: data.own.proposedSolution
      });
    }
  }, [data]);

  if (loading && !data) return <p className="muted">Loading...</p>;

  if (error) {
    return (
      <section className="card">
        <h1>Idea submission unavailable</h1>
        <ErrorBanner message={messageForError(error)} />
        <Link to="/projects">Back to projects</Link>
      </section>
    );
  }

  if (!data) return null;

  const { project, own } = data;
  const locked = project.stage !== IDEA_DISCOVERY_STAGE;
  const alreadySubmitted = Boolean(own) || Boolean(savedIdea);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setSavedIdea(null);
    setForm((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const errors = validateIdea(form);
    setFieldErrors(errors);
    setSubmitError('');
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const { idea } = await discoveryApi.submitIdea(projectId, cleanIdea(form));
      setSavedIdea(idea);
      setForm({
        title: idea.title,
        problemStatement: idea.problemStatement,
        targetUsers: idea.targetUsers,
        proposedSolution: idea.proposedSolution
      });
    } catch (caught) {
      const serverErrors = fieldErrorsFrom(caught);
      setFieldErrors(serverErrors);
      if (Object.keys(serverErrors).length === 0) setSubmitError(messageForError(caught));
    } finally {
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
          <h1>Submit your project idea</h1>
        </div>
        <Link className="btn btn-secondary" to={paths.start}>
          Find an idea with AI instead
        </Link>
      </div>

      <section className="card form-card" aria-labelledby="idea-heading">
        <h2 id="idea-heading">Describe your idea</h2>
        <p className="muted">
          You do not need to answer any discovery questions. Describe the idea in your own words; it becomes the idea
          for this project.
        </p>
        <ErrorBanner message={submitError} />
        {locked && (
          <p className="notice-banner">
            This project has moved past the Idea Discovery stage, so the idea can no longer be changed.
          </p>
        )}
        {alreadySubmitted && !savedIdea && !locked && (
          <p className="notice-banner">You have already submitted an idea. Saving again updates it.</p>
        )}
        {savedIdea && (
          <p className="success-text" role="status">
            Your idea has been saved and selected for this project.
          </p>
        )}

        <form className="form" onSubmit={handleSubmit} noValidate>
          {FIELDS.map((field) => {
            const Control = field.kind === 'textarea' ? 'textarea' : 'input';
            const length = form[field.name].length;
            const describedBy = [`${field.name}-hint`, fieldErrors[field.name] ? `${field.name}-error` : null]
              .filter(Boolean)
              .join(' ');
            return (
              <div className="form-field" key={field.name}>
                <label htmlFor={field.name}>{field.label}</label>
                <p className="muted field-hint" id={`${field.name}-hint`}>
                  {field.hint}
                </p>
                <Control
                  id={field.name}
                  name={field.name}
                  {...(field.kind === 'textarea' ? { rows: field.rows } : { type: 'text' })}
                  value={form[field.name]}
                  disabled={locked || submitting}
                  onChange={handleChange}
                  aria-invalid={Boolean(fieldErrors[field.name])}
                  aria-describedby={describedBy}
                />
                <p className={`muted chat-counter ${length > field.max ? 'counter-over' : ''}`}>
                  {length}/{field.max}
                </p>
                <FieldError id={`${field.name}-error`} message={fieldErrors[field.name]} />
              </div>
            );
          })}

          <div className="form-actions">
            <button className="btn btn-primary" type="submit" disabled={locked || submitting}>
              <FiSave aria-hidden="true" />
              {submitting ? 'Saving...' : alreadySubmitted ? 'Update idea' : 'Submit idea'}
            </button>
            <Link className="btn btn-secondary" to={paths.project}>
              {savedIdea ? 'Back to project' : 'Cancel'}
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}
