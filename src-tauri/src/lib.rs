// The desktop app: the same planner as contourandgable.com, in its own window, with what a
// browser can't do. Every command here is called from src/desktop/bridge.ts.
//
// - Files straight into folders: projects into the projects folder, everything else (PDFs, DXFs,
//   models, prints) into the exports folder, with no save prompt (write_file). The copy of a
//   project kept there as you work never replaces another project's (./kept.rs), and an older
//   copy is taken on under its newer name (rename_file).
// - Files read straight from disk, however big (read_file), and the projects folder listed
//   (list_files).
// - A print sent straight to the slicer (find_slicers, open_with).
// - Folder and app pickers, their titles and kinds of file decided here (./pick.rs), and "Show in
//   folder".
// - Closing the window or quitting waits (a few seconds at most) while the page writes what it
//   was waiting to write, the project's file in the projects folder too (./closing.rs). Not when
//   a Mac ends the app itself: Quit from the Dock, logging out, shutting down.
//
// Which paths and programs those commands take is decided here, not by the page (./allow.rs):
// the app's own folders, and what the person picked in the computer's own pickers. The window's
// Content-Security-Policy (tauri.conf.json) is the website's (public/_headers) without what the
// desktop app never loads (the analytics beacon, and the Turnstile bot check, which its sign-in
// leaves to the browser), plus Tauri's IPC and the cloud's address; Tauri is told not to add
// nonces to style-src, which would turn off the inline styles the 3D view and the plan set.

mod allow;
mod closing;
mod kept;
mod pick;

use allow::Allowed;
use closing::{Closing, Hold};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::time::UNIX_EPOCH;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{Emitter, Manager};
use tauri_plugin_dialog::DialogExt;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Info {
    version: String,
    os: String,
    projects_dir: String,
    exports_dir: String,
}

/// The app's version, the computer's system, and the folders it uses until the person picks others:
/// Documents/Contour and Gable/Projects and …/Exports.
#[tauri::command]
fn desktop_info(app: tauri::AppHandle) -> Result<Info, String> {
    let root = app_root(&app)?;
    Ok(Info {
        version: app.package_info().version.to_string(),
        os: std::env::consts::OS.to_string(),
        projects_dir: root.join("Projects").display().to_string(),
        exports_dir: root.join("Exports").display().to_string(),
    })
}

/// Documents/Contour and Gable: the app's own folder, with Projects and Exports in it.
fn app_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let docs = app
        .path()
        .document_dir()
        .or_else(|_| app.path().home_dir())
        .map_err(|e| e.to_string())?;
    Ok(docs.join("Contour and Gable"))
}

/// What the commands may touch (./allow.rs), and the file the picked folders and apps are kept in.
struct Guard {
    allowed: Mutex<Allowed>,
    store: Option<PathBuf>,
    /// No store yet: this is the first run that keeps one, so the settings an older version kept
    /// in the page may be taken on, once (adopt_settings).
    fresh: Mutex<bool>,
}

impl Guard {
    fn load(app: &tauri::AppHandle) -> Guard {
        let roots = app_root(app).map(|r| vec![r]).unwrap_or_default();
        let mut allowed = Allowed::with_roots(roots);
        let store = app.path().app_config_dir().ok().map(|d| d.join("allowed.txt"));
        let text = store.as_ref().and_then(|f| fs::read_to_string(f).ok());
        let fresh = text.is_none();
        if let Some(t) = text {
            allowed.read_text(&t);
        }
        Guard { allowed: Mutex::new(allowed), store, fresh: Mutex::new(fresh) }
    }

    fn with<T>(&self, f: impl FnOnce(&mut Allowed) -> T) -> T {
        let mut a = self.allowed.lock().unwrap_or_else(|e| e.into_inner());
        f(&mut a)
    }

