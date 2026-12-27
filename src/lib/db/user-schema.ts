// The person's own data. Kept in its own small file so that it can be copied, backed up and read by anything.
//
// The table "sync" gives every mark, note and ticked reading a name that is the same on all devices, and says when it
// last changed. Triggers keep it, so no other code has to think about it:
//   stamp  time of the last change in microseconds, the last three digits random, so that two devices hardly ever give
//          the same one; always later than the version the change was made on
//   past   the stamps of the shared versions this one builds on. A version missing there was made independently
//   shared 1 once this version has been written to the shared folder or came from it
//   gone   deleted. The entry stays, or another device would bring the note back
const NOW = "(CAST((julianday('now') - 2440587.5) * 86400000 AS INT) * 1000 + abs(random() % 1000))", NEXT = `max(${NOW}, stamp + 1 + abs(random() % 1000000)), past = CASE WHEN shared THEN past || ' ' || stamp ELSE past END, shared = 0`;
const track = (tb: 'mark' | 'note') => `
CREATE TRIGGER IF NOT EXISTS ${tb}_new AFTER INSERT ON ${tb} BEGIN INSERT INTO sync(uid, kind, row, stamp) VALUES(lower(hex(randomblob(12))), '${tb}', new.id, ${NOW}); END;
CREATE TRIGGER IF NOT EXISTS ${tb}_gone AFTER DELETE ON ${tb} BEGIN UPDATE sync SET gone = 1, row = NULL, stamp = ${NEXT} WHERE kind = '${tb}' AND row = old.id; END;`;
export const USER_SCHEMA = `
CREATE TABLE IF NOT EXISTS mark(id INTEGER PRIMARY KEY, a INT NOT NULL, z INT NOT NULL, color TEXT NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS note(id INTEGER PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'note', a INT, z INT, title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '', created TEXT DEFAULT CURRENT_TIMESTAMP, updated TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS plan(id TEXT NOT NULL, day INT NOT NULL, done TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(id, day));
CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS sync(uid TEXT PRIMARY KEY, kind TEXT NOT NULL, row INT, stamp INT NOT NULL, past TEXT NOT NULL DEFAULT '', shared INT NOT NULL DEFAULT 0, gone INT NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS mark_a ON mark(a);
CREATE INDEX IF NOT EXISTS note_a ON note(a);
CREATE INDEX IF NOT EXISTS sync_row ON sync(kind, row);
${track('mark')}
${track('note')}
CREATE TRIGGER IF NOT EXISTS note_edit AFTER UPDATE ON note WHEN old.title <> new.title OR old.body <> new.body OR old.tags <> new.tags OR old.kind <> new.kind OR old.a IS NOT new.a OR old.z IS NOT new.z
BEGIN UPDATE sync SET stamp = ${NEXT} WHERE kind = 'note' AND row = new.id; END;
CREATE TRIGGER IF NOT EXISTS plan_new AFTER INSERT ON plan BEGIN
  UPDATE sync SET gone = 0, stamp = ${NEXT} WHERE uid = 'plan ' || new.id || ' ' || new.day;
  INSERT INTO sync(uid, kind, stamp) SELECT 'plan ' || new.id || ' ' || new.day, 'plan', ${NOW} WHERE NOT EXISTS (SELECT 1 FROM sync WHERE uid = 'plan ' || new.id || ' ' || new.day);
END;
CREATE TRIGGER IF NOT EXISTS plan_gone AFTER DELETE ON plan BEGIN UPDATE sync SET gone = 1, stamp = ${NEXT} WHERE uid = 'plan ' || old.id || ' ' || old.day; END;
INSERT INTO sync(uid, kind, row, stamp) SELECT lower(hex(randomblob(12))), 'mark', id, ${NOW} FROM mark WHERE id NOT IN (SELECT row FROM sync WHERE kind = 'mark' AND row IS NOT NULL);
INSERT INTO sync(uid, kind, row, stamp) SELECT lower(hex(randomblob(12))), 'note', id, ${NOW} FROM note WHERE id NOT IN (SELECT row FROM sync WHERE kind = 'note' AND row IS NOT NULL);
INSERT INTO sync(uid, kind, stamp) SELECT 'plan ' || id || ' ' || day, 'plan', ${NOW} FROM plan WHERE 'plan ' || id || ' ' || day NOT IN (SELECT uid FROM sync);
`;
