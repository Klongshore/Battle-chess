/* Runs the computer opponent off the main thread so animations stay smooth. */
/* global importScripts, self */
importScripts('chess.js', 'ai.js');
self.onmessage = function (e) {
  const { id, fen, level, gameHashes } = e.data;
  let result = null;
  try {
    result = self.EF.AI.bestMove(fen, level, { gameHashes });
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
    return;
  }
  self.postMessage({ id, result });
};
