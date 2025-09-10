import { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Info } from "lucide-react";
import { getPopularMovies, getMovieDetails, getImageUrl } from "../utils/api";
import "./HomePage.css";

const HomePage = () => {
  const [movies, setMovies] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [details, setDetails] = useState(null); // details for current slide (includes credits)
  const mountedRef = useRef(false);

  // fetch top popular movies (10)
  useEffect(() => {
    const fetch = async () => {
      try {
        const data = await getPopularMovies();
        if (data?.results?.length) {
          setMovies(data.results.slice(0, 15));
        }
      } catch (err) {
        console.error("Could not load popular movies:", err);
      }
    };
    fetch();
  }, []);

  // fetch details (credits, images) for the currently visible movie
  useEffect(() => {
    if (!movies.length) return;
    let cancelled = false;

    const fetchDetails = async () => {
      try {
        const m = movies[currentIndex];
        if (!m) return;
        const d = await getMovieDetails(m.id); // should append credits & images in your api helper
        if (!cancelled) setDetails(d);
      } catch (err) {
        console.error("Could not load details for slide:", err);
        if (!cancelled) setDetails(null);
      }
    };

    // avoid running on mount twice in StrictMode double-render - optional guard
    if (!mountedRef.current) {
      mountedRef.current = true;
      fetchDetails();
    } else {
      fetchDetails();
    }

    return () => {
      cancelled = true;
    };
  }, [movies, currentIndex]);

  const prevSlide = () => {
    if (!movies.length) return;
    setCurrentIndex((prev) => (prev === 0 ? movies.length - 1 : prev - 1));
  };

  const nextSlide = () => {
    if (!movies.length) return;
    setCurrentIndex((prev) => (prev === movies.length - 1 ? 0 : prev + 1));
  };

  if (!movies.length) {
    return (
      <div className="page homepage">
        <div className="loading-center">Loading featured movies…</div>
      </div>
    );
  }

  const movie = movies[currentIndex] || {};
  const cast = details?.credits?.cast?.slice(0, 4) || []; // show up to 3 avatars + +n
  const extraCastCount =
    (details?.credits?.cast?.length || 0) - (cast.length > 0 ? cast.length : 0);

  return (
    <div className="page homepage">
      <div
        className="hero"
        style={{
          backgroundImage: movie.backdrop_path
            ? `url(${getImageUrl(movie.backdrop_path, "original")})`
            : "none",
        }}
      >

        {/* Grid for left + center + right */}
        <div className="hero-grid">
          {/* Left column: label + counter */}
          <aside className="hero-left">
            <div className="left-label">
              WHAT'S ON
              <br />
              THE SCREEN?
            </div>

            <div className="left-counter">
              <span className="dot">{currentIndex + 1}</span>
              <span className="slash">/</span>
              <span className="total">{movies.length}</span>
            </div>
          </aside>

          {/* Middle column: title + overview */}
          <main className="hero-center" aria-live="polite">
            <h1 className="hero-title">{movie.title || movie.name}</h1>
            <p className="hero-overview">
              {(movie.overview || "").length > 240
                ? (movie.overview || "").slice(0, 240).trim() + "..."
                : movie.overview}
            </p>
          </main>

          {/* Right column empty (spacing) */}
          <div className="hero-right" />
        </div>

        {/* Footer row: nav (left) + actors (center) + actions (right) */}
        <div className="hero-footer">
          {/* Bottom-left nav buttons */}
          <div className="hero-nav-left">
            <button
              className="nav-btn"
              onClick={prevSlide}
              aria-label="Previous"
            >
              <ArrowLeft size={22} />
            </button>
            <button className="nav-btn" onClick={nextSlide} aria-label="Next">
              <ArrowRight size={22} />
            </button>
          </div>

          {/* Bottom-center actors */}
          <div className="actors-row">
            <div className="actors-label">
              Actors ({details?.credits?.cast?.length || 0})
            </div>
            <div className="actors-avatars">
              {cast.map((a, i) => (
                <img
                  key={a.id || i}
                  className="actor-avatar"
                  src={
                    a.profile_path
                      ? getImageUrl(a.profile_path, "w185")
                      : "https://via.placeholder.com/44x44?text=?"
                  }
                  alt={a.name}
                  title={a.name}
                />
              ))}
              {extraCastCount > 0 && (
                <div className="actor-more">+{extraCastCount}</div>
              )}
            </div>
          </div>

          {/* Bottom-right action buttons */}
          <div className="hero-actions">
            <Link to={`/movie/${movie.id}`} className="action-btn details">
              Details
            </Link>
            <a href="#features" className="action-btn scroll">
              Scroll
            </a>
          </div>
        </div>
      </div>

      {/* features section anchor */}
      <section id="features" className="container features-section">
        {/* your features content/cards */}
      </section>
    </div>
  );
};

export default HomePage;
