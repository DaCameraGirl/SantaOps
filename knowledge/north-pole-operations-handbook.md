# North Pole Operations Handbook (synthetic, fictional)

Shared knowledge for every SantaOps agent. Uploaded to the Meko knowledge base of the SantaOps datapack and retrieved with context_search.

## NP-SAFE-01 Storm safety doctrine
Safety overrides schedule. Any delivery region with a weather hazard of severity 4 or higher must be rerouted through its safe corridor, even if the reroute delays arrival. Severity 3 hazards cause a delay but no reroute. Santa Commander may not approve flying directly through a severity 4 or 5 storm.

## NP-SAFE-02 Reindeer welfare
No reindeer flies below 0.8 readiness. A resting reindeer is a hard constraint, not a recommendation. When capacity falls short, approve a second sleigh run rather than overloading the remaining team.

## NP-GIFT-01 Gift compatibility
A gift is incompatible with a recipient if any recipient constraint conflicts with a gift attribute. Latex allergy conflicts with latex gloves. "No lithium batteries" conflicts with lithium-battery products. Incompatible gifts must be replaced with a compatible alternative from the same interest area.

## NP-GIFT-02 Duplicates
Never deliver the same gift twice to the same recipient in one mission, and never repeat a gift already delivered in a previous mission. Delivery history is held in shared memory.

## NP-CTX-01 Context authority
When two agents disagree about the same fact, the agent that owns the domain wins: Weather Intelligence owns weather, Sleigh Logistics owns routes, Workshop Operations owns inventory, Gift Intelligence owns recipients, Reindeer Operations owns reindeer, and Santa Commander owns doctrine and decisions. Without an owner, the newer version wins. The losing value is kept, marked superseded, for audit.

## NP-AUD-01 Audit standard
Every command decision must cite the memories or knowledge that influenced it, list the rejected alternatives, and be reflected in the final route plan. The Audit & Compliance agent publishes a mission audit report as a datapack artifact.

## NP-RES-01 Degraded operations
If an agent fails after its retries, the mission continues in degraded mode using the last known context in shared memory. Degraded operation is always logged and never silently replaced with invented data.
