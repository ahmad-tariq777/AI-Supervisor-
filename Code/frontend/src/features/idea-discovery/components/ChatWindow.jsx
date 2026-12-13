import { useEffect, useRef, useState } from 'react';
import { FiCpu, FiSend, FiUser } from 'react-icons/fi';
import { formatDateTime } from '../../../shared/utils/format.js';
import { PROFILE_LIMITS } from '../constants.js';

function Bubble({ role, content, createdAt, pending = false }) {
  const isAssistant = role === 'assistant';
  return (
    <li className={`chat-message chat-message-${isAssistant ? 'assistant' : 'student'}`}>
      <span className="chat-avatar" aria-hidden="true">
        {isAssistant ? <FiCpu /> : <FiUser />}
      </span>
      <div className="chat-bubble">
        <p className="chat-author">{isAssistant ? 'AI Supervisor' : 'You'}</p>
        <p className="chat-text">{content}</p>
        {pending ? (
          <p className="chat-time muted">Sending…</p>
        ) : (
          createdAt && <p className="chat-time muted">{formatDateTime(createdAt)}</p>
        )}
      </div>
    </li>
  );
}

export default function ChatWindow({ messages, pending = null, busy = false, disabledReason = '', onSend, children }) {
  const [text, setText] = useState('');
  const endRef = useRef(null);
  const disabled = busy || Boolean(disabledReason);
  const trimmed = text.trim();

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length, pending, busy]);

  const submit = async () => {
    if (disabled || !trimmed) return;
    const sent = await onSend(trimmed);
    if (sent) setText('');
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    submit();
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent?.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div className="chat-window">
      <ol className="chat-messages" role="log" aria-live="polite" aria-label="Conversation">
        {messages.map((message, index) => (
          <Bubble
            key={`${message.createdAt}-${index}`}
            role={message.role}
            content={message.content}
            createdAt={message.createdAt}
          />
        ))}
        {pending && <Bubble role="student" content={pending} pending />}
        <li ref={endRef} className="chat-end" aria-hidden="true" />
      </ol>

      {children}

      <form className="chat-form" onSubmit={handleSubmit}>
        <label className="sr-only" htmlFor="chat-input">
          Your answer
        </label>
        <textarea
          id="chat-input"
          rows={2}
          value={text}
          maxLength={PROFILE_LIMITS.message}
          placeholder={disabledReason || 'Type your answer. Press Enter to send, Shift+Enter for a new line.'}
          disabled={disabled}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <div className="chat-form-footer">
          <span className="muted chat-counter">
            {text.length}/{PROFILE_LIMITS.message}
          </span>
          <button className="btn btn-primary" type="submit" disabled={disabled || !trimmed}>
            <FiSend aria-hidden="true" />
            Send
          </button>
        </div>
      </form>
    </div>
  );
}
