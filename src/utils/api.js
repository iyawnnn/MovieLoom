import axios from 'axios'

const API_KEY = import.meta.env.VITE_TMDB_API_KEY
const BASE_URL = 'https://api.themoviedb.org/3'
const IMAGE_BASE_URL = 'https://image.tmdb.org/t/p'

const api = axios.create({
  baseURL: BASE_URL,
  params: {
    api_key: API_KEY
  }
})

export const searchMovies = async (query) => {
  const response = await api.get('/search/movie', {
    params: { query }
  })
  return response.data
}

export const getMovieDetails = async (movieId) => {
  const response = await api.get(`/movie/${movieId}`, {
    params: {
      append_to_response: 'credits,videos,images'
    }
  })
  return response.data
}

export const getImageUrl = (path, size = 'w500') => {
  if (!path) return null
  return `${IMAGE_BASE_URL}/${size}${path}`
}

export const getYouTubeUrl = (key) => {
  return `https://www.youtube.com/embed/${key}`
}