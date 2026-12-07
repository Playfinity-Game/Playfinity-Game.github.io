/**
 * TikTok follower gate adapter for PLAYFINITY.
 *
 * Run this check in the trusted Node.js server, not in browser code.
 * TikTok-Live-Connector is an unofficial, reverse-engineered interface.
 * Missing/unknown follow status is treated as NOT VERIFIED (fail closed)
 * whenever followersOnly is enabled.
 */

/**
 * Extracts follow status from common connector payloads.
 * 0 = not following, 1 = following, 2 = mutual follow.
 * Returns 0 | 1 | 2 | null.
 */
function getTikTokFollowStatus(event) {
  const candidates = [
    event && event.user && event.user.followStatus,
    event && event.followInfo && event.followInfo.followStatus,
    event && event.user && event.user.followInfo && event.user.followInfo.followStatus,
  ];

  for (const value of candidates) {
    if (value === 0 || value === 1 || value === 2) return value;
    if (value === "0" || value === "1" || value === "2") return Number(value);
  }

  return null;
}

/**
 * If followersOnly is off, everyone may participate.
 * Otherwise, only explicitly verified followers (status 1 or 2) pass.
 */
function canViewerParticipate({ followersOnly, tiktokEvent }) {
  if (!followersOnly) return true;
  const status = getTikTokFollowStatus(tiktokEvent);
  return status === 1 || status === 2;
}

module.exports = {
  getTikTokFollowStatus,
  canViewerParticipate,
};
