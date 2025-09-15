import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import ScrollToTop from "./components/ScrollToTop";
import Header from "./components/ui/Header";
import HomePage from "./pages/HomePage";
import TVPage from "./pages/TVPage";
import MovieDetailsPage from "./pages/MovieDetailsPage";
import TVDetailsPage from "./pages/TVDetailsPage";
import SearchPage from "./pages/SearchPage";
import GenresPage from "./pages/GenresPage";
import PeoplePage from "./pages/PeoplePage";
import PersonDetailPage from "./pages/PersonDetailPage";

function App() {
  return (
    <Router>
      <ScrollToTop />
      <div className="app">
        <Header />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/movie/:id" element={<MovieDetailsPage />} />
          <Route path="/tv/:id" element={<TVDetailsPage />} />
          <Route path="/tv" element={<TVPage />} />
          <Route path="/genres" element={<GenresPage />} /> 
          <Route path="/people" element={<PeoplePage />} />
          <Route path="/people/:id" element={<PersonDetailPage />} />
        </Routes>
      </div>
    </Router>
  );
}

export default App;
