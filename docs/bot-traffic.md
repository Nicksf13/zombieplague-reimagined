# Allied passage negotiation

One `BotTrafficManager` belongs to the server bot controller. A blocked bot can
request passage from another living managed bot on the same team. Human players,
opponents, frozen/airborne bots, ladders, water and active cooperative boosts are
not controlled by this handshake. It sends no player chat messages.

For head-on requests the lower saved identity has priority if the other bot can
park safely. If only the first bot has room to park, it yields and the other
passes. A bot following a leader in the same direction waits for it to clear
the passage. Each participant belongs to at most one reservation,
preventing reciprocal priority changes and multi-bot request cycles.

The negotiation uses the next navigation waypoint when available. A local
avoidance step can briefly point away from the intended passage. When the
navigation controller supplies an alignment point and a crossing entry, a
parking candidate must clear both segments. The check includes both player
hulls and the parking arrival tolerance.

The yielder first searches for supported side space, then for a wider section up
to 128 units behind its approach. A two-leg retreat/side move avoids cutting
diagonally through a wall or off a narrow beam. Every leg requires floor support
and full hull clearance. The passer waits until the yielder reaches its parking
point, then resumes. The yielder waits until the passer is beyond it by a hull
width plus sixteen units. If no safe parking space exists, ordinary waiting and
navigation remain in effect; collision is never disabled.

While the yielder parks, progress means getting closer to its next waypoint.
Once it parks, progress means that the passer advances along the passage.
Reservations end after three seconds without progress or twelve seconds overall.
Both bots wait two seconds before retrying an expired reservation. Death,
role/scope changes, removal, freeze and AI shutdown also clear reservations.

Yield movement is paced at 48 units/s and passes through the precision motor's
per-command safety and braking checks. Locomotion trials are cancelled for
negotiated motion, so yielding cannot teach a failed tactical retreat or a
permanent passage failure. Normal navigation resumes after release. The existing
unreachable-path logic still handles routes that genuinely cannot be traversed.

Simulated regressions cover priority, reciprocal and three-bot requests, narrow
beams with a wider bay, changing support, following traffic and lifecycle cleanup.
Actual crowd contact and throughput require validation in Garry's Mod.
