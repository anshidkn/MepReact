import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <section className="not-found-page" aria-labelledby="not-found-title">
      <h1 id="not-found-title">Page not found</h1>
      <p>We couldn’t find the page you requested.</p>
      <Link to="/">Return to home</Link>
    </section>
  );
}
