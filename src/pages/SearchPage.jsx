import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, Star, Film } from "lucide-react";
import { searchMovies, getImageUrl } from "../utils/api";
import "./SearchPage.css";

const SearchPage = () => {
  const [query, setQuery] = useState("");
  const [movies, setMovies] = useState([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const navigate = useNavigate();

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setHasSearched(true);

    try {
      const data = await searchMovies(query);
      setMovies(data.results || []);
    } catch (error) {
      console.error("Error searching movies:", error);
      setMovies([]);
    } finally {
      setLoading(false);
    }
  };

  const handleMovieClick = (movieId) => {
    navigate(`/movie/${movieId}`);
  };

  return (
    <div className="page">
      <div className="container">
        {/* Header */}
        <div className="header">
          <div className="logo-container">
            <Film className="icon-large blue" />
            <h1 className="title">Movie Loom</h1>
          </div>
          <p className="subtitle">
            Discover amazing movies, explore detailed information, and watch
            trailers
          </p>
        </div>

        {/* Search Form */}
        <form onSubmit={handleSearch} className="search-form">
          <div className="search-wrapper">
            <div className="search-input-wrapper">
              <Search className="icon-small search-icon" />
              <input
                type="text"
                placeholder="Search for movies..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="input"
              />
            </div>
            <button type="submit" disabled={loading} className="button">
              {loading ? "Searching..." : "Search"}
            </button>
          </div>
        </form>

        {/* Loading State */}
        {loading && (
          <div className="loading-state">
            <div className="spinner"></div>
            <p>Searching movies...</p>
          </div>
        )}

        {/* No Results */}
        {hasSearched && !loading && movies.length === 0 && (
          <div className="no-results">
            <Film className="icon-large gray" />
            <h3>No movies found</h3>
            <p>Try searching with different keywords</p>
          </div>
        )}

        {/* Movie Results */}
        {movies.length > 0 && (
          <>
            <div className="results-header">
              <h2>Search Results ({movies.length} movies)</h2>
              <div className="underline"></div>
            </div>

            <div className="grid-movies">
              {movies.map((movie) => (
                <div
                  key={movie.id}
                  className="card"
                  onClick={() => handleMovieClick(movie.id)}
                >
                  <div className="card-image-wrapper">
                    {movie.poster_path ? (
                      <img
                        src={getImageUrl(movie.poster_path)}
                        alt={movie.title}
                        className="card-image"
                      />
                    ) : (
                      <div className="card-placeholder">
                        <Film className="icon-large gray" />
                      </div>
                    )}
                    <div className="overlay">
                      <button className="button small">View Details</button>
                    </div>
                  </div>

                  <div className="card-content">
                    <h3 className="movie-title">{movie.title}</h3>
                    <div className="movie-meta">
                      <span>
                        {new Date(movie.release_date).getFullYear() || "TBA"}
                      </span>
                      <div className="rating">
                        <Star className="icon-small yellow" />
                        <span>{movie.vote_average?.toFixed(1) || "N/A"}</span>
                      </div>
                    </div>
                    <p className="movie-overview">
                      {movie.overview || "No description available."}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default SearchPage;
