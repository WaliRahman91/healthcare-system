import axios from "axios";

const TOKEN_KEY = "healthcare_token";

// sessionStorage is emptied when the browser tab is closed.
export const tokenStore = {
  get: () => sessionStorage.getItem(TOKEN_KEY),
  set: (token) => sessionStorage.setItem(TOKEN_KEY, token),
  clear: () => sessionStorage.removeItem(TOKEN_KEY),
};

const api = axios.create({ baseURL: "/api", timeout: 20000 });

// Add the login token to every request.
api.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// A 401 answer means that the token is missing, expired or no longer allowed.
let onSessionExpired = () => {};
export const setSessionExpiredHandler = (handler) => {
  onSessionExpired = handler;
};

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const isLogin = error.config?.url === "/auth/login";
    if (error.response?.status === 401 && !isLogin) onSessionExpired();
    return Promise.reject(error);
  }
);

/** Turn any request error into one sentence for the user. */
export function errorMessage(error) {
  const detail = error.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (error.response && error.response.status < 500) return "The request was not accepted.";
  return "The server cannot be reached. Check that the backend is running.";
}

export default api;
