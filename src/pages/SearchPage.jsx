import { useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Star, Film, Tv, User } from "lucide-react";
import { searchMulti, getImageUrl } from "../utils/api";
import "./SearchPage.css";

const SearchPage = () => {
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();

  // Read query from URL
  const params = new URLSearchParams(location.search);
  const query = params.get("q") || "";

  useEffect(() => {
    if (!query) return;

    const fetchResults = async () => {
      setLoading(true);
      setHasSearched(true);
      try {
        const data = await searchMulti(query);

        const filtered = (data.results || []).filter((item) => {
          if (item.media_type === "movie") {
            return (
              item.title && 
              item.poster_path && 
              item.overview && 
              item.vote_average !== undefined 
            );
          } else if (item.media_type === "tv") {
            return (
              item.name && 
              item.poster_path && 
              item.overview 
            );
          } else if (item.media_type === "person") {
            return (
              item.name &&
              item.profile_path &&
              Array.isArray(item.known_for) &&
              item.known_for.length > 0 &&
              item.known_for.some(
                (credit) => (credit.title || credit.name) && credit.overview 
              )
            );
          }
          return false;
        });

        setResults(filtered);
      } catch (err) {
        console.error("Error fetching search:", err);
        setResults([]);
      } finally {
        setLoading(false);
      }
    };

    fetchResults();
  }, [query]);

  useEffect(() => {
    if (!query) {
      document.title = "MovieLoom";
    } else if (results.length === 0 && hasSearched) {
      document.title = `No results - '${query}' | MovieLoom`;
    } else if (results.length > 0) {
      document.title = `Search results - '${query}' | MovieLoom`;
    }
  }, [query, results, hasSearched]);

  const handleClick = (item) => {
    if (item.media_type === "movie") navigate(`/movie/${item.id}`);
    else if (item.media_type === "tv") navigate(`/tv/${item.id}`);
    else if (item.media_type === "person") navigate(`/people/${item.id}`);
  };

  return (
    <div className="page">
      <div className="container">
        {loading && (
          <div className="loading-screen">
            <div className="loader-box">
              <div className="loader" />
              <p className="muted">Searching...</p>
            </div>
          </div>
        )}

        {hasSearched && !loading && results.length === 0 && (
          <div className="no-results">
            <Film className="icon-large gray" />
            <h3>No results found</h3>
            <p>Try another keyword</p>
          </div>
        )}

        {results.length > 0 && (
          <>
            <div className="results-header">
              <h2>Search Results ({results.length})</h2>
              <div className="underline"></div>
            </div>

            <div className="grid-movies">
              {results.map((item) => (
                <div
                  key={`${item.media_type}-${item.id}`}
                  className="card"
                  onClick={() => handleClick(item)}
                >
                  <div className="card-image-wrapper">
                    {item.poster_path || item.profile_path ? (
                      <img
                        src={getImageUrl(item.poster_path || item.profile_path)}
                        alt={item.title || item.name}
                        className="card-image"
                      />
                    ) : (
                      <div className="card-placeholder">
                        {item.media_type === "movie" && (
                          <Film className="icon-large gray" />
                        )}
                        {item.media_type === "tv" && (
                          <Tv className="icon-large gray" />
                        )}
                        {item.media_type === "person" && (
                          <User className="icon-large gray" />
                        )}
                      </div>
                    )}
                    <div className="overlay" />
                  </div>

                  <div className="card-content">
                    <h3 className="movie-title">{item.title || item.name}</h3>

                    <div className="card-spacer"></div>

                    {item.media_type === "movie" && (
                      <div className="movie-meta">
                        <span>
                          {item.release_date
                            ? new Date(item.release_date).getFullYear()
                            : "TBA"}
                        </span>
                        <div className="rating">
                          <Star className="icon-small yellow" />
                          <span>{item.vote_average?.toFixed(1) || "N/A"}</span>
                        </div>
                      </div>
                    )}

                    {item.media_type === "tv" && (
                      <div className="movie-meta">
                        <span>
                          {item.first_air_date
                            ? new Date(item.first_air_date).getFullYear()
                            : "TBA"}
                        </span>
                        <span className="badge">TV Show</span>
                      </div>
                    )}

                    {item.media_type === "person" && (
                      <div className="movie-meta">
                        <span className="badge">Person</span>
                      </div>
                    )}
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
