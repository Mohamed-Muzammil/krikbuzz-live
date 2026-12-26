import { Router } from "express";
import type pg from "pg";
import { z } from "zod";
import { currentUser, requireUser } from "../auth/middleware.js";
import { checkPassword, hashPassword } from "../auth/passwords.js";
import type { Tokens } from "../auth/tokens.js";
import { createFan, findForLogin } from "../auth/user.repo.js";
import { hasBlockedWord } from "../chat/blocked-words.js";
import { HttpError, tooMany } from "../http/errors.js";
import { RateLimiter } from "../http/rate-limit.js";
import { hasVisibleText } from "../http/text.js";

const email = z.string("Email is required").trim().toLowerCase().max(254, "Email is too long").pipe(z.email("Enter a valid email"));
const password = z
  .string("Password is required")
  .min(8, "Password needs at least 8 characters")
  .max(128, "Password can have at most 128 characters");
const name = z
  .string("Name is required")
  .transform((text) => text.replace(/[\p{Cc}\s]+/gu, " ").trim()) // one line, no control characters
  .pipe(z.string().max(50, "Name can have at most 50 characters"))
  .refine(hasVisibleText, "Name is required")
  .refine((value) => !hasBlockedWord(value), "Please choose a friendlier name"); // everyone sees it in chat

// Fields we don't list, such as "role", are dropped. Nobody can sign up as an admin.
const signupBody = z.object({ email, password, name });
const loginBody = z.object({ email, password: z.string("Password is required").min(1, "Password is required").max(128, "Wrong email or password") });

export function authRouter(pool: pg.Pool, tokens: Tokens): Router {
  const router = Router();
  const perAddress = new RateLimiter(120, 60_000); // hashing is slow, so don't let one address keep us busy
  const wrongPasswords = new RateLimiter(10, 15 * 60_000);

  router.post(["/signup", "/login"], (req, _res, next) => {
    const wait = perAddress.take(req.ip ?? "");
    if (wait > 0) throw tooMany(wait);
    next();
  });

  router.post("/signup", async (req, res) => {
    const body = signupBody.parse(req.body);
    const user = await createFan(pool, body.email, body.name, await hashPassword(body.password));
    if (!user) throw new HttpError(409, "email_taken", "This email already has an account.");
    res.status(201).json({ token: await tokens.create(user.id), user });
  });

  router.post("/login", async (req, res) => {
    const body = loginBody.parse(req.body);
    const key = `${req.ip} ${body.email}`;
    const wait = wrongPasswords.waitTime(key);
    if (wait > 0) throw tooMany(wait);

    const found = await findForLogin(pool, body.email);
    if (!(await checkPassword(body.password, found?.passwordHash))) {
      wrongPasswords.take(key);
      // Same reply for a wrong email and a wrong password, so we don't give hints.
      throw new HttpError(401, "wrong_login", "Wrong email or password.");
    }
    res.json({ token: await tokens.create(found!.user.id), user: found!.user });
  });

  // Lets the website check a saved token when it opens.
  router.get("/me", requireUser(pool, tokens), (_req, res) => {
    res.json({ user: currentUser(res) });
  });

  return router;
}
