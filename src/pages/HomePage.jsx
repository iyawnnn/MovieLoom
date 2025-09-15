import { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Info } from "lucide-react";
import {
  getPopularMovies,
  getMovieDetails,
  getImageUrl,
  getNowPlayingMovies,
} from "../utils/api";
import { getTopRatedMovies } from "../utils/api";
import { getUpcomingMovies } from "../utils/api";
import "./HomePage.css";

const HomePage = () => {
  const [movies, setMovies] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [details, setDetails] = useState(null);
  const [fade, setFade] = useState(false);
  const mountedRef = useRef(false);
  const [nowPlaying, setNowPlaying] = useState([]);
  const [npIndex, setNpIndex] = useState(0);
  const npScrollerRef = useRef(null);
  const popularScrollerRef = useRef(null);
  const [topRated, setTopRated] = useState([]);
  const topRatedScrollerRef = useRef(null);
  const [upcoming, setUpcoming] = useState([]);
  const upcomingScrollerRef = useRef(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.title = "Home | MovieLoom";
  }, []);

  useEffect(() => {
    const fetch = async () => {
      try {
        const data = await getPopularMovies();
        if (data?.results?.length) {
          setMovies(data.results.slice(0, 15));
        }
      } catch (err) {
        console.error("Could not load popular movies:", err);
      } finally {
        setLoading(false);
      }
    };
    fetch();
  }, []);

  useEffect(() => {
    if (!movies.length) return;

    const interval = setInterval(() => {
      setFade(true);

      setTimeout(() => {
        setCurrentIndex((prev) => (prev === movies.length - 1 ? 0 : prev + 1));
        setFade(false);
      }, 600);
    }, 7000);

    return () => clearInterval(interval);
  }, [movies]);

  // fetch details (credits, images) for the currently visible movie
  useEffect(() => {
    if (!movies.length) return;
    let cancelled = false;

    const fetchDetails = async () => {
      try {
        const m = movies[currentIndex];
        if (!m) return;
        const d = await getMovieDetails(m.id);
        if (!cancelled) setDetails(d);
      } catch (err) {
        console.error("Could not load details for slide:", err);
        if (!cancelled) setDetails(null);
      }
    };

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

  useEffect(() => {
    const run = async () => {
      try {
        const data = await getNowPlayingMovies(1, {
          region: "US",
          language: "en-US",
        });
        const today = new Date();
        const withinDays = (dateStr, days) => {
          if (!dateStr) return false;
          const dt = new Date(dateStr);
          const diff = (today - dt) / (1000 * 60 * 60 * 24);
          return diff >= -7 && diff <= days;
        };
        const curated = (data?.results || [])
          .filter((m) => m.release_date && withinDays(m.release_date, 45))
          .filter((m) => m.vote_count > 5)
          .sort((a, b) => new Date(b.release_date) - new Date(a.release_date));
        setNowPlaying(curated);
        setNpIndex(0);
      } catch (e) {
        console.error("Failed to load Now Playing:", e);
        setNowPlaying([]);
        setNpIndex(0);
      }
    };
    run();
  }, []);

  useEffect(() => {
    const fetch = async () => {
      try {
        const data = await getTopRatedMovies();
        if (data?.results?.length) {
          setTopRated(data.results.slice(0, 15));
        }
      } catch (err) {
        console.error("Could not load top rated movies:", err);
      }
    };
    fetch();
  }, []);

  // fetch upcoming
  useEffect(() => {
    const fetchUpcoming = async () => {
      try {
        const data = await getUpcomingMovies(1, {
          language: "en-US",
          daysAhead: 365,
        });
        if (data?.results?.length) {
          const sorted = data.results.sort(
            (a, b) => (b.popularity || 0) - (a.popularity || 0)
          );
          setUpcoming(sorted.slice(0, 15));
        }
      } catch (err) {
        console.error("Could not load upcoming movies:", err);
        setUpcoming([]);
      }
    };

    fetchUpcoming();
  }, []);

  const prevSlide = () => {
    if (!movies.length) return;
    setCurrentIndex((prev) => (prev === 0 ? movies.length - 1 : prev - 1));
  };

  const nextSlide = () => {
    if (!movies.length) return;
    setCurrentIndex((prev) => (prev === movies.length - 1 ? 0 : prev + 1));
  };

  const scrollAmount = 220 + 18;

  const nextNp = () => {
    if (npScrollerRef.current) {
      npScrollerRef.current.scrollBy({
        left: scrollAmount,
        behavior: "smooth",
      });
    }
  };

  const prevNp = () => {
    if (npScrollerRef.current) {
      npScrollerRef.current.scrollBy({
        left: -scrollAmount,
        behavior: "smooth",
      });
    }
  };

  const scrollToNpIndex = (index) => {
    const scroller = npScrollerRef.current;
    if (!scroller) return;
    const cards = scroller.querySelectorAll(".np-card");
    const el = cards[index];
    if (!el) return;
    const cardRect = el.getBoundingClientRect();
    const scrollRect = scroller.getBoundingClientRect();
    const delta = cardRect.left - scrollRect.left;
    scroller.scrollTo({
      left: scroller.scrollLeft + delta,
      behavior: "smooth",
    });
  };

  useEffect(() => {
    if (nowPlaying.length) scrollToNpIndex(npIndex);
  }, [nowPlaying]);

  if (!movies.length || loading) {
    return (
      <div className="page loading-screen">
        <div className="loader-box">
          <div className="loader" />
          <p className="muted">Loading featured movies…</p>
        </div>
      </div>
    );
  }

  const movie = movies[currentIndex] || {};
  const cast = details?.credits?.cast?.slice(0, 4) || [];
  const extraCastCount =
    (details?.credits?.cast?.length || 0) - (cast.length > 0 ? cast.length : 0);

  return (
    <div className="page homepage">
      <div className="hero">
        {/* Background image layer */}
        <div
          className={`hero-bg ${fade ? "fade" : ""}`}
          style={{
            backgroundImage: movie.backdrop_path
              ? `url(${getImageUrl(movie.backdrop_path, "original")})`
              : "none",
          }}
        />
        <div className="hero-grid">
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

          <main className="hero-center" aria-live="polite">
            <h1 className="hero-title">{movie.title || movie.name}</h1>
            <p className="hero-overview">
              {(movie.overview || "").length > 240
                ? (movie.overview || "").slice(0, 240).trim() + "..."
                : movie.overview}
            </p>
          </main>
        </div>

        <div className="hero-footer">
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

          <div className="hero-actions">
            <Link to={`/movie/${movie.id}`} className="action-btn details">
              Details
            </Link>
            <a
              href="#nowplaying"
              className="action-btn scroll"
              onClick={(e) => {
                e.preventDefault();
                const el = document.querySelector("#nowplaying");
                if (el) {
                  const offset = 100; 
                  const top =
                    el.getBoundingClientRect().top + window.scrollY - offset;
                  window.scrollTo({ top, behavior: "smooth" });
                }
              }}
            >
              Showing
            </a>
          </div>
        </div>
      </div>

      {/* Now Playing */}
      <section className="nowplaying-section" id="nowplaying">
        <div className="np-header">
          <h2 className="np-title">Now Playing</h2>
          <div className="np-controls">
            <button
              className="np-btn"
              onClick={prevNp}
              aria-label="Previous movie"
            >
              <ArrowLeft className="arrow-icon" />
            </button>
            <button className="np-btn" onClick={nextNp} aria-label="Next movie">
              <ArrowRight className="arrow-icon" />
            </button>
          </div>
        </div>

        <div className="np-scroller" ref={npScrollerRef}>
          {nowPlaying.map((m, idx) => (
            <Link
              key={m.id}
              to={`/movie/${m.id}`}
              className="np-card"
              data-index={idx}
            >
              <div className="np-thumb large">
                {m.poster_path ? (
                  <img
                    src={getImageUrl(m.poster_path, "w500")}
                    alt={m.title}
                    loading="lazy"
                  />
                ) : (
                  <div className="np-placeholder">No Image</div>
                )}
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Popular */}
      <section className="popular-section">
        <div className="np-header">
          <h2 className="np-title">Popular</h2>
          <div className="np-controls">
            <button
              className="np-btn"
              onClick={() => {
                if (popularScrollerRef.current) {
                  popularScrollerRef.current.scrollBy({
                    left: -scrollAmount,
                    behavior: "smooth",
                  });
                }
              }}
              aria-label="Previous popular movie"
            >
              <ArrowLeft size={18} />
            </button>
            <button
              className="np-btn"
              onClick={() => {
                if (popularScrollerRef.current) {
                  popularScrollerRef.current.scrollBy({
                    left: scrollAmount,
                    behavior: "smooth",
                  });
                }
              }}
              aria-label="Next popular movie"
            >
              <ArrowRight size={18} />
            </button>
          </div>
        </div>

        <div className="np-scroller" ref={popularScrollerRef}>
          {movies.slice(0, 12).map((m, idx) => (
            <Link
              key={m.id}
              to={`/movie/${m.id}`}
              className="np-card"
              data-index={idx}
            >
              <div className="np-thumb large">
                {m.poster_path ? (
                  <img
                    src={getImageUrl(m.poster_path, "w500")}
                    alt={m.title}
                    loading="lazy"
                  />
                ) : (
                  <div className="np-placeholder">No Image</div>
                )}
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Top Rated */}
      <section className="toprated-section">
        <div className="np-header">
          <h2 className="np-title">Top Rated</h2>
          <div className="np-controls">
            <button
              className="np-btn"
              onClick={() => {
                if (topRatedScrollerRef.current) {
                  topRatedScrollerRef.current.scrollBy({
                    left: -scrollAmount,
                    behavior: "smooth",
                  });
                }
              }}
              aria-label="Previous top rated movie"
            >
              <ArrowLeft size={18} />
            </button>
            <button
              className="np-btn"
              onClick={() => {
                if (topRatedScrollerRef.current) {
                  topRatedScrollerRef.current.scrollBy({
                    left: scrollAmount,
                    behavior: "smooth",
                  });
                }
              }}
              aria-label="Next top rated movie"
            >
              <ArrowRight size={18} />
            </button>
          </div>
        </div>

        <div className="np-scroller" ref={topRatedScrollerRef}>
          {topRated.slice(0, 12).map((m, idx) => (
            <Link
              key={m.id}
              to={`/movie/${m.id}`}
              className="np-card"
              data-index={idx}
            >
              <div className="np-thumb large">
                {m.poster_path ? (
                  <img
                    src={getImageUrl(m.poster_path, "w500")}
                    alt={m.title}
                    loading="lazy"
                  />
                ) : (
                  <div className="np-placeholder">No Image</div>
                )}
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Upcoming */}
      <section className="upcoming-section">
        <div className="np-header">
          <h2 className="np-title">Upcoming</h2>
          <div className="np-controls">
            <button
              className="np-btn"
              onClick={() => {
                if (upcomingScrollerRef.current) {
                  upcomingScrollerRef.current.scrollBy({
                    left: -scrollAmount,
                    behavior: "smooth",
                  });
                }
              }}
              aria-label="Previous upcoming movie"
            >
              <ArrowLeft size={18} />
            </button>
            <button
              className="np-btn"
              onClick={() => {
                if (upcomingScrollerRef.current) {
                  upcomingScrollerRef.current.scrollBy({
                    left: scrollAmount,
                    behavior: "smooth",
                  });
                }
              }}
              aria-label="Next upcoming movie"
            >
              <ArrowRight size={18} />
            </button>
          </div>
        </div>

        <div className="np-scroller" ref={upcomingScrollerRef}>
          {upcoming.map((m, idx) => (
            <Link
              key={m.id}
              to={`/movie/${m.id}`}
              className="np-card"
              data-index={idx}
            >
              <div className="np-thumb large">
                {m.poster_path ? (
                  <img
                    src={getImageUrl(m.poster_path, "w500")}
                    alt={m.title}
                    loading="lazy"
                  />
                ) : (
                  <div className="np-placeholder">No Image</div>
                )}
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
};

export default HomePage;
