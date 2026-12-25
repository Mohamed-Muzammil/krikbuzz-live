import type { RequestHandler, Response } from "express";
import type pg from "pg";
import { HttpError } from "../http/errors.js";
import type { Tokens } from "./tokens.js";
import { findUser, type User } from "./user.repo.js";

/** Only lets logged in users through. Expects "Authorization: Bearer <token>". */
export function requireUser(pool: pg.Pool, tokens: Tokens): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer (\S+)$/i.exec(req.get("Authorization") ?? "")?.[1];
    const userId = token ? await tokens.read(token) : null;
    const user = userId ? await findUser(pool, userId) : undefined;
    if (!user) throw new HttpError(401, "not_logged_in", "Please log in first.");
    res.locals.user = user;
    next();
  };
}

/** Use after requireUser. The role comes from the database, not from the token. */
export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (currentUser(res).role !== "admin") throw new HttpError(403, "admin_only", "Only an admin can do this.");
  next();
};

export function currentUser(res: Response): User {
  return res.locals.user as User;
}
