(function (root) {
  const Club = typeof module !== 'undefined' && module.exports ? require('./bb-club.js') : root.BBClub;

  // A save is BBClub.serialize(club). Passing it through the club loader clamps every field,
  // and anything the loader refuses is no save at all (the player makes a new club).
  function normalize(x) {
    const club = Club.deserialize(x);
    return club ? Club.serialize(club) : null;
  }

  const api = { normalize };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SportsProgress = api;
})(typeof window !== 'undefined' ? window : globalThis);
