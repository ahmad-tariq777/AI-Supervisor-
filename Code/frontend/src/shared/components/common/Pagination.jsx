export default function Pagination({ page, total, limit, loading = false, label = 'Pages', onChange }) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  if (totalPages <= 1) return null;

  return (
    <nav className="pagination" aria-label={label}>
      <button
        className="btn btn-secondary"
        type="button"
        onClick={() => onChange(page - 1)}
        disabled={page <= 1 || loading}
      >
        Previous
      </button>
      <span className="muted">
        Page {page} of {totalPages}
      </span>
      <button
        className="btn btn-secondary"
        type="button"
        onClick={() => onChange(page + 1)}
        disabled={page >= totalPages || loading}
      >
        Next
      </button>
    </nav>
  );
}
