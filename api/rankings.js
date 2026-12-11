// GET /api/rankings -> every ranking table (and, when switched on in the tool, the
// skill rating) worked out with exactly the same maths as the Hub's Rankings page.
// Used by the tournament tool's ranking overlays for stream. Public, like the
// rankings themselves; cached at the edge for 30 seconds.

const { handler, onlyParams, HttpError } = require('./_store');
const { loadData, rankingsPayload } = require('./_hub-engine');

let MEMO = null;

module.exports = handler(['GET'], async (req, res) => {
  onlyParams(req, []);
  const data = await loadData();
  if (!data) throw new HttpError(404, 'not_published');
  if (!MEMO || MEMO.at !== data.at) MEMO = { at: data.at, body: JSON.stringify(rankingsPayload(data)) };
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=120');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(200).send(MEMO.body);
});
