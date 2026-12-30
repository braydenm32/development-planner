// What the desktop app's commands may touch on disk. The page asks for paths, and a page can be
// made to ask for anything (a bug, or a script that shouldn't be there), so the Rust side decides:
//
// - folders: the app's own (Documents/Contour and Gable and inside it), and any folder the person
//   picked in the computer's own folder picker. Kept between runs.
// - files: any file the person picked in the computer's own file picker, this run only.
// - apps: a slicer the person picked in the picker (kept between runs), or one the slicer scan
//   found on this computer.
//
// Opening a file in another app (the slicer, or the computer's own app for it) is only for the
// kinds of file the app makes, in its folders. Saving writes only the kinds of file the app makes.
//
// No Tauri in here, so the rules are tested on their own (`rustc --test src/allow.rs`).

use std::collections::BTreeSet;
use std::path::{Component, Path, PathBuf};

/// What the app opens in another app: prints and the drawings and models it makes.
const OPEN_KINDS: &[&str] = &["3mf", "stl", "obj", "pdf", "dxf", "ifc", "png", "jpg", "jpeg", "csv"];

/// What a slicer is sent: prints only.
const PRINT_KINDS: &[&str] = &["3mf", "stl", "obj"];

/// What saving writes: the kinds of file the app makes, and nothing else (so never a program, a
/// script or a shortcut that a double-click would run). A new kind of download goes here too:
/// src/desktop/__tests__/saveKinds.test.ts checks the app's own against this list.
const SAVE_KINDS: &[&str] = &["json", "pdf", "csv", "txt", "dxf", "png", "3mf", "stl", "zip", "glb", "dae", "ifc"];

/// A path made comparable: absolute, with `.` and `..` worked out. None if it isn't absolute or climbs above its root.
pub fn normal(p: &Path) -> Option<PathBuf> {
    if !p.is_absolute() {
        return None;
    }
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            Component::Prefix(_) | Component::RootDir => out.push(c.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                if !out.pop() || !out.has_root() {
                    return None;
                }
            }
            Component::Normal(s) => out.push(s),
        }
    }
    Some(out)
}

/// Names compare without case where the file system ignores it (Windows and macOS, usually).
fn same_name(a: &str, b: &str) -> bool {
    if cfg!(any(windows, target_os = "macos")) {
        a.to_lowercase() == b.to_lowercase()
    } else {
        a == b
    }
}

/// Whether `p` is `root` or inside it, component by component.
fn within(p: &Path, root: &Path) -> bool {
    let mut a = p.components();
    for r in root.components() {
        match a.next() {
            Some(c) if same_name(&c.as_os_str().to_string_lossy(), &r.as_os_str().to_string_lossy()) => {}
            _ => return false,
        }
    }
    true
}

/// `p` inside `root`, as written and, for the part of it already on disk, as it really is there
/// (so a link inside can't lead out).
fn inside(p: &Path, root: &Path) -> bool {
    let (Some(np), Some(nr)) = (normal(p), normal(root)) else { return false };
    if !within(&np, &nr) {
        return false;
    }
    let mut up = np;
    loop {
        if let Ok(real) = up.canonicalize() {
            // Nothing inside the root is on disk yet: nothing there can lead out.
            if !within(&up, &nr) {
                return true;
            }
            return nr.canonicalize().is_ok_and(|r| within(&real, &r));
        }
        if !up.pop() {
            return true;
        }
    }
}

/// A path with a `..` in it. The app never sends one (its paths come from its own folders, the
/// pickers and list_files), and after a link the computer goes up from where the link leads, not
/// from the link, so the path checked (with the dots worked out as text) isn't the one used.
fn climbs(p: &Path) -> bool {
    p.components().any(|c| matches!(c, Component::ParentDir))
}

fn kind(p: &Path) -> String {
    p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default()
}

/// Whether a file of this name may be saved: one of the kinds the app makes.
pub fn name_ok(name: &str) -> bool {
    SAVE_KINDS.contains(&kind(Path::new(name)).as_str())
}

#[derive(Default, Debug)]
pub struct Allowed {
    /// The app's own folders (not kept: worked out each run).
    pub roots: Vec<PathBuf>,
    /// Folders picked in the folder picker.
    pub folders: BTreeSet<PathBuf>,
    /// Slicers picked in the file picker.
    pub apps: BTreeSet<String>,
    /// Files picked in the file picker, this run.
    pub files: BTreeSet<PathBuf>,
    /// Slicers the scan found, this run.
    pub found: BTreeSet<String>,
}

impl Allowed {
    pub fn with_roots(roots: Vec<PathBuf>) -> Self {
        Allowed { roots, ..Default::default() }
    }

    /// A folder the person picked.
    pub fn add_folder(&mut self, p: &Path) {
        if let Some(n) = normal(p) {
            self.folders.insert(n);
        }
    }

