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
      <div className="loading-screen">
        <div className="loading-container">
          <div className="spinner"></div>
          <p>Loading movie details...</p>
        </div>
      </div>
    );
  }

  if (error || !movie) {
    return (
      <div className="loading-screen">
        <div className="error-container">
          <h2>Error</h2>
          <p>{error || "Movie not found"}</p>
          <Button className="button" onClick={() => navigate("/")}>
            <ArrowLeft className="icon-small" />
            Back to Search
          </Button>
        </div>
      </div>
    );
  }

  const trailer = movie.videos?.results?.find(
    (video) => video.type === "Trailer" && video.site === "YouTube"
  );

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

  const formatRuntime = (minutes) => {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${hours}h ${mins}m`;
  };

  return (
    <div className="page">
      {/* Header */}
      <div className="header">
        <Button className="button" onClick={() => navigate("/")}>
          <ArrowLeft className="icon-small" />
          Back to Search
        </Button>
      </div>

      {/* Hero */}
      <div className="hero">
        {movie.backdrop_path && (
          <>
            <img
              src={getImageUrl(movie.backdrop_path, "original")}
              alt={movie.title}
              className="hero-img"
            />
            <div className="hero-overlay"></div>
          </>
        )}

        <div className="container hero-content">
          <div className="hero-flex">
            {/* Poster */}
            <div className="poster-container">
              {movie.poster_path ? (
                <img
                  src={getImageUrl(movie.poster_path, "w500")}
                  alt={movie.title}
                  className="poster"
                />
              ) : (
                <div className="poster-placeholder">
                  <ImageIcon className="icon-large" />
                </div>
              )}
            </div>

            {/* Info */}
            <div className="movie-info">
              <h1 className="title">{movie.title}</h1>

              <div className="movie-meta">
                {movie.release_date && (
                  <div className="meta-item">
                    <Calendar className="icon-small" />
                    {new Date(movie.release_date).getFullYear()}
                  </div>
                )}
                {movie.runtime && (
                  <div className="meta-item">
                    <Clock className="icon-small" />
                    {formatRuntime(movie.runtime)}
                  </div>
                )}
                {movie.vote_average && (
                  <div className="meta-item">
                    <Star className="icon-small yellow" />
                    {movie.vote_average.toFixed(1)}
                  </div>
                )}
              </div>

              <p className="overview">{movie.overview}</p>

              {/* Directors */}
              {directors.length > 0 && (
                <div className="crew-section">
                  <h3>Director(s)</h3>
                  <div className="crew-list">
                    {directors.map((d) => (
                      <Badge className="badge" key={d.id}>
                        <User className="icon-small" />
                        {d.name}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {/* Writers */}
              {writers.length > 0 && (
                <div className="crew-section">
                  <h3>Writer(s)</h3>
                  <div className="crew-list">
                    {writers.map((w) => (
                      <Badge className="badge" key={w.id}>
                        <User className="icon-small" />
                        {w.name}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {/* Trailer */}
              {trailer && (
                <div className="trailer">
                  <Button
                    className="button red"
                    onClick={() =>
                      window.open(getYouTubeUrl(trailer.key), "_blank")
                    }
                  >
                    <Play className="icon-small" />
                    Watch Trailer
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Top Cast */}
      <div className="container section">
        <h2>Top Cast</h2>
        <div className="grid grid-cast">
          {topCast.map((actor) => (
            <Card className="card" key={actor.id}>
              {actor.profile_path ? (
                <img
                  src={getImageUrl(actor.profile_path, "w300")}
                  alt={actor.name}
                  className="card-img"
                />
              ) : (
                <div className="card-placeholder">
                  <ImageIcon className="icon-large" />
                </div>
              )}
              <CardContent className="card-content">
                <p className="cast-name">{actor.name}</p>
                <p className="cast-role">{actor.character}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      {/* Backdrops */}
      {backdrops.length > 0 && (
        <div className="container section">
          <h2>Photos</h2>
          <div className="grid grid-backdrops">
            {backdrops.map((image, idx) => (
              <div
                key={idx}
                className="backdrop-item"
                onClick={() =>
                  setSelectedImage(getImageUrl(image.file_path, "original"))
                }
              >
                <img
                  src={getImageUrl(image.file_path, "w500")}
                  alt={`Backdrop ${idx}`}
                  className="backdrop-img"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Fullscreen Image */}
      {selectedImage && (
        <div
          className="fullscreen-image"
          onClick={() => setSelectedImage(null)}
        >
          <img src={selectedImage} alt="Selected backdrop" />
        </div>
      )}
    </div>
  );
};

export default MovieDetailsPage;
