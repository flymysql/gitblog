CREATE TABLE IF NOT EXISTS metadata (
  id INTEGER PRIMARY KEY CHECK(id=1), baseline_at TEXT NOT NULL, tracking_since TEXT
);
CREATE TABLE IF NOT EXISTS site (
  id INTEGER PRIMARY KEY CHECK(id=1),
  pv INTEGER NOT NULL CHECK(pv>=0), uv INTEGER NOT NULL CHECK(uv>=0)
);
CREATE TABLE IF NOT EXISTS pages (
  path TEXT PRIMARY KEY, slug TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '',
  pv INTEGER NOT NULL CHECK(pv>=0), last_at INTEGER NOT NULL DEFAULT 0,
  historical INTEGER NOT NULL DEFAULT 0 CHECK(historical IN (0,1))
);
CREATE TABLE IF NOT EXISTS visitors (
  actor TEXT PRIMARY KEY, first_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS daily_visitors (
  day TEXT NOT NULL, actor TEXT NOT NULL, PRIMARY KEY(day,actor)
);
CREATE TABLE IF NOT EXISTS daily (
  day TEXT PRIMARY KEY, pv INTEGER NOT NULL DEFAULT 0, uv INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS daily_pages (
  day TEXT NOT NULL, path TEXT NOT NULL, pv INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(day,path)
);
CREATE TABLE IF NOT EXISTS actor_daily (
  day TEXT NOT NULL, actor TEXT NOT NULL, hits INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day,actor)
);
CREATE TABLE IF NOT EXISTS hit_marks (
  actor TEXT NOT NULL, path TEXT NOT NULL, hit_at INTEGER NOT NULL, day TEXT NOT NULL,
  PRIMARY KEY(actor,path)
);
CREATE INDEX IF NOT EXISTS hit_marks_time ON hit_marks(hit_at);
CREATE INDEX IF NOT EXISTS daily_visitors_day ON daily_visitors(day);
-- A successful insert/update is one counted hit, including concurrent duplicate requests.
-- The entire trigger chain executes as a single atomic D1 statement.
CREATE TRIGGER IF NOT EXISTS first_visitor AFTER INSERT ON visitors BEGIN
  UPDATE site SET uv=uv+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS first_daily_visitor AFTER INSERT ON daily_visitors BEGIN
  INSERT INTO daily(day,pv,uv) VALUES(NEW.day,0,1)
  ON CONFLICT(day) DO UPDATE SET uv=uv+1;
END;
CREATE TRIGGER IF NOT EXISTS counted_hit_insert AFTER INSERT ON hit_marks BEGIN
  INSERT INTO pages(path,pv,last_at) VALUES(NEW.path,1,NEW.hit_at)
  ON CONFLICT(path) DO UPDATE SET pv=pv+1,last_at=NEW.hit_at;
  UPDATE site SET pv=pv+1 WHERE id=1;
  INSERT OR IGNORE INTO visitors(actor,first_at) VALUES(NEW.actor,NEW.hit_at);
  INSERT INTO daily(day,pv,uv) VALUES(NEW.day,1,0)
  ON CONFLICT(day) DO UPDATE SET pv=pv+1;
  INSERT OR IGNORE INTO daily_visitors(day,actor) VALUES(NEW.day,NEW.actor);
  INSERT INTO daily_pages(day,path,pv) VALUES(NEW.day,NEW.path,1)
  ON CONFLICT(day,path) DO UPDATE SET pv=pv+1;
  INSERT INTO actor_daily(day,actor,hits) VALUES(NEW.day,NEW.actor,1)
  ON CONFLICT(day,actor) DO UPDATE SET hits=hits+1;
  UPDATE metadata SET tracking_since=COALESCE(tracking_since,NEW.day) WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS counted_hit_update AFTER UPDATE ON hit_marks BEGIN
  INSERT INTO pages(path,pv,last_at) VALUES(NEW.path,1,NEW.hit_at)
  ON CONFLICT(path) DO UPDATE SET pv=pv+1,last_at=NEW.hit_at;
  UPDATE site SET pv=pv+1 WHERE id=1;
  INSERT OR IGNORE INTO visitors(actor,first_at) VALUES(NEW.actor,NEW.hit_at);
  INSERT INTO daily(day,pv,uv) VALUES(NEW.day,1,0)
  ON CONFLICT(day) DO UPDATE SET pv=pv+1;
  INSERT OR IGNORE INTO daily_visitors(day,actor) VALUES(NEW.day,NEW.actor);
  INSERT INTO daily_pages(day,path,pv) VALUES(NEW.day,NEW.path,1)
  ON CONFLICT(day,path) DO UPDATE SET pv=pv+1;
  INSERT INTO actor_daily(day,actor,hits) VALUES(NEW.day,NEW.actor,1)
  ON CONFLICT(day,actor) DO UPDATE SET hits=hits+1;
  UPDATE metadata SET tracking_since=COALESCE(tracking_since,NEW.day) WHERE id=1;
END;
