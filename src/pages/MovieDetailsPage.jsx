import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Star,
  Clock,
  Calendar,
  User,
  Play,
  Image as ImageIcon,
} from "lucide-react";
import { Card, CardContent, Button, Badge } from "../components/ui";
import { getMovieDetails, getImageUrl, getYouTubeUrl } from "../utils/api";
import "./MovieDetailsPage.css";

const MovieDetailsPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [movie, setMovie] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedImage, setSelectedImage] = useState(null);

  useEffect(() => {
    const fetchMovieDetails = async () => {
      try {
        setLoading(true);
        const data = await getMovieDetails(id);
        setMovie(data);
      } catch (err) {
        setError("Failed to load movie details");
        console.error("Error fetching movie details:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchMovieDetails();
  }, [id]);

  if (loading) {
    return (
      <div className="page loading-screen">
        <div className="loader-box">
          <div className="loader" />
          <p className="muted">Loading movie details...</p>
        </div>
      </div>
    );
  }

  if (error || !movie) {
    return (
      <div className="page loading-screen">
        <div className="loader-box">
          <h2 className="error-title">Error</h2>
          <p className="muted">{error || "Movie not found"}</p>
          <button className="btn back-btn" onClick={() => navigate("/")}>
            <ArrowLeft className="icon" />
            Back to Search
          </button>
        </div>
      </div>
    );
  }

  // robust trailer pick: prefer Trailer, then Teaser, then any YouTube
  const findYouTube = (pred) =>
    movie.videos?.results?.find(
      (v) => String(v.site || "").toLowerCase() === "youtube" && pred(v)
    );

  const trailer =
    findYouTube((v) => String(v.type || "").toLowerCase() === "trailer") ||
    findYouTube((v) => String(v.type || "").toLowerCase() === "teaser") ||
    findYouTube(() =>
      /trailer|teaser/i.test(String((movie?.name || "") + " " + (movie?.type || "")))
    ) ||
    movie.videos?.results?.find((v) => String(v.site || "").toLowerCase() === "youtube") ||
    null;

  const directors =
    movie.credits?.crew?.filter((person) => person.job === "Director") || [];
  const writers =
    movie.credits?.crew?.filter(
      (person) =>
        person.job === "Writer" ||
        person.job === "Screenplay" ||
        person.job === "Story"
    ) || [];

  const topCast = movie.credits?.cast?.slice(0, 5) || [];
  const backdrops = movie.images?.backdrops?.slice(0, 8) || [];
  const posters = movie.images?.posters?.slice(0, 4) || [];

  const formatRuntime = (minutes) => {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${hours}h ${mins}m`;
  };

  return (
    <div className="page">
      {/* Header */}
      <div className="header">
        <button className="btn back-btn" onClick={() => navigate("/")}>
          <ArrowLeft className="icon" />
          Back to Search
        </button>
      </div>

      {/* Hero */}
      <div className="hero">
        {movie.backdrop_path && (
          <>
            <img
              className="hero-backdrop"
              src={getImageUrl(movie.backdrop_path, "original")}
              alt={movie.title}
            />
            <div className="hero-gradient" />
          </>
        )}

        <div className="container">
          <div className="hero-row">
            {/* Poster */}
            <div className="poster-area">
              {movie.poster_path ? (
                <img
                  src={getImageUrl(movie.poster_path, "w500")}
                  alt={movie.title}
                  className="poster-img"
                />
              ) : (
                <div className="poster-placeholder">
                  <ImageIcon className="large-icon" />
                </div>
              )}
            </div>

            {/* Info */}
            <div className="info-area">
              <h1 className="title">{movie.title}</h1>

              <div className="meta-row">
                {movie.release_date && (
                  <div className="meta-item">
                    <Calendar className="icon" />
                    <span>{new Date(movie.release_date).getFullYear()}</span>
                  </div>
                )}

                {movie.runtime && (
                  <div className="meta-item">
                    <Clock className="icon" />
                    <span>{formatRuntime(movie.runtime)}</span>
                  </div>
                )}

                {movie.vote_average !== undefined && (
                  <div className="meta-item">
                    <Star className="icon star" />
                    <span>{movie.vote_average.toFixed(1)}</span>
                  </div>
                )}
              </div>

              <p className="overview">{movie.overview}</p>

              {/* Directors */}
              {directors.length > 0 && (
                <div className="crew">
                  <h4>Director(s)</h4>
                  <div className="crew-list">
                    {directors.map((d) => (
                      <div className="badge" key={d.id}>
                        <User className="icon" />
                        <span>{d.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Writers */}
              {writers.length > 0 && (
                <div className="crew">
                  <h4>Writer(s)</h4>
                  <div className="crew-list">
                    {writers.map((w) => (
                      <div className="badge" key={w.id}>
                        <User className="icon" />
                        <span>{w.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Trailer */}
              {trailer && (
                <div className="trailer-area">
                  <button
                    className="btn trailer-btn"
                    onClick={() => window.open(getYouTubeUrl(trailer.key), "_blank")}
                  >
                    <Play className="icon" />
                    Watch Trailer
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Top Cast */}
      <div className="container section">
        <h2 className="section-title">Top Cast</h2>
        <div className="cast-grid">
          {topCast.map((actor) => (
            <div className="cast-card" key={actor.id}>
              {actor.profile_path ? (
                <img
                  src={getImageUrl(actor.profile_path, "w300")}
                  alt={actor.name}
                  className="cast-img"
                />
              ) : (
                <div className="cast-placeholder">
                  <ImageIcon className="large-icon" />
                </div>
              )}
              <div className="cast-info">
                <div className="cast-name">{actor.name}</div>
                <div className="cast-role">{actor.character}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Gallery */}
      <div className="container section">
        <h2 className="section-title">Photos</h2>
        <div className="gallery-grid">
          {backdrops.map((image, idx) => (
            <div
              key={idx}
              className="gallery-item"
              onClick={() => setSelectedImage(getImageUrl(image.file_path, "original"))}
            >
              <img
                className="gallery-img"
                src={getImageUrl(image.file_path, "w500")}
                alt={`Backdrop ${idx}`}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Fullscreen */}
      {selectedImage && (
        <div className="fullscreen" onClick={() => setSelectedImage(null)}>
          <img className="fullscreen-img" src={selectedImage} alt="Selected" />
        </div>
      )}
    </div>
  );
};

export default MovieDetailsPage;
