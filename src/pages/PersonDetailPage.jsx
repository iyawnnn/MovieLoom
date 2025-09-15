import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { getImageUrl } from "../utils/api";
import "./PersonDetailsPage.css";

const API_KEY = import.meta.env.VITE_TMDB_API_KEY;
const BASE_URL = "https://api.themoviedb.org/3";

const PersonDetailPage = () => {
  const { id } = useParams();
  const [person, setPerson] = useState(null);
  const [credits, setCredits] = useState([]);
  const [visibleCount, setVisibleCount] = useState(10);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.title = "Person Details | MovieLoom";
    fetchPersonData();
  }, [id]);

  const fetchPersonData = async () => {
    try {
      const res = await fetch(`${BASE_URL}/person/${id}?api_key=${API_KEY}`);
      const data = await res.json();
      setPerson(data);

      if (data.name) {
        document.title = `${data.name} | MovieLoom`;
      }

      const creditsRes = await fetch(
        `${BASE_URL}/person/${id}/combined_credits?api_key=${API_KEY}`
      );
      const creditsData = await creditsRes.json();

      const uniqueCredits = [];
      const ids = new Set();

      creditsData.cast.forEach((item) => {
        if (!ids.has(item.id)) {
          ids.add(item.id);
          uniqueCredits.push(item);
        }
      });

      // Sort: iconic roles first (vote_count + popularity), then billing order
      const sortedCredits = uniqueCredits.sort((a, b) => {
        // Cast roles preferred
        if (a.character && !b.character) return -1;
        if (!a.character && b.character) return 1;

        // "fame score"
        const aScore = (a.vote_count || 0) * 2 + (a.popularity || 0);
        const bScore = (b.vote_count || 0) * 2 + (b.popularity || 0);

        // Compare fame score first
        if (bScore !== aScore) {
          return bScore - aScore;
        }

        // Then check billing order (lower order = higher)
        if (a.order !== undefined && b.order !== undefined) {
          return a.order - b.order;
        }
        if (a.order !== undefined) return -1;
        if (b.order !== undefined) return 1;

        return 0;
      });

      setCredits(sortedCredits);
    } catch (err) {
      console.error("Error fetching person details:", err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="page loading-screen">
        <div className="loader-box">
          <div className="loader" />
          <p className="muted">Loading people…</p>
        </div>
      </div>
    );
  }

  // "See More"
  const handleSeeMore = () => {
    setVisibleCount((prev) => prev + 10);
  };

  return (
    <div className="person-detail">
      {/* Header */}
      <div className="person-detail__header">
        <img
          className="person-detail__photo"
          src={
            person.profile_path
              ? getImageUrl(person.profile_path, "w300")
              : "/profile-fallback.png"
          }
          alt={person.name}
          onError={(e) => (e.currentTarget.src = "/profile-fallback.jpg")}
        />

        <div className="person-detail__info">
          <h1 className="person-detail__name">{person.name}</h1>
          {person.biography && (
            <p className="person-detail__bio">
              {person.biography.length > 200
                ? person.biography.slice(0, 700) + "..."
                : person.biography}
            </p>
          )}
        </div>
      </div>

      {/* Credits */}
      <h2 className="person-detail__credits-title">Movies & TV Shows</h2>
      <div className="person-detail__credits">
        {credits
          .filter((item) => item.poster_path)
          .slice(0, visibleCount)
          .map((item) => (
            <Link
              key={item.id}
              to={`/${item.media_type}/${item.id}`}
              className="person-detail__credit"
            >
              <img
                src={getImageUrl(item.poster_path, "w185")}
                alt={item.title || item.name}
                onError={(e) => (e.currentTarget.src = "/poster-fallback.png")}
              />
            </Link>
          ))}
      </div>

      {/* See More */}
      {visibleCount < credits.length && (
        <div className="person-detail__see-more">
          <hr />
          <button onClick={handleSeeMore}>See More</button>
        </div>
      )}
    </div>
  );
};

export default PersonDetailPage;