    /// Keep the picked folders and apps for next time.
    fn save(&self) {
        *self.fresh.lock().unwrap_or_else(|e| e.into_inner()) = false;
        let Some(file) = &self.store else { return };
        let text = self.with(|a| a.to_text());
        if let Some(dir) = file.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let _ = fs::write(file, text);
    }
}

const NOT_HERE: &str = "That isn’t in one of the app’s folders, or one you picked.";

/// write_file's answer when the file is another project's kept copy (src/desktop/bridge.ts has the same words).
const KEPT_FOR_ANOTHER: &str = "That file is the copy of another project.";

/// %XX in a header value back to what it was (file names travel percent-encoded).
fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// A file name with nothing in it that could reach outside its folder or upset a file system.
fn safe_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            c if c.is_control() => '-',
            c => c,
        })
        .collect();
    // Any mix of spaces and dots at the ends goes: Windows drops them from a name, so "x.exe ."
    // would be saved as x.exe.
    let trimmed = cleaned.trim_matches(|c: char| c == '.' || c.is_whitespace()).to_string();
    if trimmed.is_empty() {
        "file".to_string()
    } else {
        trimmed
    }
}

/// Write a file into a folder (made if need be), replacing one of the same name. The bytes come
/// raw, the folder and name in the x-dir and x-name headers. Written beside it first and then
/// moved into place, so a crash never leaves half a file. Returns where it went. With x-owner (a
/// project's id) it is that project's kept copy, and a file there that says it is another
/// project's is left as it is (KEPT_FOR_ANOTHER).
#[tauri::command]
async fn write_file(guard: tauri::State<'_, Guard>, request: Request<'_>) -> Result<String, String> {
    let header = |k: &str| -> Result<String, String> {
        request
            .headers()
            .get(k)
            .and_then(|v| v.to_str().ok())
            .map(percent_decode)
            .ok_or_else(|| format!("missing {k}"))
    };
    let dir = PathBuf::from(header("x-dir")?);
    let name = safe_name(&header("x-name")?);
    let owner = header("x-owner").ok().filter(|o| !o.is_empty());
    if !guard.with(|a| a.writable(&dir, &name)) {
        return Err(if allow::name_ok(&name) { NOT_HERE.into() } else { format!("{name} is a kind of file the app doesn’t save.") });
    }
    if owner.as_deref().is_some_and(|me| !kept::may_keep(&dir.join(&name), me)) {
        return Err(KEPT_FOR_ANOTHER.into());
    }
    let data = match request.body() {
        InvokeBody::Raw(b) => b.clone(),
        InvokeBody::Json(v) => v.as_str().map(|s| s.as_bytes().to_vec()).unwrap_or_default(),
    };
    fs::create_dir_all(&dir).map_err(|e| format!("Couldn’t make the folder {}: {e}", dir.display()))?;
    let path = dir.join(&name);
    let tmp = dir.join(format!(".{name}.saving"));
    fs::write(&tmp, &data).map_err(|e| format!("Couldn’t save {}: {e}", path.display()))?;
    fs::rename(&tmp, &path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("Couldn’t save {}: {e}", path.display())
    })?;
    Ok(path.display().to_string())
}

/// Rename a project file in a folder: an older kept copy of a project, taken on under its newer
/// name. Never replaces a file (refused if one of the new name is there) and never moves a link.
#[tauri::command]
async fn rename_file(guard: tauri::State<'_, Guard>, dir: String, from: String, to: String) -> Result<String, String> {
    let dir = PathBuf::from(dir);
    let (from, to) = (safe_name(&from), safe_name(&to));
    if !kept::is_project_file(&from) || !kept::is_project_file(&to) {
        return Err("Only project files are renamed.".into());
    }
    if !guard.with(|a| a.writable(&dir, &from) && a.writable(&dir, &to)) {
        return Err(NOT_HERE.into());
    }
    let new = dir.join(&to);
    kept::rename_new(&dir.join(&from), &new).map_err(|e| format!("Couldn’t rename {from}: {e}"))?;
    Ok(new.display().to_string())
}

