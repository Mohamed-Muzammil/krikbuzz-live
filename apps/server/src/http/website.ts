import { fileURLToPath } from "node:url";
import express, { type RequestHandler } from "express";

// The built website. The path is the same from src/http and from dist/http.
const WEBSITE = fileURLToPath(new URL("../../../web/dist", import.meta.url));

/** Tells browsers to only run our own code and to never show our site inside another one. */
export const securityHeaders: RequestHandler = (_req, res, next) => {
  res.set({
    "Content-Security-Policy":
      "default-src 'self'; img-src 'self' data:; connect-src 'self' ws: wss:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
  });
  next();
};

export function website(): RequestHandler {
  return express.static(WEBSITE, {
    setHeaders(res, path) {
      // Files in /assets get a new name when they change, so browsers may keep them.
      // Everything else is checked again each time, so a new version shows up at once.
      const forever = /[\\/]assets[\\/]/.test(path);
      res.setHeader("Cache-Control", forever ? "public, max-age=31536000, immutable" : path.endsWith(".mp3") ? "public, max-age=604800" : "no-cache");
    },
  });
}
