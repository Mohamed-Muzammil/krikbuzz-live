export type ExtraType = "wide" | "noball" | "bye" | "legbye";
export type WicketKind = "bowled" | "caught" | "lbw" | "runout";

export interface Outcome {
  runsBatter: number;
  extra: ExtraType | null;
  extraRuns: number; // wide/no-ball: the 1 run penalty. bye/leg-bye: runs they ran
  wicket: WicketKind | null;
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
  legalBalls: number;
  extras: number;
  target: number | null; // only in the 2nd innings
  batters: BatterStats[];
  striker: number; // index into batters
  nonStriker: number;
  bowlers: BowlerStats[];
  currentBowler: number; // index into bowlers
  deliveriesThisOver: number; // counts every ball, wides and no-balls too
  complete: boolean;
}

export interface MatchState {
  overs: number;
  teams: [Team, Team];
  innings: InningsState[];
  finished: boolean;
  result: string | null;
}

export interface Delivery {
  innings: number;
  over: number;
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