/// A file's bytes, straight from disk, however big.
#[tauri::command]
async fn read_file(guard: tauri::State<'_, Guard>, path: String) -> Result<Response, String> {
    if !guard.with(|a| a.readable(Path::new(&path))) {
        return Err(NOT_HERE.into());
    }
    fs::read(&path)
        .map(Response::new)
        .map_err(|e| format!("Couldn’t read {path}: {e}"))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Listed {
    name: String,
    path: String,
    modified: u64,
    size: u64,
}

/// The files in a folder whose names end with `ending`, newest first. An empty list if there's no folder yet.
#[tauri::command]
async fn list_files(guard: tauri::State<'_, Guard>, dir: String, ending: String) -> Result<Vec<Listed>, String> {
    if !guard.with(|a| a.in_folders(Path::new(&dir))) {
        return Err(NOT_HERE.into());
    }
    let Ok(read) = fs::read_dir(&dir) else {
        return Ok(vec![]);
    };
    let end = ending.to_lowercase();
    let mut out: Vec<Listed> = read
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') || !name.to_lowercase().ends_with(&end) {
                return None;
            }
            let meta = e.metadata().ok()?;
            if !meta.is_file() {
                return None;
            }
            let modified = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            Some(Listed { name, path: e.path().display().to_string(), modified, size: meta.len() })
        })
        .collect();
    out.sort_by(|a, b| b.modified.cmp(&a.modified));
    Ok(out)
}

/// A picker asked for that the app doesn't have (./pick.rs).
const NO_PICKER: &str = "The app has no picker for that.";

/// Pick the "projects" or "exports" folder, starting in `start`.
#[tauri::command]
async fn pick_folder(app: tauri::AppHandle, guard: tauri::State<'_, Guard>, what: String, start: Option<String>) -> Result<Option<String>, String> {
    let title = pick::folder_title(&what).ok_or(NO_PICKER)?;
    let mut d = app.dialog().file().set_title(title);
    if let Some(s) = start.filter(|s| Path::new(s).exists()) {
        d = d.set_directory(s);
    }
    let picked = d.blocking_pick_folder().and_then(|p| p.into_path().ok());
    if let Some(p) = &picked {
        guard.with(|a| a.add_folder(p));
        guard.save();
    }
    Ok(picked.map(|p| p.display().to_string()))
}

/// Pick a file, starting in `start`: "any", "survey" or "plan" is a file to read, this run; "slicer"
/// is a program to send prints to (kept between runs).
#[tauri::command]
async fn pick_file(app: tauri::AppHandle, guard: tauri::State<'_, Guard>, what: String, start: Option<String>) -> Result<Option<String>, String> {
    let picker = pick::file_picker(&what).ok_or(NO_PICKER)?;
    let mut d = app.dialog().file().set_title(picker.title);
    for (name, endings) in picker.kinds {
        d = d.add_filter(*name, endings);
    }
    if let Some(s) = picker.start.map(String::from).or(start).filter(|s| Path::new(s).exists()) {
        d = d.set_directory(s);
    }
    let picked = d.blocking_pick_file().and_then(|p| p.into_path().ok());
    if let Some(p) = &picked {
        if picker.app {
            guard.with(|a| a.apps.insert(p.display().to_string()));
            guard.save();
        } else {
            guard.with(|a| a.add_file(p));
        }
    }
    Ok(picked.map(|p| p.display().to_string()))
}

/// Show a file in Finder, Explorer or the file manager: one in the app's folders or one picked.
/// `folder`: it is a folder the app saves in, made now if nothing has been saved there yet.
#[tauri::command]
async fn reveal(guard: tauri::State<'_, Guard>, path: String, folder: Option<bool>) -> Result<(), String> {
    let p = Path::new(&path);
    if !guard.with(|a| a.readable(p)) {
        return Err(NOT_HERE.into());
    }
    if folder == Some(true) && guard.with(|a| a.in_folders(p)) {
        fs::create_dir_all(p).map_err(|e| format!("Couldn’t make the folder {path}: {e}"))?;
    }
    if !p.exists() {
        return Err("It isn’t there any more. It may have been moved, renamed or deleted.".into());
    }
    tauri_plugin_opener::reveal_item_in_dir(&path).map_err(|e| e.to_string())
}

