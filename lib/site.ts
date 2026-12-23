export const NAME = "Revenge of the Repos";
export const PITCH = "Your GitHub year is a fighting game. Every project you abandoned comes back to fight you.";
const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const siteUrl = (process.env.SITE_URL || (vercel ? `https://${vercel}` : "http://localhost:3000")).replace(/\/$/, "");
