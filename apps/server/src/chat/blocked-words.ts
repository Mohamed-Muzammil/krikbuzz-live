// A fast first check for abuse. It works with no AI at all, and catches the obvious cases.
// It only matches whole words, so "Scunthorpe" and "assist" are fine.

const WORDS = new Set(
  (
    "fuck fucker fuckers fucking fucked fuk fck motherfucker motherfucking shithead bullshitter bitch bitches bastard bastards " +
    "asshole assholes arsehole cunt cunts dickhead dickheads wanker wankers twat slut sluts whore whores " +
    "nigger niggers nigga faggot faggots fag retard retards retarded kys stfu " +
    // Hindi and Hinglish
    "chutiya chutiye chutya madarchod madarchot maderchod behenchod bhenchod bhenchot bhosdike bhosadike bhosdi gandu gaandu " +
    "harami haramzada haramzade kamina lauda lavde " +
    // Tamil and Telugu
    "thevidiya thevdiya punda oombu lanja lanjakodaka"
  ).split(" "),
);

const PHRASES = [
  /\bmoo?d(u|ra|raa|uda|udaa)?\s+va+i?y(a|e|ai)?\b/, // Tamil: "shut your mouth", in either word order
  /\bva+i?y(a|e|ai)?\s+moo?d(u|ra|raa|uda|udaa)?\b/,
  /\bkill (yourself|urself|ur self)\b/, /\b(go|just) die\b(?![\s-]+hard[\s-]+(fan|supporter|follower))/, /\bi( wi|')?ll kill (you|u)\b/, /\bson of a bitch\b/,
];

const LOOKALIKES: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s", "!": "i" };

/** Lower case, no accents, no invisible characters. */
function simplify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\p{M}\p{Cf}]/gu, "")
    .toLowerCase();
}

/** Look-alikes turned into letters: "ch0tiya" becomes "chotiya". */
function withoutLookalikes(text: string): string {
  return text.replace(/(?<=[a-z@$!013457])[@$!013457](?=[a-z@$!013457])/g, (c) => LOOKALIKES[c] ?? c);
}

export function hasBlockedWord(text: string): boolean {
  // Check both ways: in "go die!!" the "!" is not a letter, in "b!tch" it is.
  const simple = simplify(text);
  return isBlocked(simple) || isBlocked(withoutLookalikes(simple));
}

function isBlocked(simple: string): boolean {
  if (PHRASES.some((phrase) => phrase.test(simple))) return true;

  // "f u c k" and "f.u.c.k": join letters that stand alone.
  const joined = simple.replace(/\b[a-z](?:[\s.*_-]+[a-z]\b)+/g, (spaced) => spaced.replace(/[^a-z]/g, ""));
  return [simple, joined].some((version) =>
    version.split(/[^\p{L}]+/u).some((word) => WORDS.has(word) || WORDS.has(word.replace(/(.)\1+/g, "$1"))),
  );
}
