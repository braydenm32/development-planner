// What each of the app's pickers says and offers. The page names what it wants picked and nothing
// more: a picked folder may be written to, and a picked slicer may be run, so what the person is
// told they are choosing is decided here.
//
// No Tauri in here, so it is tested on its own (`rustc --test src/pick.rs`).

/// A picker's title, and the kinds of file it offers (a name and its endings).
#[derive(Debug, PartialEq)]
pub struct Picker {
    pub title: &'static str,
    pub kinds: &'static [(&'static str, &'static [&'static str])],
    /// The picked file is a slicer to send prints to (kept between runs), not a file to read.
    pub app: bool,
    /// Where it starts, when that isn't for the page to say.
    pub start: Option<&'static str>,
}

const SURVEYS: (&str, &[&str]) = ("Surveys", &["dxf", "xml", "csv", "txt"]);

/// The file picker for `what` (src/desktop/bridge.ts has the same names), or None for anything else.
pub fn file_picker(what: &str) -> Option<Picker> {
    let read = |title, kinds| Some(Picker { title, kinds, app: false, start: None });
    match what {
        "any" => read(
            "Open a project, survey or plan",
            &[("Projects, surveys and plans", &["json", "dxf", "xml", "csv", "txt"]), ("Project files", &["json"]), SURVEYS],
        ),
        "survey" => read("Choose the survey", &[SURVEYS]),
        "plan" => read("Import a plan", &[("Plans", &["json"])]),
        "slicer" => Some(Picker {
            title: "Choose your slicer",
            kinds: if cfg!(target_os = "macos") {
                &[("Apps", &["app"])]
            } else if cfg!(target_os = "windows") {
                &[("Programs", &["exe"])]
            } else {
                &[("Programs", &["*"])]
            },
            app: true,
            start: if cfg!(target_os = "macos") { Some("/Applications") } else { None },
        }),
        _ => None,
    }
}

/// The folder picker's title for `what`, or None for anything else.
pub fn folder_title(what: &str) -> Option<&'static str> {
    match what {
        "projects" => Some("Choose the projects folder"),
        "exports" => Some("Choose the exports folder"),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_slicer_picker_picks_a_program() {
        for what in ["any", "survey", "plan"] {
            let p = file_picker(what).unwrap();
            assert!(!p.app, "{what}");
            for (_, endings) in p.kinds {
                assert!(endings.iter().all(|e| ["json", "dxf", "xml", "csv", "txt"].contains(e)), "{what}");
            }
        }
        let s = file_picker("slicer").unwrap();
        assert!(s.app);
        assert_eq!(s.title, "Choose your slicer");
    }

    #[test]
    fn anything_else_is_refused() {
        assert_eq!(file_picker("app"), None);
        assert_eq!(file_picker(""), None);
        assert_eq!(folder_title("projects"), Some("Choose the projects folder"));
        assert_eq!(folder_title("exports"), Some("Choose the exports folder"));
        assert_eq!(folder_title("Choose your photos"), None);
    }
}
