import { useState } from 'react';
import { FiPlus, FiX } from 'react-icons/fi';
import FieldError from '../../../shared/components/common/FieldError.jsx';
import { PROFILE_LIMITS } from '../constants.js';
import { mergeItems } from '../utils/lists.js';

export default function ListField({ id, label, hint, required, items, error, disabled, onChange }) {
  const [input, setInput] = useState('');
  const [localError, setLocalError] = useState('');
  const shownError = localError || error;

  const commit = () => {
    if (!input.trim()) return;
    const result = mergeItems(items, input, {
      maxItems: PROFILE_LIMITS.listItems,
      maxLength: PROFILE_LIMITS.listItem
    });
    setLocalError(result.error);
    if (!result.error) {
      onChange(result.items);
      setInput('');
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
    }
  };

  const remove = (item) => {
    setLocalError('');
    onChange(items.filter((current) => current !== item));
  };

  const describedBy = [hint ? `${id}-hint` : null, shownError ? `${id}-error` : null].filter(Boolean).join(' ');

  return (
    <div className="form-field">
      <label htmlFor={id}>
        {label} <span className="muted">{required ? '(required)' : '(optional)'}</span>
      </label>
      {hint && (
        <p className="muted field-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}

      {items.length > 0 && (
        <ul className="tag-list" aria-label={label}>
          {items.map((item) => (
            <li key={item} className="tag">
              <span>{item}</span>
              {!disabled && (
                <button
                  type="button"
                  className="tag-remove"
                  aria-label={`Remove ${item}`}
                  onClick={() => remove(item)}
                >
                  <FiX aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="inline-form">
        <input
          id={id}
          type="text"
          value={input}
          disabled={disabled}
          maxLength={PROFILE_LIMITS.listItem * 4}
          onChange={(event) => {
            setInput(event.target.value);
            setLocalError('');
          }}
          onKeyDown={handleKeyDown}
          onBlur={commit}
          aria-invalid={Boolean(shownError)}
          aria-describedby={describedBy || undefined}
        />
        <button className="btn btn-secondary" type="button" onClick={commit} disabled={disabled || !input.trim()}>
          <FiPlus aria-hidden="true" />
          Add
        </button>
      </div>
      <FieldError id={`${id}-error`} message={shownError} />
    </div>
  );
}
