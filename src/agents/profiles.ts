import type { AgentId } from "../core/types.js";

export const AGENT_PROFILES: { id: AgentId; name: string; role: string; color: string }[] = [
  { id: "santa-commander", name: "Santa Commander", role: "Coordinates the mission, delegates, arbitrates competing recommendations and approves critical decisions.", color: "#c8102e" },
  { id: "gift-intelligence", name: "Gift Intelligence", role: "Maintains recipient preferences, detects duplicates, incompatible gifts and shortages.", color: "#e8c36a" },
  { id: "workshop-ops", name: "Workshop Operations", role: "Manages inventory and production, finds bottlenecks and proposes replacement gifts.", color: "#7fd1b9" },
  { id: "sleigh-logistics", name: "Sleigh Logistics", role: "Plans and recalculates delivery routes against deadlines, capacity and hazards.", color: "#6ea8ff" },
  { id: "weather-intel", name: "Weather Intelligence", role: "Evaluates simulated hazards and broadcasts disruptions.", color: "#b8c7e0" },
  { id: "reindeer-ops", name: "Reindeer Operations", role: "Tracks readiness, rest requirements and team capacity.", color: "#d99a6c" },
  { id: "memory-context", name: "Memory & Context", role: "Maintains shared context in Meko: versions, provenance, conflicts and retrieval.", color: "#a78bfa" },
  { id: "audit-compliance", name: "Audit & Compliance", role: "Records decisions and evidence, detects inconsistencies, explains outcomes.", color: "#f0f4fa" },
];
