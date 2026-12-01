import { Link } from 'react-router-dom';

export default function QuickLinks({ items }) {
  return (
    <ul className="link-grid">
      {items.map((item) => (
        <li key={item.to}>
          <Link className="link-card" to={item.to}>
            <span className="link-card-title">{item.title}</span>
            <span className="muted">{item.description}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
