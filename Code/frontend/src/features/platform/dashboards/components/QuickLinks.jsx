import { Link } from 'react-router-dom';
import { FiArrowUpRight } from 'react-icons/fi';

export default function QuickLinks({ items }) {
  return (
    <ul className="link-grid">
      {items.map((item) => (
        <li key={item.to}>
          <Link className="link-card" to={item.to}>
            <FiArrowUpRight className="link-card-arrow" aria-hidden="true" />
            <span className="link-card-title">{item.title}</span>
            <span className="muted">{item.description}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
