// The copy of each project the app keeps in the projects folder (src/desktop/keptFile.ts) says
// which project it is ("projectId", in the first hundred bytes or so of the file). Saving a kept
// copy never writes over a file that says it is another project's, and the older copies the app
// kept under a project's name alone are taken on by renaming them, which never replaces a file.
//
// No Tauri in here, so it is tested on its own (`rustc --test src/kept.rs`).

use std::fs::{self, File};
use std::io::{self, Read};
use std::path::Path;

/// How much of the start of a file is read to see whose copy it is.
const HEAD: u64 = 4096;

const KEY: &str = "\"projectId\"";

/// The project a file's start says it is the kept copy of, or None if it doesn't say. Inside a
/// JSON string a quote is always escaped, so `"projectId"` followed by a colon is only ever a key.
pub fn owner_in(head: &str) -> Option<String> {
    let at = head.find(KEY)? + KEY.len();
    let rest = head[at..].trim_start().strip_prefix(':')?.trim_start().strip_prefix('"')?;
    let end = rest.find(|c| c == '"' || c == '\\')?;
    if !rest[end..].starts_with('"') || end == 0 {
        return None;
    }
    Some(rest[..end].to_string())
}

/// Whose kept copy the file at `path` is: None when there's no file there to read, Some(None)
/// when it doesn't say.
pub fn owner_of(path: &Path) -> Option<Option<String>> {
    let mut head = Vec::new();
    File::open(path).ok()?.take(HEAD).read_to_end(&mut head).ok()?;
    Some(owner_in(&String::from_utf8_lossy(&head)))
}

/// Whether project `me`'s copy may be written at `path`: nothing is there, or what is there is
/// `me`'s, or it doesn't say whose it is (an older copy taken on by `rename_new`).
pub fn may_keep(path: &Path, me: &str) -> bool {
    match owner_of(path) {
        Some(Some(other)) => other == me,
        _ => true,
    }
}

/// A project file's name (`….project.json`): the only kind `rename_new` is used for.
pub fn is_project_file(name: &str) -> bool {
    name.to_lowercase().ends_with(".project.json")
}

/// Rename `from` to `to` when `from` is a file (not a link) and nothing at all is at `to`, so it
/// never replaces a file.
pub fn rename_new(from: &Path, to: &Path) -> io::Result<()> {
    if !fs::symlink_metadata(from)?.is_file() {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "it isn’t a file"));
    }
    if fs::symlink_metadata(to).is_ok() {
        return Err(io::Error::new(io::ErrorKind::AlreadyExists, "a file of the new name is already there"));
    }
    fs::rename(from, to)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    /// A folder of its own for a test, empty.
    fn folder(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("cg-kept-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn reads_whose_copy_a_file_is() {
        assert_eq!(owner_in(r#"{"app":"block-and-house-planner","version":1,"projectId":"p_3f9a0c1d2e3f4a5b","name":"My house"}"#).as_deref(), Some("p_3f9a0c1d2e3f4a5b"));
        // Laid out by another program.
        assert_eq!(owner_in("{\n  \"app\": \"block-and-house-planner\",\n  \"projectId\" : \"p_1\",\n").as_deref(), Some("p_1"));
        // Older copies don't say.
        assert_eq!(owner_in(r#"{"app":"block-and-house-planner","version":1,"name":"My house","savedAt":"2026-01-01T00:00:00.000Z"}"#), None);
        // Only a key counts, never the words inside a string, and a value cut off or empty says nothing.
        assert_eq!(owner_in(r#"{"name":"the \"projectId\": \"p_2\" of it"}"#), None);
        assert_eq!(owner_in(r#"{"projectId":"p_3"#), None);
        assert_eq!(owner_in(r#"{"projectId":""}"#), None);
        assert_eq!(owner_in(r#"{"projectId":12}"#), None);
    }

    #[test]
    fn never_writes_over_another_projects_copy() {
        let d = folder("keep");
        let path = d.join("my-house-3f9a.project.json");
        // Nothing there yet.
        assert!(may_keep(&path, "p_3f9a"));
        fs::write(&path, r#"{"app":"block-and-house-planner","version":1,"projectId":"p_3f9a","name":"My house"}"#).unwrap();
        assert!(may_keep(&path, "p_3f9a"));
        assert!(!may_keep(&path, "p_3f9b"));
        // An older copy taken on: it says nothing of whose it is.
        fs::write(&path, r#"{"app":"block-and-house-planner","version":1,"name":"My house"}"#).unwrap();
        assert!(may_keep(&path, "p_3f9b"));
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn renames_without_replacing() {
        let d = folder("rename");
        let (old, new) = (d.join("my-house.project.json"), d.join("my-house-3f9a.project.json"));
        fs::write(&old, "older").unwrap();
        fs::write(&new, "another").unwrap();
        assert!(rename_new(&old, &new).is_err());
        assert_eq!(fs::read_to_string(&new).unwrap(), "another");
        fs::remove_file(&new).unwrap();
        rename_new(&old, &new).unwrap();
        assert!(!old.exists());
        assert_eq!(fs::read_to_string(&new).unwrap(), "older");
        // Nothing to rename, or a folder rather than a file.
        assert!(rename_new(&old, &d.join("x.project.json")).is_err());
        fs::create_dir(&old).unwrap();
        assert!(rename_new(&old, &d.join("x.project.json")).is_err());
        #[cfg(unix)]
        {
            // A link is never moved.
            let link = d.join("link.project.json");
            std::os::unix::fs::symlink(&new, &link).unwrap();
            assert!(rename_new(&link, &d.join("y.project.json")).is_err());
            assert!(link.exists());
        }
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn knows_project_files() {
        assert!(is_project_file("my-house-3f9a.project.json"));
        assert!(is_project_file("My house.PROJECT.JSON"));
        assert!(!is_project_file("plans.pdf"));
        assert!(!is_project_file("project.json.exe"));
    }
}
