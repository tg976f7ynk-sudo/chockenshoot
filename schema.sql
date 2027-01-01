CREATE TABLE IF NOT EXISTS spieler (
  id TEXT PRIMARY KEY,          -- geheime Zufalls-ID aus dem Browser, wird nie ausgeliefert
  name TEXT NOT NULL,
  level INTEGER NOT NULL,
  punkte INTEGER NOT NULL,
  stand INTEGER NOT NULL        -- Zeitpunkt der letzten Verbesserung
);
CREATE INDEX IF NOT EXISTS rang ON spieler (level DESC, punkte DESC, stand ASC);
CREATE TABLE IF NOT EXISTS letztes (      -- eine einzige Zeile: wann zuletzt gespielt wurde, nicht von wem
  id INTEGER PRIMARY KEY CHECK (id = 1),
  zeit INTEGER NOT NULL
);
