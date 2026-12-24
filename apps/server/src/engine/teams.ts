import type { Team } from "./types.js";

// Made-up teams and players, so there are no real names, logos or licences involved.

export const HARBOUR_HAWKS: Team = {
  name: "Harbour Hawks",
  players: [
    "Aarav Kulkarni",
    "Dev Malhotra",
    "Ishaan Rao",
    "Kabir Sethi",
    "Nikhil Bhatia",
    "Farhan Qureshi",
    "Vivaan Joshi",
    "Arnav Pillai",
    "Tanay Ghosh",
    "Yash Dhillon",
    "Omkar Desai",
  ],
};

export const VALLEY_VIPERS: Team = {
  name: "Valley Vipers",
  players: [
    "Rehan Kapoor",
    "Advik Menon",
    "Zayan Ali",
    "Pranav Shetty",
    "Laksh Bansal",
    "Imran Sheikh",
    "Neel Chawla",
    "Reyansh Arora",
    "Ayaan Mistry",
    "Krish Bhalla",
    "Veer Saxena",
  ],
};

export const DEMO_TEAMS: [Team, Team] = [HARBOUR_HAWKS, VALLEY_VIPERS];
