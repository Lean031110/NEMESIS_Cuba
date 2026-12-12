-- A single policy governs both API and worker checkpoints. Worlds without
-- an override use the canonical 3/4 defaults; no historical rows are rewritten.
CREATE TABLE game_world_metabolism_policy (
  world_id text PRIMARY KEY REFERENCES game_world_clock(world_id),
  energy_decay_per_hour double precision NOT NULL CHECK (energy_decay_per_hour BETWEEN 0 AND 20),
  satiety_decay_per_hour double precision NOT NULL CHECK (satiety_decay_per_hour BETWEEN 0 AND 20)
);
