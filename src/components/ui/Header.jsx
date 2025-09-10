// src/components/ui/Header.jsx
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import "./Header.css";

const Header = () => {
  const [query, setQuery] = useState("");
  const navigate = useNavigate();

  const handleSearch = (e) => {
    e.preventDefault();
    if (!query.trim()) return;

    // Navigate to /search with query param
    navigate(`/search?q=${encodeURIComponent(query)}`);
    setQuery("");
  };

  return (
    <header className="header-bar">
      {/* Left: Logo */}
      <div className="logo">
        <Link to="/">🎬 MovieExplorer</Link>
      </div>

      {/* Middle: Navigation links */}
      <nav className="nav-links">
        <Link to="/">Movies</Link>
        <Link to="/tv">TV Shows</Link>
        <Link to="/genres">Genres</Link>
        <Link to="/people">People</Link>
      </nav>

      {/* Right: Search bar */}
      <form onSubmit={handleSearch} className="search-box">
        <input
          type="text"
          placeholder="Search movies..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit">
          <Search size={18} />
        </button>
      </form>
    </header>
  );
};

export default Header;
