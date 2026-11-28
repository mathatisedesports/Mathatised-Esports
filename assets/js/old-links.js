/* 404 page: tournament links shared from the tournament tool or the old live-bracket site
   (e.g. /mecs-regionals-eu-i/teams/rounds) open the right Tournament Hub page. */
(function () {
  var path = location.pathname.replace(/\/+$/, "");
  var slug = path.split("/")[1] || "";
  if (!/^[a-z0-9-]{2,64}$/.test(slug) || path.indexOf("/hub") === 0) return;
  fetch("/api/site", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (idx) {
    if (idx && idx.events && idx.events.some(function (e) { return e.slug === slug; })) location.replace("/hub/e" + path);
  }).catch(function () {});
})();
