// src/pages/TVDetailsPage.jsx
import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Star,
  Calendar,
  User,
  Play,
  Image as ImageIcon,
} from "lucide-react";
import { getTVDetails, getImageUrl, getYouTubeUrl } from "../utils/api";
import "./MovieDetailsPage.css"; // reuse same styles

const TVDetailsPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [tv, setTV] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedImage, setSelectedImage] = useState(null);

  useEffect(() => {
    const fetchTVDetails = async () => {
      try {
        setLoading(true);
        const data = await getTVDetails(id);
        setTV(data);
      } catch (err) {
        setError("Failed to load TV show details");
        console.error("Error fetching TV details:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchTVDetails();
  }, [id]);

  if (loading) {
    return (
      <div className="page loading-screen">
        <div className="loader-box">
          <div className="loader" />
          <p className="muted">Loading TV show details...</p>
        </div>
      </div>
    );
  }

  if (error || !tv) {
    return (
      <div className="page loading-screen">
        <div className="loader-box">
          <h2 className="error-title">Error</h2>
          <p className="muted">{error || "TV show not found"}</p>
          <button className="btn back-btn" onClick={() => navigate("/")}>
            <ArrowLeft className="icon" />
            Back
          </button>
        </div>
      </div>
    );
  }

  // robust trailer pick
  const trailer = tv.videos?.results?.find(
    (v) =>
      String(v.site).toLowerCase() === "youtube" &&
      (String(v.type).toLowerCase() === "trailer" ||
        String(v.type).toLowerCase() === "teaser")
  );

  const topCast = tv.credits?.cast?.slice(0, 5) || [];
  const backdrops = tv.images?.backdrops?.slice(0, 8) || [];

  return (
    <div className="page">
      <div className="header">
        <button className="btn back-btn" onClick={() => navigate("/")}>
          <ArrowLeft className="icon" />
          Back to Search
        </button>
      </div>

      {/* Hero */}
      <div className="hero">
        {tv.backdrop_path && (
          <>
            <img
              className="hero-backdrop"
              src={getImageUrl(tv.backdrop_path, "original")}
              alt={tv.name}
            />
            <div className="hero-gradient" />
          </>
        )}

        <div className="container">
          <div className="hero-row">
            {/* Poster */}
            <div className="poster-area">
              {tv.poster_path ? (
                <img
                  src={getImageUrl(tv.poster_path, "w500")}
                  alt={tv.name}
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
              <h1 className="title">{tv.name}</h1>

              <div className="meta-row">
                {tv.first_air_date && (
                  <div className="meta-item">
                    <Calendar className="icon" />
                    <span>{new Date(tv.first_air_date).getFullYear()}</span>
                  </div>
                )}
                {tv.vote_average !== undefined && (
                  <div className="meta-item">
                    <Star className="icon star" />
                    <span>{tv.vote_average.toFixed(1)}</span>
                  </div>
                )}
                <div className="meta-item">
                  <span>{tv.number_of_seasons} Season(s)</span>
                </div>
              </div>

              <p className="overview">{tv.overview}</p>

              {/* Creators */}
              {tv.created_by?.length > 0 && (
                <div className="crew">
                  <h4>Creator(s)</h4>
                  <div className="crew-list">
                    {tv.created_by.map((c) => (
                      <div className="badge" key={c.id}>
                        <User className="icon" />
                        <span>{c.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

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

export default TVDetailsPage;