/// Open a file with the computer's own app for it.
#[tauri::command]
async fn open_default(guard: tauri::State<'_, Guard>, path: String) -> Result<(), String> {
    if !guard.with(|a| a.openable(Path::new(&path))) {
        return Err(NOT_HERE.into());
    }
    tauri_plugin_opener::open_path(&path, None::<&str>).map_err(|e| e.to_string())
}

/// Whether a web address may be opened in the browser: https only, nothing odd in it.
fn web_url_ok(url: &str) -> bool {
    url.len() <= 2000
        && url.starts_with("https://")
        && url.len() > "https://".len()
        && !url.chars().any(|c| c.is_whitespace() || c.is_control())
}

/// Open a web page in the computer's browser (to sign in to the cloud).
#[tauri::command]
async fn open_url(url: String) -> Result<(), String> {
    if !web_url_ok(&url) {
        return Err("Only https web addresses can be opened.".into());
    }
    tauri_plugin_opener::open_url(&url, None::<&str>).map_err(|e| e.to_string())
}

#[derive(Serialize, Clone)]
struct Slicer {
    name: String,
    path: String,
}

/// Slicers by the names their apps and programs go by, and what to call each.
const SLICERS: &[(&str, &[&str])] = &[
    ("OrcaSlicer", &["orcaslicer", "orca-slicer"]),
    ("PrusaSlicer", &["prusaslicer", "prusa-slicer"]),
    ("Bambu Studio", &["bambustudio", "bambu studio", "bambu-studio"]),
    ("ElegooSlicer", &["elegooslicer", "elegoo slicer", "elegoo-slicer"]),
    ("Creality Print", &["crealityprint", "creality print", "creality-print"]),
    ("UltiMaker Cura", &["ultimaker-cura", "ultimaker cura", "cura"]),
    ("SuperSlicer", &["superslicer"]),
    ("Anycubic Slicer Next", &["anycubicslicernext", "anycubic slicer next", "anycubicslicer"]),
    ("FlashPrint", &["flashprint"]),
    ("Snapmaker Orca", &["snapmaker_orca", "snapmaker orca"]),
];

/// Which slicer a file or app name is, if it's one.
fn slicer_named(file: &str) -> Option<&'static str> {
    let n = file.to_lowercase();
    let stem = n.trim_end_matches(".exe").trim_end_matches(".app").trim_end_matches(".appimage");
    SLICERS
        .iter()
        .find(|(_, keys)| keys.iter().any(|k| stem == *k || stem.starts_with(&format!("{k} ")) || stem.starts_with(&format!("{k}-")) || stem.starts_with(&format!("{k}_"))))
        .map(|(name, _)| *name)
}

fn push(found: &mut Vec<Slicer>, name: &str, path: PathBuf) {
    let p = path.display().to_string();
    if !found.iter().any(|s| s.path == p || s.name == name) {
        found.push(Slicer { name: name.to_string(), path: p });
    }
}

/// Look `depth` folders down from `dir` for slicer programs (Windows .exe) or apps (macOS .app).
fn scan(dir: &Path, depth: u32, found: &mut Vec<Slicer>) {
    let Ok(read) = fs::read_dir(dir) else { return };
    for e in read.flatten() {
        let path = e.path();
        let name = e.file_name().to_string_lossy().into_owned();
        let lower = name.to_lowercase();
        let is_app = lower.ends_with(".app");
        let is_exe = lower.ends_with(".exe") || lower.ends_with(".appimage");
        if is_app || is_exe {
            // Cura's folder holds helpers (CuraEngine.exe); only the app itself counts.
            if lower.contains("engine") || lower.contains("uninst") || lower.contains("console") {
                continue;
            }
            if let Some(s) = slicer_named(&name) {
                push(found, s, path);
            }
        } else if depth > 0 && path.is_dir() {
            scan(&path, depth - 1, found);
        }
    }
}

