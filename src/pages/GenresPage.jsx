import { useEffect, useState, useRef, memo, useCallback } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, ChevronDown, X, ChevronUp } from "lucide-react";
import { getImageUrl } from "../utils/api";
import "./HomePage.css";
import "./GenresPage.css";

const GenresPage = () => {
  const [genres, setGenres] = useState([]);
  const [contentByGenre, setContentByGenre] = useState({});
  const [loading, setLoading] = useState(true);
  const [selectedGenre, setSelectedGenre] = useState(null);
  const [modalContent, setModalContent] = useState([]);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalPage, setModalPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [selectedFilter, setSelectedFilter] = useState("All");
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const scrollerRefs = useRef({});
  const prefetchRef = useRef([]);
  const API_KEY = import.meta.env.VITE_TMDB_API_KEY;
  const scrollAmount = 220 + 18;
  const ITEMS_PER_PAGE = 10;

  useEffect(() => {
    document.title = "Genres | MovieLoom";
  }, []);

  useEffect(() => {
    document.body.style.overflow = selectedGenre ? "hidden" : "auto";
  }, [selectedGenre]);

  // Fetch genres and initial content
  useEffect(() => {
    const fetchGenresAndContent = async () => {
      try {
        const [movieRes, tvRes] = await Promise.all([
          fetch(
            `https://api.themoviedb.org/3/genre/movie/list?api_key=${API_KEY}&language=en-US`
          ).then((r) => r.json()),
          fetch(
            `https://api.themoviedb.org/3/genre/tv/list?api_key=${API_KEY}&language=en-US`
          ).then((r) => r.json()),
        ]);

        const combinedGenres = movieRes.genres;
        setGenres(combinedGenres);

        const contentMap = {};
        await Promise.all(
          combinedGenres.map(async (genre) => {
            const [moviesData, tvData] = await Promise.all([
              fetch(
                `https://api.themoviedb.org/3/discover/movie?api_key=${API_KEY}&with_genres=${genre.id}&sort_by=popularity.desc&language=en-US&page=1`
              ).then((r) => r.json()),
              fetch(
                `https://api.themoviedb.org/3/discover/tv?api_key=${API_KEY}&with_genres=${genre.id}&sort_by=popularity.desc&language=en-US&page=1`
              ).then((r) => r.json()),
            ]);

            const mergedContent = [
              ...(moviesData.results || []),
              ...(tvData.results || []),
            ];
            contentMap[genre.id] = mergedContent.slice(0, 25);
          })
        );

        setContentByGenre(contentMap);
      } catch (err) {
        console.error("Error fetching genres content:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchGenresAndContent();
  }, [API_KEY]);

  const fetchModalContent = async (genreId, page = 1, prefetch = false) => {
    if (!prefetch) setModalLoading(true);
    try {
      const [moviesData, tvData] = await Promise.all([
        fetch(
          `https://api.themoviedb.org/3/discover/movie?api_key=${API_KEY}&with_genres=${genreId}&sort_by=popularity.desc&language=en-US&page=${page}`
        ).then((r) => r.json()),
        fetch(
          `https://api.themoviedb.org/3/discover/tv?api_key=${API_KEY}&with_genres=${genreId}&sort_by=popularity.desc&language=en-US&page=${page}`
        ).then((r) => r.json()),
      ]);

      const mergedContent = [
        ...(moviesData.results || []),
        ...(tvData.results || []),
      ];

      const totalItems = Math.max(
        moviesData.total_results || 0,
        tvData.total_results || 0
      );
      const calculatedTotalPages = Math.ceil(totalItems / ITEMS_PER_PAGE);

      if (page === 1) {
        setTotalPages(calculatedTotalPages);
        setModalContent(mergedContent.slice(0, ITEMS_PER_PAGE));
        if (calculatedTotalPages > 1) {
          return await fetchModalContent(genreId, 2, true);
        }
      } else {
        const batch = mergedContent.slice(0, ITEMS_PER_PAGE);
        if (!prefetch) setModalContent((prev) => [...prev, ...batch]);
        else return batch;
      }
    } catch (err) {
      console.error("Error fetching modal content:", err);
      return [];
    } finally {
      if (!prefetch) setModalLoading(false);
    }
  };

  const openModal = async (genre) => {
    setSelectedGenre(genre);
    setModalPage(1);
    setModalContent([]);
    prefetchRef.current = [];
    await fetchModalContent(genre.id, 1);
  };

  const closeModal = useCallback(() => {
    setSelectedGenre(null);
    setModalContent([]);
    setModalPage(1);
    prefetchRef.current = [];
  }, []);

  const loadMoreContent = async () => {
    if (modalPage >= totalPages || modalLoading) return;

    setModalLoading(true);
    if (prefetchRef.current.length > 0) {
      setModalContent((prev) => [...prev, ...prefetchRef.current]);
      prefetchRef.current = [];
      const nextPage = modalPage + 1;
      setModalPage(nextPage);
      if (nextPage + 1 <= totalPages) {
        const nextBatch = await fetchModalContent(
          selectedGenre.id,
          nextPage + 1,
          true
        );
        prefetchRef.current = nextBatch;
      }
      setModalLoading(false);
    } else {
      const nextPage = modalPage + 1;
      setModalPage(nextPage);
      await fetchModalContent(selectedGenre.id, nextPage);
      setModalLoading(false);
    }
  };

  const scrollPrev = (id) => {
    const el = scrollerRefs.current[id];
    if (!el) return;
    el.scrollBy({ left: -scrollAmount, behavior: "smooth" });
  };

  const scrollNext = (id) => {
    const el = scrollerRefs.current[id];
    if (!el) return;
    el.scrollBy({ left: scrollAmount, behavior: "smooth" });
  };

  const ModalCard = memo(({ item }) => (
    <Link
      key={item.id}
      to={item.title ? `/movie/${item.id}` : `/tv/${item.id}`}
      className="modal-card"
      onClick={closeModal}
    >
      <div className="modal-thumb">
        {item.poster_path ? (
          <img
            src={getImageUrl(item.poster_path, "w300")}
            alt={item.title || item.name}
            loading="lazy"
          />
        ) : (
          <div className="modal-placeholder">No Image</div>
        )}
      </div>
    </Link>
  ));

  if (loading) {
    return (
      <div className="page loading-screen">
        <div className="loader-box">
          <div className="loader" />
          <p className="muted">Loading genres…</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="page homepage">
        <div className="page-container">
          {/* Dropdown Filter */}
          <div className="genre-filter-wrapper">
            <div className="genre-dropdown">
              <button
                className="dropdown-toggle"
                onClick={() => setDropdownOpen(!dropdownOpen)}
              >
                {selectedFilter === "All"
                  ? "All Genres"
                  : genres.find((g) => g.id === selectedFilter)?.name}
                {dropdownOpen ? (
                  <ChevronUp size={16} />
                ) : (
                  <ChevronDown size={16} />
                )}
              </button>

              {dropdownOpen && (
                <div className="dropdown-menu columns">
                  <button
                    onClick={() => {
                      setSelectedFilter("All");
                      setDropdownOpen(false);
                    }}
                  >
                    All
                  </button>
                  {genres.map((genre) => (
                    <button
                      key={genre.id}
                      onClick={() => {
                        setSelectedFilter(genre.id);
                        setDropdownOpen(false);
                      }}
                    >
                      {genre.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Genre Sections */}
          {genres
            .filter(
              (genre) => selectedFilter === "All" || genre.id === selectedFilter
            )
            .map((genre) => {
              const content = contentByGenre[genre.id] || [];
              if (!content.length) return null;

              return (
                <section key={genre.id} className="nowplaying-section">
                  <div className="np-header genre-header">
                    <h2 className="np-title">{genre.name}</h2>
                    <div className="np-controls">
                      <button
                        className="explore-all-btn"
                        onClick={() => openModal(genre)}
                      >
                        Explore All
                      </button>
                      <button
                        className="np-btn"
                        onClick={() => scrollPrev(`genre-${genre.id}`)}
                      >
                        <ArrowLeft size={18} />
                      </button>
                      <button
                        className="np-btn"
                        onClick={() => scrollNext(`genre-${genre.id}`)}
                      >
                        <ArrowRight size={18} />
                      </button>
                    </div>
                  </div>

                  <div
                    className="np-scroller"
                    ref={(el) =>
                      (scrollerRefs.current[`genre-${genre.id}`] = el)
                    }
                  >
                    {content.map((item) => (
                      <Link
                        key={item.id}
                        to={item.title ? `/movie/${item.id}` : `/tv/${item.id}`}
                        className="np-card"
                      >
                        <div className="np-thumb large">
                          {item.poster_path ? (
                            <img
                              src={getImageUrl(item.poster_path, "w500")}
                              alt={item.title || item.name}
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
              );
            })}
        </div>
      </div>

      {/* Modal */}
      {selectedGenre && (
        <div className="genre-modal-overlay" onClick={closeModal}>
          <div className="genre-modal" onClick={(e) => e.stopPropagation()}>
            <div className="genre-modal-header">
              <h2>{selectedGenre.name} Movies & TV Shows</h2>
              <button className="modal-close-btn" onClick={closeModal}>
                <X size={24} />
              </button>
            </div>

            <div className="genre-modal-content">
              <div className="modal-grid">
                {modalContent.map((item) => (
                  <ModalCard key={item.id} item={item} />
                ))}
              </div>

              {modalPage < totalPages && (
                <div className="load-more-section">
                  <button
                    className="load-more-btn"
                    onClick={loadMoreContent}
                    disabled={modalLoading}
                  >
                    {modalLoading ? (
                      <div className="loading-spinner"></div>
                    ) : (
                      <>
                        <span>Load More</span>
                        <ChevronDown size={20} />
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default GenresPage;
