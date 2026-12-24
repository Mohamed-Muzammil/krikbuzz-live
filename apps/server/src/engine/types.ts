// Shapes used by the cricket engine. No logic in here, just types.

export type ExtraType = "wide" | "noball" | "bye" | "legbye";
export type WicketKind = "bowled" | "caught" | "lbw" | "runout";

/** What happens on one ball. The match script is just a list of these. */
export interface Outcome {
  runsBatter: number; // runs off the bat
  extra: ExtraType | null;
  extraRuns: number; // wide/no-ball: the 1 run penalty. bye/leg-bye: runs they ran
  wicket: WicketKind | null; // the striker is the one out
}

export interface Team {
  name: string;
  players: string[]; // batting order, 11 names. The last 5 bowl.
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  runs: number;
  wickets: number;
}

export interface InningsState {
  number: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number; // only legal balls, used for overs and run rate
  extras: number;
  target: number | null; // only in the 2nd innings
  batters: BatterStats[]; // everyone who has come in, in order
  striker: number; // index into batters
  nonStriker: number;
  bowlers: BowlerStats[];
  currentBowler: number; // index into bowlers
  deliveriesThisOver: number; // counts every ball, wides and no-balls too
  complete: boolean;
}

export interface MatchState {
  overs: number; // overs per side
  teams: [Team, Team];
  innings: InningsState[];
  finished: boolean;
  result: string | null;
}

/** One ball as it happened, ready to save and send to fans. */
export interface Delivery {
  innings: number;
  over: number; // starts at 1
  delivery: number; // 1, 2, 3... within the over, counting every ball bowled
  legal: boolean;
  batter: string;
  bowler: string;
  runsBatter: number;
  extraType: ExtraType | null;
  extraRuns: number;
  wicket: { kind: WicketKind; playerOut: string } | null;
  scoreAfter: { runs: number; wickets: number; overs: string };
}
