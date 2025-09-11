import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import HomePage from "./pages/HomePage";
import SearchPage from "./pages/SearchPage";
import MovieDetailsPage from "./pages/MovieDetailsPage";
import TVDetailsPage from "./pages/TVDetailsPage";
import Header from "./components/ui/Header";

function App() {
  return (
    <Router>
      <div className="app">
        <Header />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/movie/:id" element={<MovieDetailsPage />} />
          <Route path="/tv/:id" element={<TVDetailsPage />} />
          {/* Example extra pages */}
          <Route path="/popular" element={<div>Popular Movies</div>} />
          <Route path="/top-rated" element={<div>Top Rated</div>} />
          <Route path="/upcoming" element={<div>Upcoming Movies</div>} />
        </Routes>
      </div>
    </Router>
  );
}
 
export default App;