    /// A file the person picked: readable this run.
    pub fn add_file(&mut self, p: &Path) {
        if let Some(n) = normal(p) {
            self.files.insert(n);
        }
    }

    /// Inside the app's folders or one the person picked, with no `..` on the way.
    pub fn in_folders(&self, p: &Path) -> bool {
        !climbs(p) && self.roots.iter().chain(self.folders.iter()).any(|r| inside(p, r))
    }

    pub fn readable(&self, p: &Path) -> bool {
        !climbs(p) && (self.in_folders(p) || normal(p).is_some_and(|n| self.files.contains(&n)))
    }

    /// A file may be saved into this folder.
    pub fn writable(&self, dir: &Path, name: &str) -> bool {
        name_ok(name) && self.in_folders(dir)
    }

    /// A file the computer's own app may open.
    pub fn openable(&self, p: &Path) -> bool {
        OPEN_KINDS.contains(&kind(p).as_str()) && self.in_folders(p)
    }

    /// A print a slicer may be sent.
    pub fn printable(&self, p: &Path) -> bool {
        PRINT_KINDS.contains(&kind(p).as_str()) && self.in_folders(p)
    }

    /// A slicer the person picked, or the scan found.
    pub fn app_ok(&self, app: &str) -> bool {
        self.apps.contains(app) || self.found.contains(app)
    }

    /// What's kept between runs, as lines: `folder\t<path>` and `app\t<path>`.
    pub fn to_text(&self) -> String {
        let mut s = String::from("# Contour and Gable: folders and apps picked in the computer's own pickers.\n");
        for f in &self.folders {
            s.push_str(&format!("folder\t{}\n", f.display()));
        }
        for a in &self.apps {
            s.push_str(&format!("app\t{a}\n"));
        }
        s
    }

