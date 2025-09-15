import { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Star, TrendingUp, Award } from "lucide-react";
import { getImageUrl } from "../utils/api";
import "./PeoplePage.css";

const API_KEY = import.meta.env.VITE_TMDB_API_KEY;
const BASE_URL = "https://api.themoviedb.org/3";

const PeoplePage = () => {
  const [trendingPeople, setTrendingPeople] = useState([]);
  const [topActors, setTopActors] = useState([]);
  const [featuredPerson, setFeaturedPerson] = useState(null);
  const [featuredCredits, setFeaturedCredits] = useState([]);
  const [awardWinningActors, setAwardWinningActors] = useState([]);
  const [loading, setLoading] = useState(true);

  const scrollerRefs = useRef({});
  const scrollAmount = 220 + 18;

  useEffect(() => {
    document.title = "People | MovieLoom";
    fetchAllData();
  }, []);

  const filterTrending = (people) =>
    people.filter((person) => person.name && person.profile_path);

  // Top/Award-winning
  const filterPeople = (people) =>
    people.filter(
      (person) =>
        person.name &&
        person.profile_path &&
        ((person.known_for && person.known_for.length > 0) ||
          person.biography?.length > 0)
    );

  const fetchAllData = async () => {
    try {
      // Trending people
      const trendingRes = await fetch(
        `${BASE_URL}/trending/person/day?api_key=${API_KEY}`
      );
      const trendingData = await trendingRes.json();
      setTrendingPeople(
        filterTrending(trendingData.results?.slice(0, 20) || [])
      );

      // Top actors (popular people filtered)
      const popularRes = await fetch(
        `${BASE_URL}/person/popular?api_key=${API_KEY}&page=1`
      );
      const popularData = await popularRes.json();
      const actors =
        popularData.results?.filter(
          (person) => person.known_for_department === "Acting"
        ) || [];
      setTopActors(filterPeople(actors.slice(0, 15)));

      // Featured person
      const featured = trendingData.results?.[0];
      if (featured) {
        setFeaturedPerson(featured);

        const creditsRes = await fetch(
          `${BASE_URL}/person/${featured.id}/combined_credits?api_key=${API_KEY}`
        );
        const creditsData = await creditsRes.json();
        setFeaturedCredits(creditsData.cast?.slice(0, 10) || []);
      }

      // Award-winning actors (top-rated actors)
      await fetchAwardWinningActors();
    } catch (err) {
      console.error("Error fetching people data:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchAwardWinningActors = async () => {
    try {
      const res = await fetch(
        `${BASE_URL}/person/popular?api_key=${API_KEY}&page=1`
      );
      const data = await res.json();
      const limitedPeople = data.results?.slice(0, 50) || [];
      const awardActors = [];

      for (const person of limitedPeople) {
        try {
          const creditsRes = await fetch(
            `${BASE_URL}/person/${person.id}/combined_credits?api_key=${API_KEY}`
          );
          const creditsData = await creditsRes.json();

          const voteList =
            creditsData.cast
              ?.filter((item) => item.vote_average && item.vote_average > 0)
              .map((item) => item.vote_average) || [];

          const avgRating =
            voteList.length > 0
              ? voteList.reduce((a, b) => a + b, 0) / voteList.length
              : 0;

          if (
            person.name &&
            person.profile_path &&
            ((person.known_for && person.known_for.length > 0) ||
              person.biography?.length > 0)
          ) {
            awardActors.push({
              ...person,
              bestMovie: creditsData.cast?.[0],
              avgRating,
            });
          }
        } catch (err) {
          console.error("Error fetching actor info:", err);
        }
      }

      setAwardWinningActors(
        awardActors.sort((a, b) => b.avgRating - a.avgRating).slice(0, 10)
      );
    } catch (err) {
      console.error("Error fetching award-winning actors:", err);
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

  return (
    <div className="people-page">
      <div className="page-container-people">
        {/* Trending People */}
        <section className="nowplaying-section">
          <div className="np-header">
            <h2 className="np-title">
              <TrendingUp size={24} style={{ marginRight: "10px" }} />
              Trending People
            </h2>
            <div className="np-controls">
              <button className="np-btn" onClick={() => scrollPrev("trending")}>
                <ArrowLeft size={18} />
              </button>
              <button className="np-btn" onClick={() => scrollNext("trending")}>
                <ArrowRight size={18} />
              </button>
            </div>
          </div>
          <div
            className="np-scroller people-scroller"
            ref={(el) => (scrollerRefs.current["trending"] = el)}
          >
            {trendingPeople.map((person) => (
              <Link
                key={person.id}
                to={`/people/${person.id}`}
                className="person-card"
              >
                <div className="person-image">
                  {person.profile_path ? (
                    <img
                      src={getImageUrl(person.profile_path, "w300")}
                      alt={person.name}
                      loading="lazy"
                    />
                  ) : (
                    <div className="person-placeholder">No Image</div>
                  )}
                </div>
                <div className="person-info">
                  <h3 className="person-name">{person.name}</h3>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Top Actors */}
        <section className="nowplaying-section">
          <div className="np-header">
            <h2 className="np-title">
              <Star size={24} style={{ marginRight: "10px" }} />
              Popular Actors
            </h2>
            <div className="np-controls">
              <button className="np-btn" onClick={() => scrollPrev("actors")}>
                <ArrowLeft size={18} />
              </button>
              <button className="np-btn" onClick={() => scrollNext("actors")}>
                <ArrowRight size={18} />
              </button>
            </div>
          </div>
          <div
            className="np-scroller people-scroller"
            ref={(el) => (scrollerRefs.current["actors"] = el)}
          >
            {topActors.map((person) => (
              <Link
                key={person.id}
                to={`/people/${person.id}`}
                className="person-card"
              >
                <div className="person-image">
                  {person.profile_path ? (
                    <img
                      src={getImageUrl(person.profile_path, "w300")}
                      alt={person.name}
                      loading="lazy"
                    />
                  ) : (
                    <div className="person-placeholder">No Image</div>
                  )}
                </div>
                <div className="person-info">
                  <h3 className="person-name">{person.name}</h3>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Award-Winning Actors */}
        <section className="nowplaying-section">
          <div className="np-header">
            <h2 className="np-title">
              <Award size={24} style={{ marginRight: "10px" }} />
              Award-Winning Actors
            </h2>
            <div className="np-controls">
              <button
                className="np-btn"
                onClick={() => scrollPrev("awardwinning")}
              >
                <ArrowLeft size={18} />
              </button>
              <button
                className="np-btn"
                onClick={() => scrollNext("awardwinning")}
              >
                <ArrowRight size={18} />
              </button>
            </div>
          </div>
          <div
            className="np-scroller people-scroller"
            ref={(el) => (scrollerRefs.current["awardwinning"] = el)}
          >
            {awardWinningActors.map((person) => (
              <Link
                key={person.id}
                to={`/people/${person.id}`}
                className="person-card"
              >
                <div className="person-image">
                  {person.profile_path ? (
                    <img
                      src={getImageUrl(person.profile_path, "w300")}
                      alt={person.name}
                      loading="lazy"
                    />
                  ) : (
                    <div className="person-placeholder">No Image</div>
                  )}
                  <div className="award-badge">
                    <Award size={14} />
                  </div>
                </div>
                <div className="person-info">
                  <h3 className="person-name">{person.name}</h3>
                  {person.bestMovie && (
                    <div className="known-for-mini">
                      {person.bestMovie.title}
                    </div>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

export default PeoplePage;
