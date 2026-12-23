/** December recaps the current year. Any other month recaps the one that just ended. */
export const recapYear = (now = new Date()) => (now.getUTCMonth() === 11 ? now.getUTCFullYear() : now.getUTCFullYear() - 1);
