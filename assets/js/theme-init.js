/* Applies the saved dark theme before the page draws, so it doesn't flash light first.
   Loaded without "defer" in every page's <head>. */
try { if (localStorage.getItem("mx-theme") === "dark") document.documentElement.setAttribute("data-theme", "dark"); } catch (e) {}
