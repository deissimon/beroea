use rusqlite::{types::ValueRef, Connection, OpenFlags};
use serde_json::{Map, Number, Value};
use std::{collections::HashMap, path::{Path, PathBuf}, sync::Mutex};
use tauri::{Manager, State};

/// The Bible data is opened read-only; only the person's own database can be written to.
#[derive(Default)]
struct Databases(Mutex<HashMap<String, Mutex<Connection>>>);

fn read_only(path: &Path) -> rusqlite::Result<Connection> {
    let c = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)?;
    c.execute_batch("PRAGMA mmap_size=1073741824; PRAGMA cache_size=-32000; PRAGMA temp_store=MEMORY;")?;
    c.set_prepared_statement_cache_capacity(64);
    Ok(c)
}

fn run_query(c: &Connection, sql: &str, params: &[Value]) -> rusqlite::Result<Vec<Value>> {
    let mut st = c.prepare_cached(sql)?;
    let names: Vec<String> = st.column_names().iter().map(|s| s.to_string()).collect();
    let bound = params.iter().map(|v| -> Box<dyn rusqlite::ToSql> {
        match v {
            Value::Number(n) if n.is_i64() => Box::new(n.as_i64()),
            Value::Number(n) => Box::new(n.as_f64()),
            Value::String(s) => Box::new(s.clone()),
            Value::Bool(b) => Box::new(*b),
            _ => Box::new(rusqlite::types::Null),
        }
    });
    let mut rows = st.query(rusqlite::params_from_iter(bound))?;
    let mut out = Vec::new();
    while let Some(r) = rows.next()? {
        let mut m = Map::with_capacity(names.len());
        for (i, n) in names.iter().enumerate() {
            m.insert(n.clone(), match r.get_ref(i)? {
                ValueRef::Null | ValueRef::Blob(_) => Value::Null,
                ValueRef::Integer(x) => x.into(),
                ValueRef::Real(x) => Number::from_f64(x).map_or(Value::Null, Value::Number),
                ValueRef::Text(t) => String::from_utf8_lossy(t).into_owned().into(),
            });
        }
        out.push(Value::Object(m));
    }
    Ok(out)
}

/// Next to the program when installed, in data/dist while developing.
fn data_file(app: &tauri::AppHandle, name: &str) -> Option<PathBuf> {
    [app.path().app_data_dir().ok().map(|d| d.join(name)),
     app.path().resource_dir().ok().map(|d| d.join("data").join(name)),
     cfg!(debug_assertions).then(|| Path::new(env!("CARGO_MANIFEST_DIR")).join("../data/dist").join(name))]
        .into_iter().flatten().find(|p| p.exists())
}

/// Opens everything and says whether the library of commentaries is there.
#[tauri::command(async)]
fn open_databases(app: tauri::AppHandle, state: State<Databases>, schema: String) -> Result<bool, String> {
    let e = |x: rusqlite::Error| x.to_string();
    let mut dbs = state.0.lock().unwrap();
    let core = data_file(&app, "core.db").ok_or("core.db is missing")?;
    dbs.insert("core".into(), Mutex::new(read_only(&core).map_err(e)?));
    let library = data_file(&app, "library.db");
    if let Some(p) = &library { dbs.insert("library".into(), Mutex::new(read_only(p).map_err(e)?)); }
    let dir = app.path().app_data_dir().map_err(|x| x.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|x| x.to_string())?;
    let user = Connection::open(dir.join("user.db")).map_err(e)?;
    user.execute_batch(&format!("PRAGMA journal_mode=WAL; {schema}")).map_err(e)?;
    dbs.insert("user".into(), Mutex::new(user));
    Ok(library.is_some())
}

#[tauri::command(async)]
fn query(state: State<Databases>, db: String, sql: String, params: Vec<Value>) -> Result<Vec<Value>, String> {
    let dbs = state.0.lock().unwrap();
    let c = dbs.get(&db).ok_or_else(|| format!("{db} is not open"))?.lock().unwrap();
    run_query(&c, &sql, &params).map_err(|e| e.to_string())
}

/// Only files named beroea-sync-<device>.json are ever read or written in the shared folder.
fn is_ours(name: &str) -> bool {
    name.strip_prefix("beroea-sync-").and_then(|n| n.strip_suffix(".json"))
        .is_some_and(|d| !d.is_empty() && d.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()))
}

#[tauri::command(async)]
fn sync_read(dir: PathBuf) -> Result<Vec<(String, String)>, String> {
    let mut out = Vec::new();
    for f in std::fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten() {
        let name = f.file_name().to_string_lossy().into_owned();
        if is_ours(&name) { out.push((name, String::from_utf8_lossy(&std::fs::read(f.path()).map_err(|e| e.to_string())?).into_owned())); }
    }
    Ok(out)
}

#[tauri::command(async)]
fn sync_write(dir: PathBuf, name: String, text: String) -> Result<(), String> {
    if !is_ours(&name) { return Err("unexpected file name".into()); }
    // Written beside it and then renamed, so that nobody ever reads half a file
    let part = dir.join(format!(".{name}.part"));
    std::fs::write(&part, text).and_then(|_| std::fs::rename(&part, dir.join(&name))).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Databases::default())
        .invoke_handler(tauri::generate_handler![open_databases, query, sync_read, sync_write])
        .run(tauri::generate_context!())
        .expect("error while running Beroea");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn the_shared_folder_holds_only_our_files() {
        let dir = std::env::temp_dir().join(format!("beroea-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("private.txt"), "secret").unwrap();
        sync_write(dir.clone(), "beroea-sync-abc1.json".into(), "Größe".into()).unwrap();
        assert_eq!(sync_read(dir.clone()).unwrap(), vec![("beroea-sync-abc1.json".to_string(), "Größe".to_string())]);
        for bad in ["../x.json", "beroea-sync-../../x.json", "private.txt", "beroea-sync-.json"] { assert!(sync_write(dir.clone(), bad.into(), "x".into()).is_err()); }
        std::fs::remove_dir_all(&dir).unwrap();
    }
    #[test]
    fn values_come_back_as_json() {
        let c = Connection::open_in_memory().unwrap();
        c.execute_batch("CREATE TABLE t(a INT, b TEXT, c REAL); INSERT INTO t VALUES(1, 'χάρις', 1.5), (2, NULL, 2)").unwrap();
        let r = run_query(&c, "SELECT * FROM t WHERE a >= ? ORDER BY a", &[1.into()]).unwrap();
        assert_eq!(serde_json::to_string(&r).unwrap(), r#"[{"a":1,"b":"χάρις","c":1.5},{"a":2,"b":null,"c":2.0}]"#);
    }
    #[test]
    fn the_bible_cannot_be_written_to() {
        let p = std::env::temp_dir().join(format!("beroea-test-{}.db", std::process::id()));
        Connection::open(&p).unwrap().execute_batch("CREATE TABLE t(a)").unwrap();
        let c = read_only(&p).unwrap();
        assert!(run_query(&c, "INSERT INTO t VALUES(1)", &[]).is_err());
        drop(c); // Windows does not delete open files
        std::fs::remove_file(p).unwrap();
    }
}
