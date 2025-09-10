import axios from "axios";

const API_KEY = import.meta.env.VITE_TMDB_API_KEY;
const BASE_URL = "https://api.themoviedb.org/3";
const IMAGE_BASE_URL = "https://image.tmdb.org/t/p";

const api = axios.create({
  baseURL: BASE_URL,
  params: {
    api_key: API_KEY,
  },
});

export const searchMovies = async (query) => {
  const response = await api.get("/search/movie", {
    params: { query },
  });
  return response.data;
};

export const getMovieDetails = async (movieId) => {
  const response = await api.get(`/movie/${movieId}`, {
    params: {
      append_to_response: "videos,credits,images",
    },
  });
  return response.data;
};

export const getTVDetails = async (id) => {
  const res = await fetch(
    `${BASE_URL}/tv/${id}?api_key=${API_KEY}&append_to_response=videos,images,credits`
  );
  return res.json();
};

// Multi Search (movies, TV, people)
export const searchMulti = async (query) => {
  const res = await fetch(
    `${BASE_URL}/search/multi?api_key=${API_KEY}&query=${encodeURIComponent(
      query
    )}`
  );
  return res.json();
};

export const getImageUrl = (path, size = "w500") => {
  if (!path) return null;
  return `${IMAGE_BASE_URL}/${size}${path}`;
};

export const getNowPlayingMovies = async (
  page = 1,
  { region = "US", language = "en-US" } = {}
) => {
  const url = `${BASE_URL}/movie/now_playing?api_key=${API_KEY}&page=${page}&region=${encodeURIComponent(
    region
  )}&language=${encodeURIComponent(language)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch now playing movies");
  return res.json();
};

export const getPopularMovies = async () => {
  const res = await fetch(`${BASE_URL}/movie/popular?api_key=${API_KEY}`);
  if (!res.ok) throw new Error("Failed to fetch popular movies");
  return res.json();
};

export async function getTopRatedMovies(page = 1, options = {}) {
  try {
    const apiKey = import.meta.env.VITE_TMDB_API_KEY;
    const res = await fetch(
      `https://api.themoviedb.org/3/movie/top_rated?api_key=${apiKey}&page=${page}&language=${
        options.language || "en-US"
      }&region=${options.region || "US"}`
    );
    if (!res.ok) throw new Error("Failed to fetch top rated movies");
    return await res.json();
  } catch (err) {
    console.error("Error fetching top rated movies:", err);
    return { results: [] };
  }
}

export async function getUpcomingMovies(page = 1) {
  const API_KEY = import.meta.env.VITE_TMDB_API_KEY;
  if (!API_KEY) return { results: [] };

  const today = new Date().toISOString().slice(0, 10);

  const params = new URLSearchParams({
    api_key: API_KEY,
    language: "en-US",
    page: String(page),
    sort_by: "popularity.desc",     
    "primary_release_date.gte": today,
    include_adult: "false",
  });

  const url = `https://api.themoviedb.org/3/discover/movie?${params}`;

  try {
    const res = await fetch(url);
    const data = await res.json();
    return data;
  } catch (err) {
    console.error("Error fetching upcoming movies:", err);
    return { results: [] };
  }
}

export const getYouTubeUrl = (key) => `https://www.youtube.com/watch?v=${key}`;