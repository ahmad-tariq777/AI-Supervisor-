import { Link } from 'react-router-dom';

export default function Brand({ className = 'brand', onClick }) {
  return (
    <Link to="/" className={className} onClick={onClick}>
      <span className="brand-mark" aria-hidden="true">
        N
      </span>
      <span className="brand-name">Nexora</span>
    </Link>
  );
}