/// The slicers this computer has, where they're usually installed. Each may be sent prints, this run.
#[tauri::command]
async fn find_slicers(guard: tauri::State<'_, Guard>) -> Result<Vec<Slicer>, String> {
    let found = scan_slicers();
    guard.with(|a| a.found.extend(found.iter().map(|s| s.path.clone())));
    Ok(found)
}

fn scan_slicers() -> Vec<Slicer> {
    let mut found = vec![];
    let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")).map(PathBuf::from);
    if cfg!(target_os = "macos") {
        scan(Path::new("/Applications"), 1, &mut found);
        if let Some(h) = &home {
            scan(&h.join("Applications"), 1, &mut found);
        }
    } else if cfg!(target_os = "windows") {
        for var in ["ProgramFiles", "ProgramFiles(x86)", "ProgramW6432"] {
            if let Some(d) = std::env::var_os(var) {
                scan(Path::new(&d), 2, &mut found);
            }
        }
        if let Some(d) = std::env::var_os("LOCALAPPDATA") {
            scan(&Path::new(&d).join("Programs"), 2, &mut found);
        }
    } else {
        // Programs on the PATH, AppImages in the usual places, and Flatpaks.
        if let Some(path) = std::env::var_os("PATH") {
            for d in std::env::split_paths(&path) {
                let Ok(read) = fs::read_dir(&d) else { continue };
                for e in read.flatten() {
                    if let Some(s) = slicer_named(&e.file_name().to_string_lossy()) {
                        push(&mut found, s, e.path());
                    }
                }
            }
        }
        if let Some(h) = &home {
            for d in ["Applications", "Downloads", ".local/bin", "AppImages"] {
                scan(&h.join(d), 0, &mut found);
            }
        }
        const FLATPAKS: &[(&str, &str)] = &[
            ("OrcaSlicer", "io.github.softfever.OrcaSlicer"),
            ("PrusaSlicer", "com.prusa3d.PrusaSlicer"),
            ("Bambu Studio", "com.bambulab.BambuStudio"),
            ("UltiMaker Cura", "com.ultimaker.cura"),
            ("SuperSlicer", "com.superslicer.SuperSlicer"),
        ];
        for (name, id) in FLATPAKS {
            let system = Path::new("/var/lib/flatpak/app").join(id);
            let user = home.as_ref().map(|h| h.join(".local/share/flatpak/app").join(id));
            if system.exists() || user.map(|u| u.exists()).unwrap_or(false) {
                push(&mut found, name, PathBuf::from(format!("flatpak:{id}")));
            }
        }
    }
    found
}

/// The slicer chosen was there once, and isn't now.
const SLICER_GONE: &str = "It isn’t on this computer any more. Choose another from the Slicer list.";

