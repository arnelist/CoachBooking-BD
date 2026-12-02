//Theme choice: "system" | "light" | "dark", saved in localStorage.
//The page gets data-theme="light" or "dark" on <html>, which index.css reads.
const KEY = "themeMode";
const query = window.matchMedia("(prefers-color-scheme: dark)");

export function getThemeMode() {
  try {
    const saved = localStorage.getItem(KEY);
    return ["system", "light", "dark"].includes(saved) ? saved : "system";
  } catch {
    return "system";
  }
}

function applyTheme(mode) {
  const dark = mode === "dark" || (mode === "system" && query.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

export function setThemeMode(mode) {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    //The choice then lasts only until the page is closed
  }
  applyTheme(mode);
}

//Call once at startup: applies the saved choice and follows the system while it is "system"
export function initTheme() {
  applyTheme(getThemeMode());
  query.addEventListener("change", () => applyTheme(getThemeMode()));
}
