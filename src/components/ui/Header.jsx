import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Search, Menu, X } from "lucide-react";
import "./Header.css";

const Header = () => {
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const navigate = useNavigate();

  const handleSearch = (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    navigate(`/search?q=${encodeURIComponent(query)}`);
    setQuery("");
    setShowSearch(false);
    setMenuOpen(false);
  };

  // toggle search but close menu if open
  const toggleSearch = () => {
    setShowSearch((prev) => {
      if (!prev) setMenuOpen(false); // close menu if opening search
      return !prev;
    });
  };

  const toggleMenu = () => {
    setMenuOpen((prev) => {
      if (!prev) setShowSearch(false);
      return !prev;
    });
  };

  return (
    <header className={`header-bar ${menuOpen ? "menu-open" : ""}`}>
      {/* Logo */}
      <div className="logo">
        <Link to="/">
          <img src="/LOGO.svg" alt="MovieExplorer" className="logo-image" />
        </Link>
      </div>

      {/* Desktop Nav */}
      <nav className={`nav-links ${menuOpen ? "mobile-active" : ""}`}>
        <Link to="/" onClick={() => setMenuOpen(false)}>
          Movies
        </Link>
        <Link to="/tv" onClick={() => setMenuOpen(false)}>
          TV Shows
        </Link>
        <Link to="/genres" onClick={() => setMenuOpen(false)}>
          Genres
        </Link>
        <Link to="/people" onClick={() => setMenuOpen(false)}>
          People
        </Link>
      </nav>

      {/* Desktop Search */}
      <form
        onSubmit={handleSearch}
        className={`search-box desktop-search ${
          menuOpen ? "mobile-active" : ""
        }`}
      >
        <input
          type="text"
          placeholder="Search movies..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit">
          <Search size={16} />
        </button>
      </form>

      {/* Mobile Search */}
      <div className="mobile-search">
        <button type="button" className="search-toggle" onClick={toggleSearch}>
          {showSearch ? <X size={20} /> : <Search size={20} />}
        </button>

        {showSearch && (
          <form onSubmit={handleSearch} className="search-box-expanded">
            <input
              type="text"
              placeholder="Search movies..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
          </form>
        )}
      </div>

      {/* Hamburger */}
      <button
        className="hamburger"
        onClick={toggleMenu}
        aria-label="Toggle Menu"
      >
        {menuOpen ? <X size={28} /> : <Menu size={28} />}
      </button>
    </header>
  );
};

export default Header;