/// Open `file` in the app at `app` (a slicer): a macOS .app, a program, or "flatpak:<id>".
#[tauri::command]
async fn open_with(guard: tauri::State<'_, Guard>, app: String, file: String) -> Result<(), String> {
    if !guard.with(|a| a.printable(Path::new(&file))) {
        return Err(NOT_HERE.into());
    }
    // Not picked, and not found yet this run: look again (the app may have been installed since).
    if !guard.with(|a| a.app_ok(&app)) {
        let found = scan_slicers();
        guard.with(|a| a.found.extend(found.into_iter().map(|s| s.path)));
        if !guard.with(|a| a.app_ok(&app)) {
            return Err("That isn’t a slicer the app found or you picked. Choose it again from the Slicer list.".into());
        }
    }
    let mut cmd = if let Some(id) = app.strip_prefix("flatpak:") {
        // `flatpak run` lasts as long as the slicer does, so whether it's still there is asked first.
        if !Command::new("flatpak").args(["info", id]).output().is_ok_and(|o| o.status.success()) {
            return Err(SLICER_GONE.into());
        }
        let mut c = Command::new("flatpak");
        c.args(["run", "--file-forwarding", id, "@@", &file, "@@"]);
        c
    } else if cfg!(target_os = "macos") && app.to_lowercase().ends_with(".app") {
        if !Path::new(&app).exists() {
            return Err(SLICER_GONE.into());
        }
        // `open` ends once the slicer has started, or says why it couldn't.
        let out = Command::new("open").arg("-a").arg(&app).arg(&file).output().map_err(|e| format!("Couldn’t open {app}: {e}"))?;
        if !out.status.success() {
            return Err(format!("Couldn’t open {app}: {}", String::from_utf8_lossy(&out.stderr).trim()));
        }
        return Ok(());
    } else {
        let mut c = Command::new(&app);
        c.arg(&file);
        c
    };
    cmd.spawn().map(|_| ()).map_err(|e| format!("Couldn’t open {app}: {e}"))
}

/// The first run of a version that keeps its own list: take on the folders and slicer an older
/// version kept in the page's settings, so they go on working. Once only; after that, only the
/// pickers add to the list. Versions before the list are still installed and update straight to
/// this one, so it stays until none is left.
#[tauri::command]
async fn adopt_settings(guard: tauri::State<'_, Guard>, folders: Vec<String>, slicer: Option<String>) -> Result<bool, String> {
    if !*guard.fresh.lock().unwrap_or_else(|e| e.into_inner()) {
        return Ok(false);
    }
    guard.with(|a| {
        for f in folders.iter().take(4) {
            a.add_folder(Path::new(f));
        }
        if let Some(s) = slicer.filter(|s| !s.is_empty()) {
            a.apps.insert(s);
        }
    });
    guard.save();
    Ok(true)
}

/// What the page hears when the window is to close or the app to quit (src/desktop/bridge.ts):
/// write what's waiting, then say so with ready_to_close.
const CLOSING_EVENT: &str = "app-closing";

/// A close or quit asked for: true to hold it while the page writes what it was waiting to write.
/// The page is asked the first time; the app closes when it's done, or after CLOSE_WAIT.
fn hold_close(app: &tauri::AppHandle) -> bool {
    let state = app.state::<Closing>();
    match state.request() {
        Hold::Go => false,
        Hold::Wait => true,
        Hold::Ask => {
            if app.emit(CLOSING_EVENT, ()).is_err() {
                // The page can't be asked: close now.
                state.finish();
                return false;
            }
            let app = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(closing::CLOSE_WAIT);
                close_now(&app);
            });
            true
        }
    }
}

/// The page is done (or the wait is over): the app closes, once.
fn close_now(app: &tauri::AppHandle) {
    if app.state::<Closing>().finish() {
        app.exit(0);
    }
}

/// The page has written what it was waiting to write: close now. Does nothing unless it was asked.
#[tauri::command]
fn ready_to_close(app: tauri::AppHandle) {
    close_now(&app);
}

/// The Mac menu's Quit, by the name its event goes by.
#[cfg(target_os = "macos")]
const QUIT: &str = "quit-when-saved";

