// src/pages/TVDetailsPage.jsx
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
import { getTVDetails, getImageUrl, getYouTubeUrl } from "../utils/api";
import "./MovieDetailsPage.css"; // reuse the same styles

export default function TVDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [tv, setTV] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedImage, setSelectedImage] = useState(null);
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(null);

  useEffect(() => {
    const fetchTV = async () => {
      try {
        setLoading(true);
        const data = await getTVDetails(id);
        setTV(data);
      } catch (err) {
        setError("Failed to load TV show details");
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchTV();
  }, [id]);

  useEffect(() => {
    if (tv?.name) {
      document.title = `${tv.name} | MovieLoom`; // custom page title
    } else {
      document.title = "MovieLoom"; // fallback title
    }
  }, [tv]);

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
            Back to Search
          </button>
        </div>
      </div>
    );
  }

  // robust trailer pick
  const findYouTube = (pred) =>
    tv.videos?.results?.find(
      (v) => String(v.site || "").toLowerCase() === "youtube" && pred(v)
    );

  const trailer =
    findYouTube((v) => String(v.type || "").toLowerCase() === "trailer") ||
    findYouTube((v) => String(v.type || "").toLowerCase() === "teaser") ||
    findYouTube(() =>
      /trailer|teaser/i.test(String(tv?.name || "") + " " + (tv?.type || ""))
    ) ||
    tv.videos?.results?.find(
      (v) => String(v.site || "").toLowerCase() === "youtube"
    ) ||
    null;

  const topCast = tv.credits?.cast?.slice(0, 5) || [];
  const backdrops = tv.images?.backdrops?.slice(0, 8) || [];
  const videos = tv.videos?.results || [];

  const formatSeasons = (num) => `${num} Season${num > 1 ? "s" : ""}`;

  return (
    <div className="movie-details-page">
      {/* Hero */}
      <div className="details-hero">
        <div className="container">
          {/* Title + Meta */}
          <div className="header-row">
            <h1 className="title">{tv.name}</h1>
            <div className="meta-row">
              {tv.first_air_date && (
                <div className="meta-item">
                  <Calendar className="icon" />
                  <span>{new Date(tv.first_air_date).getFullYear()}</span>
                </div>
              )}
              {tv.number_of_episodes && (
                <div className="meta-item">
                  <Clock className="icon" />
                  <span>{formatSeasons(tv.number_of_seasons)}</span>
                </div>
              )}
              {tv.vote_average !== undefined && (
                <div className="meta-item">
                  <Star className="icon star" />
                  <span>{tv.vote_average.toFixed(1)}</span>
                </div>
              )}
            </div>
          </div>

          {/* Poster + Actions */}
          <div className="poster-row">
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

            {/* Trailer + Media */}
            <div className="trailer-media-area">
              {/* Trailer */}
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

              {/* Media buttons */}
              <div className="media-row-vertical">
                {backdrops.length > 0 && (
                  <div
                    className="media-box"
                    onClick={() => setPhotoModalOpen(true)} // only open grid modal
                  >
                    <ImageIcon className="media-icon" />
                    <p className="media-count">{backdrops.length} PHOTOS</p>
                  </div>
                )}
                {videos.length > 0 && (
                  <div
                    className="media-box"
                    onClick={() => setVideoModalOpen(true)} // only open grid modal
                  >
                    <Play className="media-icon" />
                    <p className="media-count">{videos.length} VIDEOS</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Photos Modal */}
          {photoModalOpen && (
            <div className="modal" onClick={() => setPhotoModalOpen(false)}>
              <div
                className="modal-content"
                onClick={(e) => e.stopPropagation()}
              >
                <h2>PHOTOS</h2>
                <div className="gallery-grid">
                  {backdrops.map((image, idx) => (
                    <div
                      key={idx}
                      className="gallery-item"
                      onClick={() => {
                        setSelectedIndex(idx); // open fullscreen viewer
                        setPhotoModalOpen(false); // close grid modal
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
              <div
                className="modal-content"
                onClick={(e) => e.stopPropagation()}
              >
                <h2>VIDEOS</h2>
                <div className="gallery-grid">
                  {videos.map((video) => (
                    <div
                      key={video.id}
                      className="gallery-item"
                      onClick={() => {
                        setSelectedVideo(video); // open fullscreen video
                        setVideoModalOpen(false); // close grid modal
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

          <div className="info-content">
            <div className="main-details">
              {/* Overview */}
              {tv.overview && <p className="overview">{tv.overview}</p>}

              {/* Creators */}
              {tv.created_by?.length > 0 && (
                <div className="crew-section">
                  <h3>Created by</h3>
                  <div className="crew-list">
                    {tv.created_by.map((c) => (
                      <span key={c.id} className="crew-name">
                        {c.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Top Cast */}
              {topCast.length > 0 && (
                <div className="crew-section">
                  <h3>Top Cast</h3>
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
                </div>
              )}
            </div>

            {/* Media Sidebar */}
            <aside className="media-sidebar">
              {/* Photos Preview */}
              {backdrops.length > 0 && (
                <div className="sidebar-section">
                  <h3 className="sidebar-title">PHOTOS</h3>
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
                  {backdrops.length > 4 && (
                    <div
                      className="view-all-link"
                      onClick={() => setPhotoModalOpen(true)}
                    >
                      View all {backdrops.length} photos
                    </div>
                  )}
                </div>
              )}

              {/* Videos Preview */}
              {videos.length > 1 && (
                <div className="sidebar-section">
                  <h3 className="sidebar-title">VIDEOS</h3>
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
                  {videos.length > 4 && (
                    <div
                      className="view-all-link"
                      onClick={() => setVideoModalOpen(true)}
                    >
                      View all {videos.length} videos
                    </div>
                  )}
                </div>
              )}
            </aside>
          </div>
        </div>
      </div>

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
}
