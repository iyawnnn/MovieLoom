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
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(null);

  useEffect(() => {
    const shouldLock = photoModalOpen || videoModalOpen;
    document.body.style.overflow = shouldLock ? "hidden" : "auto";

    return () => {
      document.body.style.overflow = "auto";
    };
  }, [photoModalOpen, videoModalOpen]);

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

  useEffect(() => {
    if (movie?.title) {
      document.title = `${movie.title} | MovieLoom`;
    } else {
      document.title = "MovieLoom";
    }
  }, [movie]);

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

  // prefer Trailer, then Teaser, then any YouTube, then fallback
  const findYouTube = (pred) =>
    movie.videos?.results?.find(
      (v) => String(v.site || "").toLowerCase() === "youtube" && pred(v)
    );

  // default fallback video
  const FALLBACK_VIDEO = {
    key: "otHnRgZUs2I", // YouTube ID
    name: "No Trailer Available",
  };

  const trailer =
    findYouTube((v) => String(v.type || "").toLowerCase() === "trailer") || // prefer Trailer
    findYouTube((v) => String(v.type || "").toLowerCase() === "teaser") || // then Teaser
    findYouTube(() =>
      /trailer|teaser/i.test(
        String((movie?.name || "") + " " + (movie?.type || ""))
      )
    ) || // fallback by name/type match
    movie.videos?.results?.find(
      (v) => String(v.site || "").toLowerCase() === "youtube"
    ) ||
    FALLBACK_VIDEO;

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
  const videos = movie.videos?.results || [];

  const formatRuntime = (minutes) => {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${hours}h ${mins}m`;
  };

  return (
    <div className="movie-details-page">
      {/* Hero */}
      <div className="details-hero">
        <div className="container-movie-details">
          {/* Title + Meta */}
          <div className="header-row">
            <h1 className="movie-title">{movie.title}</h1>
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
          </div>

          {/* Poster + Trailer + Media */}
          <div className="poster-row">
            <div className="poster-trailer-container">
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

              {/* Trailer */}
              <div className="trailer-area">
                {trailer && (
                  <div className="trailer-embed">
                    <iframe
                      src={`https://www.youtube.com/embed/${trailer.key}`}
                      title={trailer.name}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Media buttons - Desktop: vertical on right, Mobile: horizontal below */}
            <div className="media-row-vertical">
              {/* Photos Media Box */}
              <div
                className="media-box"
                onClick={() => backdrops.length > 0 && setPhotoModalOpen(true)}
              >
                <ImageIcon className="media-icon" />
                <p className="media-count">
                  {backdrops.length > 0
                    ? `${backdrops.length} PHOTOS`
                    : "No Photos"}
                </p>
              </div>

              {/* Videos Media Box */}
              <div
                className="media-box"
                onClick={() => videos.length > 0 && setVideoModalOpen(true)}
              >
                <Play className="media-icon" />
                <p className="media-count">
                  {videos.length > 0 ? `${videos.length} VIDEOS` : "No Videos"}
                </p>
              </div>
            </div>
          </div>

          <div className="info-content">
            <div className="main-details">
              {/* Overview */}
              <div className="overview-block">
                {movie.overview ? (
                  <p className="overview">{movie.overview}</p>
                ) : (
                  <p className="muted">No overview available.</p>
                )}
              </div>

              {/* Directors */}
              <div className="crew-section">
                <h3>Directed by</h3>
                {directors.length > 0 ? (
                  <div className="crew-list">
                    {directors.map((director) => (
                      <span key={director.id} className="crew-name">
                        {director.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="muted">No director information available.</p>
                )}
              </div>

              {/* Writers */}
              <div className="crew-section">
                <h3>Written by</h3>
                {writers.length > 0 ? (
                  <div className="crew-list">
                    {writers.map((writer) => (
                      <span key={writer.id} className="crew-name">
                        {writer.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="muted">No writer information available.</p>
                )}
              </div>

              {/* Top Cast */}
              <div className="crew-section">
                <h3>Top Cast</h3>
                {topCast.length > 0 ? (
                  <div className="cast-inline">
                    {topCast.slice(0, 4).map((actor) => (
                      <div key={actor.id} className="cast-mini">
                        {actor.profile_path ? (
                          <img
                            src={getImageUrl(actor.profile_path, "w185")}
                            alt={actor.name}
                            className="cast-avatar"
                            onError={(e) =>
                              (e.currentTarget.src = "/placeholder-avatar.svg")
                            }
                          />
                        ) : (
                          <img
                            src="/placeholder-avatar.svg"
                            alt="No profile"
                            className="cast-avatar"
                          />
                        )}
                        <div className="cast-info">
                          <span className="cast-name">{actor.name}</span>
                          <span className="cast-role">{actor.character}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted">No cast information available.</p>
                )}
              </div>
            </div>

            {/* Media Sidebar */}
            <aside className="media-sidebar">
              {/* Photos Preview */}
              <div className="sidebar-section">
                <h3 className="sidebar-title">PHOTOS</h3>
                {backdrops.length > 0 ? (
                  <>
                    <div className="media-preview-grid">
                      {backdrops.slice(0, 4).map((image, idx) => (
                        <div
                          key={idx}
                          className="media-preview"
                          onClick={() =>
                            setSelectedImage(
                              getImageUrl(image.file_path, "original")
                            )
                          }
                        >
                          <img
                            src={getImageUrl(image.file_path, "w300")}
                            alt={`Backdrop ${idx}`}
                          />
                        </div>
                      ))}
                    </div>

                    <div
                      className="view-all-link"
                      onClick={() => setPhotoModalOpen(true)}
                    >
                      View all {backdrops.length} photos
                    </div>
                  </>
                ) : (
                  <p className="muted">No photos available.</p>
                )}
              </div>

              {/* Videos Preview */}
              <div className="sidebar-section">
                <h3 className="sidebar-title">VIDEOS</h3>
                {videos.length > 0 ? (
                  <>
                    <div className="media-preview-grid">
                      {videos.slice(0, 4).map((video) => (
                        <div
                          key={video.id}
                          className="media-preview"
                          onClick={() => setSelectedVideo(video)}
                        >
                          <img
                            src={`https://img.youtube.com/vi/${video.key}/mqdefault.jpg`}
                            alt={video.name}
                          />
                          <div className="video-overlay">
                            <Play className="play-icon" />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div
                      className="view-all-link"
                      onClick={() => setVideoModalOpen(true)}
                    >
                      View all {videos.length} videos
                    </div>
                  </>
                ) : (
                  <p className="muted">No videos available.</p>
                )}
              </div>
            </aside>
          </div>
        </div>
      </div>

      {/* Photos Modal */}
      {photoModalOpen && (
        <div className="modal" onClick={() => setPhotoModalOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            {/* Close Button */}
            <button
              className="modal-close-btn"
              onClick={() => setPhotoModalOpen(false)}
            >
              &times;
            </button>

            <div className="gallery-grid">
              {backdrops.map((image, idx) => (
                <div
                  key={idx}
                  className="gallery-item"
                  onClick={() => {
                    setSelectedIndex(idx);
                    setPhotoModalOpen(false);
                  }}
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
        </div>
      )}

      {/* Videos Modal */}
      {videoModalOpen && (
        <div className="modal" onClick={() => setVideoModalOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            {/* Close Button */}
            <button
              className="modal-close-btn"
              onClick={() => setVideoModalOpen(false)}
            >
              &times;
            </button>

            <div className="gallery-grid">
              {videos.map((video) => (
                <div
                  key={video.id}
                  className="gallery-item"
                  onClick={() => {
                    setSelectedVideo(video);
                    setVideoModalOpen(false);
                  }}
                >
                  <img
                    className="gallery-img"
                    src={`https://img.youtube.com/vi/${video.key}/hqdefault.jpg`}
                    alt={video.name}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Photo Viewer */}
      {selectedIndex !== null && (
        <div className="fullscreen" onClick={() => setSelectedIndex(null)}>
          <button
            className="photo-nav-btn prev"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedIndex((prev) =>
                prev > 0 ? prev - 1 : backdrops.length - 1
              );
            }}
          >
            &#10094;
          </button>

          <img
            className="fullscreen-img"
            src={getImageUrl(backdrops[selectedIndex].file_path, "original")}
            alt={`Backdrop ${selectedIndex}`}
            onClick={(e) => e.stopPropagation()}
          />

          <button
            className="photo-nav-btn next"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedIndex((prev) =>
                prev < backdrops.length - 1 ? prev + 1 : 0
              );
            }}
          >
            &#10095;
          </button>
        </div>
      )}

      {/* Fullscreen Video */}
      {selectedVideo && (
        <div className="fullscreen" onClick={() => setSelectedVideo(null)}>
          <div
            className="fullscreen-video"
            onClick={(e) => e.stopPropagation()}
          >
            <iframe
              src={`https://www.youtube.com/embed/${selectedVideo.key}?autoplay=1`}
              title={selectedVideo.name}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default MovieDetailsPage;