/// The usual Mac menu with a Quit (Cmd+Q) of the app's own. The usual one tells macOS to end the
/// app there and then, and Tauri hears of it too late to hold; this one asks hold_close first.
#[cfg(target_os = "macos")]
fn mac_menu(app: &tauri::AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem};
    let menu = Menu::default(app)?;
    // The first menu is the app's own, and Quit is the last thing in it.
    if let Some(first) = menu.items()?.first().and_then(|m| m.as_submenu()) {
        let n = first.items()?.len();
        if n > 0 {
            first.remove_at(n - 1)?;
        }
        let name = format!("Quit {}", app.package_info().name);
        first.append(&MenuItem::with_id(app, QUIT, name, true, Some("Cmd+Q"))?)?;
    }
    Ok(menu)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.menu(mac_menu).on_menu_event(|app, event| {
        if event.id() == QUIT && !hold_close(app) {
            app.exit(0);
        }
    });
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        // Check for updates (src/desktop/updates.ts): the new version is checked against the
        // key in tauri.conf.json before it's installed, then the app restarts.
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(Closing::default())
        .setup(|app| {
            let guard = Guard::load(app.handle());
            app.manage(guard);
            Ok(())
        })
        // Closing the window waits for the page first (hold_close).
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if hold_close(window.app_handle()) {
                    api.prevent_close();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            adopt_settings,
            desktop_info,
            write_file,
            rename_file,
            read_file,
            list_files,
            pick_folder,
            pick_file,
            reveal,
            open_default,
            open_url,
            find_slicers,
            open_with,
            ready_to_close
        ])
        .build(tauri::generate_context!())
        .expect("error while running Contour and Gable")
        // Anything else that ends the app through Tauri waits for the page too, while its window
        // is there to ask. The app's own exit, once the page is done, has a code and goes ahead.
        // On a Mac, Quit in the menu (Cmd+Q) is mac_menu's; Quit from the Dock, and logging out or
        // shutting down, end the app without asking, and Tauri has no way yet to hold those.
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { code: None, api, .. } = &event {
                if app.get_webview_window("main").is_some() && hold_close(app) {
                    api.prevent_exit();
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opens_only_https_pages() {
        assert!(web_url_ok("https://contourandgable.com/?app-link=K7QX-3MPA"));
        assert!(!web_url_ok("http://contourandgable.com/"));
        assert!(!web_url_ok("file:///etc/passwd"));
        assert!(!web_url_ok("https://"));
        assert!(!web_url_ok("https://a.example/ b"));
        assert!(!web_url_ok("javascript:alert(1)"));
    }

    #[test]
    fn names_slicers() {
        assert_eq!(slicer_named("OrcaSlicer.app"), Some("OrcaSlicer"));
        assert_eq!(slicer_named("orca-slicer.exe"), Some("OrcaSlicer"));
        assert_eq!(slicer_named("UltiMaker-Cura.exe"), Some("UltiMaker Cura"));
        assert_eq!(slicer_named("UltiMaker Cura.app"), Some("UltiMaker Cura"));
        assert_eq!(slicer_named("ElegooSlicer.exe"), Some("ElegooSlicer"));
        assert_eq!(slicer_named("Bambu Studio.app"), Some("Bambu Studio"));
        assert_eq!(slicer_named("PrusaSlicer-2.9.2+linux-x64.AppImage"), Some("PrusaSlicer"));
        assert_eq!(slicer_named("CuraEngine.exe"), None);
        assert_eq!(slicer_named("notepad.exe"), None);
    }

    #[test]
    fn keeps_names_in_their_folder() {
        assert_eq!(safe_name("../../etc/passwd"), "-..-etc-passwd");
        assert_eq!(safe_name("My house.project.json"), "My house.project.json");
        assert_eq!(safe_name("a:b?.3mf"), "a-b-.3mf");
        assert_eq!(safe_name("..."), "file");
        assert_eq!(safe_name(" . "), "file");
        // Windows drops spaces and dots from the end of a name, so they go here, before the kind is checked.
        assert_eq!(safe_name("x.exe ."), "x.exe");
        assert_eq!(safe_name("Plans.pdf.exe . ."), "Plans.pdf.exe");
        assert!(!allow::name_ok(&safe_name("Plans.pdf.exe .")));
        assert_eq!(safe_name("plans.pdf "), "plans.pdf");
    }

    #[test]
    fn decodes_names() {
        assert_eq!(percent_decode("My%20house%E2%80%99s.3mf"), "My house’s.3mf");
        assert_eq!(percent_decode("100%"), "100%");
    }
}
