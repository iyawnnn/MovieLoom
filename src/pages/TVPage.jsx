import { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { getImageUrl, getTVDetails } from "../utils/api";
import "./HomePage.css";

const TVPage = () => {
  const [featured, setFeatured] = useState(null);
  const [airingToday, setAiringToday] = useState([]);
  const [onTheAir, setOnTheAir] = useState([]);
  const [popular, setPopular] = useState([]);
  const [topRated, setTopRated] = useState([]);
  const [loading, setLoading] = useState(true);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [fade, setFade] = useState(false);
  const [details, setDetails] = useState(null);

  const API_KEY = import.meta.env.VITE_TMDB_API_KEY;

  const airingScrollerRef = useRef(null);
  const onTheAirScrollerRef = useRef(null);
  const popularScrollerRef = useRef(null);
  const topRatedScrollerRef = useRef(null);

  const scrollAmount = 220 + 18;

  useEffect(() => {
    document.title = "TV Shows | MovieLoom";
  }, []);

  useEffect(() => {
    const fetchTV = async () => {
      try {
        const [airingTodayRes, onTheAirRes, popularRes, topRatedRes] =
          await Promise.all([
            fetch(
              `https://api.themoviedb.org/3/tv/airing_today?api_key=${API_KEY}&language=en-US&page=1`
            ).then((r) => r.json()),
            fetch(
              `https://api.themoviedb.org/3/tv/on_the_air?api_key=${API_KEY}&language=en-US&page=1`
            ).then((r) => r.json()),
            fetch(
              `https://api.themoviedb.org/3/tv/popular?api_key=${API_KEY}&language=en-US&page=1`
            ).then((r) => r.json()),
            fetch(
              `https://api.themoviedb.org/3/tv/top_rated?api_key=${API_KEY}&language=en-US&page=1`
            ).then((r) => r.json()),
          ]);

        setAiringToday(airingTodayRes.results || []);
        setOnTheAir(onTheAirRes.results || []);
        setPopular((popularRes.results || []).slice(0, 15));
        setTopRated(topRatedRes.results || []);
        setFeatured(popularRes.results?.[0] || null);
      } catch (err) {
        console.error("Error fetching TV shows", err);
      } finally {
        setLoading(false);
      }
    };

    fetchTV();
  }, [API_KEY]);

  useEffect(() => {
    if (!popular.length) return;

    const interval = setInterval(() => {
      setFade(true);
      setTimeout(() => {
        setCurrentIndex((prev) => (prev === popular.length - 1 ? 0 : prev + 1));
        setFade(false);
      }, 600);
    }, 7000);

    return () => clearInterval(interval);
  }, [popular]);

  useEffect(() => {
    if (popular.length) {
      setFeatured(popular[currentIndex]);
    }
  }, [currentIndex, popular]);

  useEffect(() => {
    if (!featured) return;
    const run = async () => {
      try {
        const d = await getTVDetails(featured.id);
        setDetails(d);
      } catch (err) {
        console.error("Could not load TV details:", err);
        setDetails(null);
      }
    };
    run();
  }, [featured]);

  const prevSlide = () => {
    if (!popular.length) return;
    setCurrentIndex((prev) => (prev === 0 ? popular.length - 1 : prev - 1));
  };

  const nextSlide = () => {
    if (!popular.length) return;
    setCurrentIndex((prev) => (prev === popular.length - 1 ? 0 : prev + 1));
  };

  const scrollPrev = (ref) => {
    if (!ref?.current) return;
    ref.current.scrollBy({ left: -scrollAmount, behavior: "smooth" });
  };

  const scrollNext = (ref) => {
    if (!ref?.current) return;
    ref.current.scrollBy({ left: scrollAmount, behavior: "smooth" });
  };

  if (loading) {
    return (
      <div className="page homepage">
        <div className="loading-center">Loading TV shows…</div>
      </div>
    );
  }

  if (!featured) return null;

  const cast = details?.credits?.cast?.slice(0, 4) || [];
  const extraCastCount =
    (details?.credits?.cast?.length || 0) - (cast.length > 0 ? cast.length : 0);

  return (
    <div className="page homepage">
      {/* HERO */}
      <div className="hero">
        <div
          className={`hero-bg ${fade ? "fade" : ""}`}
          style={{
            backgroundImage: featured.backdrop_path
              ? `url(${getImageUrl(featured.backdrop_path, "original")})`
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
              <span className="total">{popular.length}</span>
            </div>
          </aside>

          <main className="hero-center" aria-live="polite">
            <h1 className="hero-title">{featured.name}</h1>
            <p className="hero-overview">
              {(featured.overview || "").length > 240
                ? (featured.overview || "").slice(0, 240).trim() + "..."
                : featured.overview}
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
              Cast ({details?.credits?.cast?.length || 0})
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
            <Link to={`/tv/${featured.id}`} className="action-btn details">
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
              Premieres
            </a>
          </div>
        </div>
      </div>

      {/* AIRING TODAY */}
      <section className="nowplaying-section" id="nowplaying">
        <div className="np-header">
          <h2 className="np-title">Airing Today</h2>
          <div className="np-controls">
            <button
              className="np-btn"
              onClick={() => scrollPrev(airingScrollerRef)}
              aria-label="Previous"
            >
              <ArrowLeft size={18} />
            </button>
            <button
              className="np-btn"
              onClick={() => scrollNext(airingScrollerRef)}
              aria-label="Next"
            >
              <ArrowRight size={18} />
            </button>
          </div>
        </div>
        <div className="np-scroller" ref={airingScrollerRef}>
          {airingToday.map((show, index) => (
            <Link
              key={`${show.id}-${index}`}
              to={`/tv/${show.id}`}
              className="np-card"
            >
              <div className="np-thumb large">
                {show.poster_path ? (
                  <img
                    src={getImageUrl(show.poster_path, "w500")}
                    alt={show.name}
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

      {/* ON THE AIR */}
      <section className="popular-section">
        <div className="np-header">
          <h2 className="np-title">On The Air</h2>
          <div className="np-controls">
            <button
              className="np-btn"
              onClick={() => scrollPrev(onTheAirScrollerRef)}
              aria-label="Previous"
            >
              <ArrowLeft size={18} />
            </button>
            <button
              className="np-btn"
              onClick={() => scrollNext(onTheAirScrollerRef)}
              aria-label="Next"
            >
              <ArrowRight size={18} />
            </button>
          </div>
        </div>
        <div className="np-scroller" ref={onTheAirScrollerRef}>
          {onTheAir.map((show, index) => (
            <Link
              key={`${show.id}-${index}`}
              to={`/tv/${show.id}`}
              className="np-card"
            >
              <div className="np-thumb large">
                {show.poster_path ? (
                  <img
                    src={getImageUrl(show.poster_path, "w500")}
                    alt={show.name}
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

      {/* POPULAR */}
      <section className="toprated-section">
        <div className="np-header">
          <h2 className="np-title">Popular TV</h2>
          <div className="np-controls">
            <button
              className="np-btn"
              onClick={() => scrollPrev(popularScrollerRef)}
              aria-label="Previous"
            >
              <ArrowLeft size={18} />
            </button>
            <button
              className="np-btn"
              onClick={() => scrollNext(popularScrollerRef)}
              aria-label="Next"
            >
              <ArrowRight size={18} />
            </button>
          </div>
        </div>
        <div className="np-scroller" ref={popularScrollerRef}>
          {popular.map((show, index) => (
            <Link
              key={`${show.id}-${index}`}
              to={`/tv/${show.id}`}
              className="np-card"
            >
              <div className="np-thumb large">
                {show.poster_path ? (
                  <img
                    src={getImageUrl(show.poster_path, "w500")}
                    alt={show.name}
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

      {/* TOP RATED */}
      <section className="upcoming-section">
        <div className="np-header">
          <h2 className="np-title">Top Rated TV</h2>
          <div className="np-controls">
            <button
              className="np-btn"
              onClick={() => scrollPrev(topRatedScrollerRef)}
              aria-label="Previous"
            >
              <ArrowLeft size={18} />
            </button>
            <button
              className="np-btn"
              onClick={() => scrollNext(topRatedScrollerRef)}
              aria-label="Next"
            >
              <ArrowRight size={18} />
            </button>
          </div>
        </div>
        <div className="np-scroller" ref={topRatedScrollerRef}>
          {topRated.map((show, index) => (
            <Link
              key={`${show.id}-${index}`}
              to={`/tv/${show.id}`}
              className="np-card"
            >
              <div className="np-thumb large">
                {show.poster_path ? (
                  <img
                    src={getImageUrl(show.poster_path, "w500")}
                    alt={show.name}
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

export default TVPage;