    /// Read what was kept (lines it can't read are left out).
    pub fn read_text(&mut self, text: &str) {
        for line in text.lines() {
            match line.split_once('\t') {
                Some(("folder", p)) => self.add_folder(Path::new(p)),
                Some(("app", a)) if !a.is_empty() => {
                    self.apps.insert(a.to_string());
                }
                _ => {}
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    /// An absolute path written the Unix way, made absolute on Windows too (a drive in front).
    fn abs(p: &str) -> PathBuf {
        if cfg!(windows) {
            PathBuf::from(format!("C:{}", p.replace('/', "\\")))
        } else {
            PathBuf::from(p)
        }
    }

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("cg-allow-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn works_out_dots() {
        assert_eq!(normal(&abs("/a/b/../c/./d")), Some(abs("/a/c/d")));
        assert_eq!(normal(&abs("/../etc")), None);
        assert_eq!(normal(Path::new("relative/x")), None);
    }

    #[test]
    fn keeps_to_the_app_folders_and_picked_ones() {
        let home = tmp("folders");
        let root = home.join("Contour and Gable");
        fs::create_dir_all(root.join("Exports")).unwrap();
        let mut a = Allowed::with_roots(vec![root.clone()]);
        assert!(a.in_folders(&root.join("Exports").join("plans.pdf")));
        // Not made yet: still inside.
        assert!(a.in_folders(&root.join("Projects").join("new.project.json")));
        assert!(!a.in_folders(&home.join(".ssh").join("id_ed25519")));
        assert!(!a.in_folders(&root.join("..").join(".bashrc")));
        assert!(!a.in_folders(&home.join("Contour and Gable2").join("x")));
        assert!(!a.in_folders(Path::new("relative.pdf")));
        let picked = home.join("Builds");
        fs::create_dir_all(&picked).unwrap();
        assert!(!a.in_folders(&picked.join("a.3mf")));
        a.add_folder(&picked);
        assert!(a.in_folders(&picked.join("a.3mf")));
        let _ = fs::remove_dir_all(&home);
    }

    #[cfg(unix)]
    #[test]
    fn a_link_inside_cannot_lead_out() {
        let home = tmp("link");
        let root = home.join("Contour and Gable");
        fs::create_dir_all(&root).unwrap();
        let secret = home.join("secret.txt");
        fs::write(&secret, "x").unwrap();
        std::os::unix::fs::symlink(&secret, root.join("in.txt")).unwrap();
        let a = Allowed::with_roots(vec![root.clone()]);
        assert!(!a.readable(&root.join("in.txt")));
        let _ = fs::remove_dir_all(&home);
    }

    #[cfg(unix)]
    #[test]
    fn a_link_then_dots_cannot_lead_out() {
        let home = tmp("dotdot");
        let root = home.join("Contour and Gable");
        let elsewhere = home.join("elsewhere");
        fs::create_dir_all(root.join("Projects")).unwrap();
        fs::create_dir_all(elsewhere.join("deep")).unwrap();
        fs::write(elsewhere.join("secret.txt"), "x").unwrap();
        std::os::unix::fs::symlink(elsewhere.join("deep"), root.join("Projects").join("cache")).unwrap();
        let a = Allowed::with_roots(vec![root.clone()]);
        // As text this is <root>/Projects, but the computer goes up from where the link leads: elsewhere.
        let up = root.join("Projects").join("cache").join("..");
        assert!(!a.in_folders(&up));
        assert!(!a.writable(&up, "plans.pdf"));
        assert!(!a.readable(&up.join("secret.txt")));
        assert!(!a.openable(&up.join("plans.pdf")));
        assert!(!a.printable(&up.join("house.3mf")));
        // The folder itself, without the dots, is still fine.
        assert!(a.writable(&root.join("Projects"), "plans.pdf"));
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn reads_picked_files_only_this_run() {
        let mut a = Allowed::with_roots(vec![abs("/nowhere/Contour and Gable")]);
        let f = abs("/somewhere/survey.dxf");
        assert!(!a.readable(&f));
        a.add_file(&f);
        assert!(a.readable(&f));
        assert!(!a.readable(&abs("/somewhere/other.dxf")));
        // Only as picked: not through a folder and back up out of it.
        assert!(!a.readable(&abs("/somewhere/link/../survey.dxf")));
        // Files aren't kept.
        let mut b = Allowed::default();
        b.read_text(&a.to_text());
        assert!(!b.readable(&f));
    }

    #[test]
    fn opens_and_prints_only_what_the_app_makes() {
        let root = abs("/nowhere/Contour and Gable");
        let a = Allowed::with_roots(vec![root.clone()]);
        assert!(a.openable(&root.join("Exports/house.3mf")));
        assert!(a.openable(&root.join("Exports/plans.PDF")));
        assert!(!a.openable(&root.join("Exports/run.command")));
        assert!(!a.openable(&root.join("Exports/setup.exe")));
        assert!(!a.openable(Path::new("/Applications/Calculator.app")));
        assert!(a.printable(&root.join("Exports/house.3mf")));
        assert!(!a.printable(&root.join("Exports/plans.pdf")));
    }

    #[test]
    fn saves_only_the_kinds_of_file_the_app_makes() {
        let root = abs("/nowhere/Contour and Gable");
        let a = Allowed::with_roots(vec![root.clone()]);
        for good in [
            "plans.pdf", "My house.project.json", "house-1-100.3mf", "house-stl.zip", "house-3d-model.stl", "house-3d-model.glb", "house-3d-model.dae", "house-3d-model.IFC",
            "house-design.dxf", "house-doors-windows.csv", "house-plan.png", "contour-and-gable-recovery-code.txt",
        ] {
            assert!(a.writable(&root.join("Exports"), good), "{good}");
        }
        // Programs of a kind nobody thought to list, pages and documents that can carry a script, and names with no kind.
        for bad in ["x.ps1xml", "x.gadget", "x.docm", "x.html", "x.svg", "x.webloc", "x.action", "x", ".pdf", "plans.pdf.vbs"] {
            assert!(!a.writable(&root.join("Exports"), bad), "{bad}");
        }
        for bad in [
            "x.exe", "x.CMD", "x.sh", "x.command", "x.desktop", "x.ps1", "x.lnk", "x.pif", "x.msc", "x.scf", "x.application", "x.appref-ms", "x.jnlp", "x.pyw",
            "x.wsc", "x.sct", "x.chm", "x.inf", "x.msp", "x.settingcontent-ms", "x.library-ms", "x.diagcab", "x.mpkg", "x.fileloc", "x.inetloc",
        ] {
            assert!(!a.writable(&root.join("Exports"), bad), "{bad}");
        }
        assert!(!a.writable(&abs("/etc"), "plans.pdf"));
    }

    #[test]
    fn lets_slicers_in_that_were_picked_or_found() {
        let mut a = Allowed::default();
        assert!(!a.app_ok("/usr/bin/rm"));
        a.found.insert("/usr/bin/orca-slicer".into());
        a.apps.insert("C:\\Tools\\PrusaSlicer.exe".into());
        assert!(a.app_ok("/usr/bin/orca-slicer"));
        assert!(a.app_ok("C:\\Tools\\PrusaSlicer.exe"));
        // Found ones aren't kept; picked ones are.
        let mut b = Allowed::default();
        b.read_text(&a.to_text());
        assert!(!b.app_ok("/usr/bin/orca-slicer"));
        assert!(b.app_ok("C:\\Tools\\PrusaSlicer.exe"));
    }

    #[test]
    fn keeps_picked_folders_between_runs() {
        let mut a = Allowed::default();
        a.add_folder(&abs("/home/someone/Builds"));
        let mut b = Allowed::default();
        b.read_text(&a.to_text());
        b.read_text("nonsense\nfolder\trelative/only\n");
        assert_eq!(b.folders.len(), 1);
        assert!(b.in_folders(&abs("/home/someone/Builds/a.3mf")));
    }
}
